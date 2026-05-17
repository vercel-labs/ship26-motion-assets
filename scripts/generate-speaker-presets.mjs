// Clone Speaker-Template-v1 once per session and write the new presets back
// into src/lib/user-data.json. Idempotent: re-running replaces any prior
// "LDN-*" presets in the London Speakers folder.

import { readFile, writeFile, copyFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, "..");
const userDataPath = resolve(projectRoot, "src", "lib", "user-data.json");
const publicDir = resolve(projectRoot, "public");
const measureScript = resolve(__dirname, "measure-faces.py");

// Image-element reference values from Mike's template entry (used as fallbacks
// when face detection fails on any speaker).
const TEMPLATE_SCALE = 70;
const TEMPLATE_Y_PERCENT = 55;
const TEMPLATE_FADE_OVAL_OFFSET_Y = -13;

const TEMPLATE_NAME = "Speaker-Template-v1";
const AUTOMATION_FOLDER_NAME = "London Speakers";

// Talk A text-box IDs in the template — used as substitution anchors.
const ID_TITLE_HIDDEN  = "d809fc1f-2f88-4ded-a32a-5ee4196c413d";
const ID_COMPANY_TAG   = "3e74dc02-7aa2-45ac-ad53-6c5c7e5b014e";
const ID_TITLE_VISIBLE = "2fb8da6d-245c-4886-bc03-80dd5f058fc4";
const ID_NAME_ROLE     = "914fa145-f071-4452-ad83-eb49a7c636ae";

const TEMPLATE_IMG_SRC = "/img/mike_taylor_deepmind.png";
const TEMPLATE_NAME_ROLE_TEXT = "MIKE TAYLOR-CAI\nLEAD GEMINI AP";

// Speakers, in talk order.
// `nameRole`: keep null to inherit Mike's line as a "ROLE TBD" placeholder;
// supply a string to override (used for Mike himself to keep his real role).
// `scaleBoost`: optional multiplier on the auto-detected scale (default 1.0).
// Use it to nudge a preset when the algorithm and your eye disagree — e.g.
// Rauch's head proportions match Mike's mathematically, but his looser
// canvas crop makes him look small at parity.
const SPEAKERS = [
  { presetName: "LDN-01-Rauch-Opening",      title: "OPENING\nKEYNOTE",                                                     company: "[VERCEL]",         name: "GUILLERMO RAUCH",                       role: "FOUNDER AND CEO",        img: "/img/g.png",                                  scaleBoost: 1.08 },
  { presetName: "LDN-02-Occhino-Ubl-Product", title: "PRODUCT\nANNOUNCEMENTS",                                              company: "[VERCEL]",         name: "TOM OCCHINO + MALTE UBL",               role: "CPO + CTO",              img: "/img/tom_vercel.png" },
  { presetName: "LDN-03-Taylor-Cai",          title: "IMAGE AND VIDEO AGENTS\nWITH NANO BANANA, VEO\nAND AI GATEWAY.",     company: "[GOOGLE DEEPMIND]", name: "MIKE TAYLOR-CAI",                       role: "LEAD GEMINI AP",         img: TEMPLATE_IMG_SRC },
  { presetName: "LDN-04-Grosser-CTOs",        title: "AI & AGENTS IN PRODUCTION:\nLESSONS FROM CTOS",                       company: "[VERCEL]",         name: "JEANNE GROSSER",                        role: "COO",                    img: "/img/jeanne.png" },
  { presetName: "LDN-05-Kushner-Support",     title: "BUILDING A CUSTOMER SUPPORT\nAGENT THAT HANDLES\n90% OF TICKETS",     company: "[VERCEL]",         name: "MATAN KUSHNER",                         role: "SOFTWARE ENGINEER",      img: "/img/matan.avif" },
  { presetName: "LDN-06-Howard-IAgent",       title: "I, AGENT: IDENTITY-FIRST\nSECURITY FOR THE\nAUTONOMOUS FUTURE",      company: "[AUTH0]",          name: "AYDRIAN HOWARD",                        role: "SR. DEVELOPER ADVOCATE", img: "/img/aydrian_howard_auth0.png" },
  { presetName: "LDN-07-Pierzchala-MobileQA", title: "AUTOMATING MOBILE QA\nWITH CLOUD AGENTS",                              company: "[CALLSTACK]",      name: "MICHAŁ PIERZCHAŁA",                     role: "HEAD OF TECHNOLOGY",     img: "/img/michal_pierzchala_callstack.png" },
  { presetName: "LDN-08-Holt-Voice",          title: "BUILDING VOICE AGENTS\nWITH ELEVENLABS\nAND AI SDK",                   company: "[ELEVENLABS]",     name: "ALEX HOLT",                             role: "VP OF ENGINEERING",      img: "/img/alex-holt.png" },
  { presetName: "LDN-09-Balachandran-Ships",  title: "THE APP THAT SHIPS ITSELF:\nBUILD SELF-DRIVING\nAPPLICATIONS ON VERCEL", company: "[VERCEL]",       name: "MALAVIKA BALACHANDRAN TADEUSZ",         role: "PRODUCT MANAGER",        img: "/img/malavika_tadeusz_vercel.png" },
  { presetName: "LDN-10-Rauch-Closing",       title: "CLOSING\nKEYNOTE",                                                     company: "[VERCEL]",         name: "GUILLERMO RAUCH",                       role: "FOUNDER AND CEO",        img: "/img/g.png",                                  scaleBoost: 1.08 },
];

function deepClone(x) { return JSON.parse(JSON.stringify(x)); }

function findTextBox(screen, id) {
  const tb = screen.textBoxes.find(t => t.id === id);
  if (!tb) throw new Error(`Template integrity: textbox ${id} not found on screen "${screen.name}"`);
  return tb;
}

/** Translate "/img/foo.png" (a Remotion staticFile path) to an absolute fs path. */
function srcToAbsPath(src) {
  return resolve(publicDir, src.replace(/^\/+/, ""));
}

/**
 * Spawn the Python measurer for every unique speaker image and return the
 * parsed face-bbox map keyed by absolute filesystem path.
 */
function runFaceMeasurement(uniqueImgSrcs) {
  const absPaths = uniqueImgSrcs.map(srcToAbsPath);

  // Use the platform Python launcher on Windows; `python` on PATH otherwise.
  const pythonCmd = process.platform === "win32" ? "python" : "python3";
  const result = spawnSync(pythonCmd, [measureScript, ...absPaths], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });

  if (result.error) throw new Error(`Failed to invoke ${pythonCmd}: ${result.error.message}`);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) {
    throw new Error(`measure-faces.py exited with code ${result.status}`);
  }

  let parsed;
  try {
    parsed = JSON.parse(result.stdout);
  } catch (e) {
    throw new Error(`Could not parse measure-faces.py JSON output:\n${result.stdout}`);
  }
  return parsed;
}

/**
 * From the raw face-bbox map (keyed by abs path), compute per-image overrides
 * for { scalePercent, yPercent, fadeOvalOffsetY } so each face matches Mike's
 * vertical size and frame position. Mike's image is used as the in-frame
 * reference; if his detection failed, all overrides fall back to template
 * values (no normalization).
 *
 * Returns a Map keyed by the "/img/..." src string used in SPEAKERS entries.
 */
/**
 * "Head height ratio" — top of hair (alpha_top) to chin (Haar face_y+face_h)
 * over image height. Catches loose-canvas crops (Alex, Jeanne) that the
 * subject-extent metric missed.
 */
function headHeightR(m) {
  if (typeof m.alphaTop === "number") {
    return (m.y + m.h - m.alphaTop) / m.imgH;
  }
  return null;
}

/**
 * "Subject extent ratio" — alpha bbox height over image height. Stable
 * across most crops but inert when subjects all fill the canvas vertically.
 */
function subjectR(m) {
  if (typeof m.alphaTop === "number" && typeof m.alphaBottom === "number") {
    return (m.alphaBottom - m.alphaTop) / m.imgH;
  }
  return null;
}

function computeImageOverrides(measurements, mikeImgSrc) {
  const mikeAbs = srcToAbsPath(mikeImgSrc);
  const mike = measurements[mikeAbs];
  if (!mike || mike.error) {
    console.warn(`[warn] reference (Mike) not detected — skipping normalization.`);
    return new Map();
  }

  // Two reference ratios from Mike. Head-height catches loose canvas crops;
  // subject-extent catches small-canvas density. We take whichever metric
  // demands MORE scale for each speaker, so neither over-shrinks anyone.
  const R_M_head = headHeightR(mike);
  const R_M_subj = subjectR(mike);
  const C_M = (mike.y + mike.h / 2) / mike.imgH;
  if (R_M_head == null || R_M_subj == null) {
    console.warn(`[warn] reference (Mike) has no alpha — falling back to face-bbox.`);
  }

  const ANCHOR_Y = TEMPLATE_Y_PERCENT + (C_M - 0.5) * TEMPLATE_SCALE;

  // Median R for non-alpha sources (Matan).
  const collectRs = (fn) => Object.values(measurements)
    .filter(m => !m.error).map(fn).filter(r => r != null).sort((a, b) => a - b);
  const medianHeadR = collectRs(headHeightR);
  const medianSubjR = collectRs(subjectR);
  const fallbackHeadR = medianHeadR[Math.floor(medianHeadR.length / 2)] ?? R_M_head;
  const fallbackSubjR = medianSubjR[Math.floor(medianSubjR.length / 2)] ?? R_M_subj;

  const overrides = new Map();
  for (const [absPath, m] of Object.entries(measurements)) {
    if (m.error) continue;
    const Rh = headHeightR(m) ?? fallbackHeadR;
    const Rs = subjectR(m) ?? fallbackSubjR;
    const C = (m.y + m.h / 2) / m.imgH;

    const scaleFromHead = TEMPLATE_SCALE * R_M_head / Rh;
    const scaleFromSubj = TEMPLATE_SCALE * R_M_subj / Rs;
    // Take the bigger of the two — guards against either metric over-shrinking
    // a head when the other says it shouldn't be that small.
    const scalePercent = Math.max(scaleFromHead, scaleFromSubj);
    const yPercent = ANCHOR_Y - (C - 0.5) * scalePercent;
    const fadeOvalOffsetY = 100 * (C - 0.5);

    const src = "/img/" + absPath.split(/[\\/]/).slice(-1)[0];
    // _C and _anchorY are exposed so per-speaker boost can recompute yPercent
    // without redoing the whole measurement pass.
    overrides.set(src, { scalePercent, yPercent, fadeOvalOffsetY, _C: C, _anchorY: ANCHOR_Y });
  }
  return overrides;
}

const round1 = (n) => Math.round(n * 10) / 10;

async function main() {
  const raw = await readFile(userDataPath, "utf8");

  // Back up the original once, before any mutation.
  const backupPath = userDataPath + ".bak";
  try {
    await readFile(backupPath);
    // already backed up — keep the first backup
  } catch {
    await copyFile(userDataPath, backupPath);
    console.log(`Backed up original → ${backupPath}`);
  }

  const data = JSON.parse(raw);

  const template = data.presets.find(p => p.name === TEMPLATE_NAME);
  if (!template) throw new Error(`Template preset "${TEMPLATE_NAME}" not found`);

  const automationFolder = data.folders.find(f => f.name === AUTOMATION_FOLDER_NAME);
  if (!automationFolder) throw new Error(`Folder "${AUTOMATION_FOLDER_NAME}" not found`);

  // Drop any prior LDN-* presets so re-runs replace cleanly.
  const droppedCount = data.presets.filter(p => p.name.startsWith("LDN-")).length;
  data.presets = data.presets.filter(p => !p.name.startsWith("LDN-"));

  // Sanity-check template structure once.
  const talkAOrig = template.screens.find(s => s.name === "Talk A");
  if (!talkAOrig) throw new Error(`Template missing "Talk A" screen`);
  findTextBox(talkAOrig, ID_COMPANY_TAG);
  findTextBox(talkAOrig, ID_TITLE_VISIBLE);
  findTextBox(talkAOrig, ID_NAME_ROLE);
  if (!talkAOrig.images?.[0]) throw new Error(`Template "Talk A" has no images[0]`);

  // Detect faces in every unique speaker image (Mike included — he's the
  // reference). Compute per-image overrides for scale/yPercent/maskOffsetY.
  console.log(`Measuring faces in ${new Set(SPEAKERS.map(s => s.img)).size} unique headshot(s)…`);
  const uniqueImgSrcs = [...new Set(SPEAKERS.map(s => s.img))];
  const measurements = runFaceMeasurement(uniqueImgSrcs);
  const overrides = computeImageOverrides(measurements, TEMPLATE_IMG_SRC);

  const generated = [];
  const adjustRows = [];
  for (const spec of SPEAKERS) {
    const preset = deepClone(template);
    preset.id = randomUUID();
    preset.name = spec.presetName;
    preset.createdAt = Date.now();
    preset.folderId = automationFolder.id;

    const talkA = preset.screens.find(s => s.name === "Talk A");

    // Title: replace both the hidden and visible versions so they stay in sync
    // if the user later un-hides the intro variant.
    findTextBox(talkA, ID_TITLE_HIDDEN).content = spec.title;
    findTextBox(talkA, ID_TITLE_VISIBLE).content = spec.title;
    findTextBox(talkA, ID_COMPANY_TAG).content = spec.company;
    findTextBox(talkA, ID_NAME_ROLE).content = `${spec.name}\n${spec.role}`;

    talkA.images[0].src = spec.img;
    talkA.images[0].fadeOvalGuide = true;

    // Apply optical normalization (face size + frame position + mask offset).
    // Falls back silently to template values if measurement failed for this image.
    const ov = overrides.get(spec.img);
    if (ov) {
      const boost = spec.scaleBoost ?? 1;
      const scale = ov.scalePercent * boost;
      // When boosting scale, recompute yPercent so the face still lands at the
      // same in-frame Y. (Image gets bigger; we need to nudge the wrapper
      // accordingly.) Mask offsetY is image-relative, so it's unaffected.
      const C = ov._C;
      const yPercent = ov._anchorY - (C - 0.5) * scale;
      talkA.images[0].scalePercent = round1(scale);
      talkA.images[0].yPercent = round1(yPercent);
      talkA.images[0].fadeOvalOffsetY = round1(ov.fadeOvalOffsetY);
      adjustRows.push({
        preset: spec.presetName,
        scale: round1(scale),
        yPct: round1(yPercent),
        offY: round1(ov.fadeOvalOffsetY),
        boost: boost === 1 ? "" : ` (×${boost})`,
      });
    } else {
      adjustRows.push({ preset: spec.presetName, scale: "—", yPct: "—", offY: "— (fallback)", boost: "" });
    }

    data.presets.push(preset);
    generated.push(preset.name);
  }

  await writeFile(userDataPath, JSON.stringify(data, null, 2), "utf8");

  console.log(`Removed ${droppedCount} prior LDN-* preset(s).`);
  console.log(`Wrote ${generated.length} preset(s) to ${userDataPath}:`);
  for (const n of generated) console.log("  •", n);

  console.log(`\nOptical normalization (template: scale=${TEMPLATE_SCALE}, y=${TEMPLATE_Y_PERCENT}, offY=${TEMPLATE_FADE_OVAL_OFFSET_Y}):`);
  for (const r of adjustRows) {
    console.log(`  ${r.preset.padEnd(32)} scale=${String(r.scale).padStart(6)}  y=${String(r.yPct).padStart(6)}  fadeOvalOffsetY=${r.offY}${r.boost ?? ""}`);
  }
}

main().catch(err => { console.error(err); process.exit(1); });
