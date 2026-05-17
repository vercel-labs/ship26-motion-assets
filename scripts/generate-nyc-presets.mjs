// Generate presets for the Ship NYC speaker list into a "Speakers NYC" folder.
// Idempotent: re-running wipes any prior "NYC-*" presets and regenerates.
//
// Strategy:
//   - Speakers who are identical to an existing "LDN-*" preset (same session
//     + same photo) are CLONED from that Auto preset. This preserves all the
//     manual tuning the user did in the London Speakers folder (scale, yPercent,
//     mask offsets, colors, etc.).
//   - New speakers are generated from Speaker-Template-v1 with face detection
//     and optical normalization (mirrors generate-speaker-presets.mjs).
//
// Usage:  node scripts/generate-nyc-presets.mjs

import { readFile, writeFile, copyFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, "..");
const userDataPath = resolve(projectRoot, "src", "lib", "user-data.json");
const publicDir = resolve(projectRoot, "public");
const measureScript = resolve(__dirname, "measure-faces.py");

const TEMPLATE_NAME = "Speaker-Template-v1";
const NYC_FOLDER_NAME = "Speakers NYC";

// Template's image element anchor values (mirror generate-speaker-presets.mjs).
const TEMPLATE_SCALE = 70;
const TEMPLATE_Y_PERCENT = 55;
const TEMPLATE_IMG_SRC = "/img/mike_taylor_deepmind.png";

// Talk A text-box IDs (must match Speaker-Template-v1).
const ID_TITLE_HIDDEN  = "d809fc1f-2f88-4ded-a32a-5ee4196c413d";
const ID_COMPANY_TAG   = "3e74dc02-7aa2-45ac-ad53-6c5c7e5b014e";
const ID_TITLE_VISIBLE = "2fb8da6d-245c-4886-bc03-80dd5f058fc4";
const ID_NAME_ROLE     = "914fa145-f071-4452-ad83-eb49a7c636ae";

// NYC speaker list. `cloneFrom` lets us reuse tuned LDN-* presets 1:1
// (and optionally override title/company/name/role if the session differs).
const NYC_SPEAKERS = [
  // Same session + same speaker as LDN-01 → clone as-is
  {
    presetName: "NYC-01-Rauch-Opening",
    cloneFrom: "LDN-01-Rauch-Opening",
  },
  // Same session + same speakers as LDN-02 → clone as-is
  {
    presetName: "NYC-02-Occhino-Ubl-Product",
    cloneFrom: "LDN-02-Occhino-Ubl-Product",
  },
  // New session + new speaker
  {
    presetName: "NYC-03-Coyne-Serhant",
    title: "HOW SERHANT SHIPPED AI\nWITHOUT A SECOND CHANCE",
    company: "[SERHANT]",
    name: "RYAN J. COYNE",
    role: "CHIEF EXPERIENCE OFFICER",
    img: "/img/ryan_coyne_serhant.png",
  },
  // New session + new speaker
  {
    presetName: "NYC-04-Middleton-Support",
    title: "AUTOMATING 90% OF SUPPORT\nTICKETS: HOW WE BUILT VERCEL'S\nSUPPORT AGENT",
    company: "[VERCEL]",
    name: "KATHRYN MIDDLETON",
    role: "MANAGER, AI ENGINEERING",
    img: "/img/kathryn.png",
  },
  // New session + new speaker (no headshot available — using placeholder)
  {
    presetName: "NYC-05-Dale-LeastPrivilege",
    title: "LEAST PRIVILEGE FOR\nLLM AGENTS IS A\nRUNTIME PROBLEM",
    company: "[VERCEL]",
    name: "TOM DALE",
    role: "SOFTWARE ENGINEER",
    img: "/img/Speaker Image.png",
    _placeholder: true,
  },
  // Same speaker as LDN-06, DIFFERENT session → clone LDN-06 then override
  {
    presetName: "NYC-06-Howard-Identity",
    cloneFrom: "LDN-06-Howard-IAgent",
    title: "IDENTITY IS THE\nSECURITY PERIMETER\nFOR AGENTS",
    company: "[AUTH0]",
    name: "AYDRIAN HOWARD",
    role: "SR. DEVELOPER ADVOCATE",
  },
];

// ---------- helpers (copied from generate-speaker-presets.mjs) -------------

function deepClone(x) { return JSON.parse(JSON.stringify(x)); }

function findTextBox(screen, id) {
  const tb = screen.textBoxes.find(t => t.id === id);
  if (!tb) throw new Error(`Template integrity: textbox ${id} not found on screen "${screen.name}"`);
  return tb;
}

function srcToAbsPath(src) {
  return resolve(publicDir, src.replace(/^\/+/, ""));
}

function runFaceMeasurement(uniqueImgSrcs) {
  if (!uniqueImgSrcs.length) return {};
  const absPaths = uniqueImgSrcs.map(srcToAbsPath);
  const pythonCmd = process.platform === "win32" ? "python" : "python3";
  const result = spawnSync(pythonCmd, [measureScript, ...absPaths], {
    encoding: "utf8", maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) throw new Error(`Failed to invoke ${pythonCmd}: ${result.error.message}`);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) throw new Error(`measure-faces.py exited with code ${result.status}`);
  return JSON.parse(result.stdout);
}

function headHeightR(m) {
  if (typeof m.alphaTop === "number") return (m.y + m.h - m.alphaTop) / m.imgH;
  return null;
}
function subjectR(m) {
  if (typeof m.alphaTop === "number" && typeof m.alphaBottom === "number")
    return (m.alphaBottom - m.alphaTop) / m.imgH;
  return null;
}

function computeImageOverrides(measurements, referenceSrc) {
  const refAbs = srcToAbsPath(referenceSrc);
  const ref = measurements[refAbs];
  if (!ref || ref.error) {
    console.warn(`[warn] reference (${referenceSrc}) not detected — skipping normalization.`);
    return new Map();
  }
  const R_M_head = headHeightR(ref);
  const R_M_subj = subjectR(ref);
  const C_M = (ref.y + ref.h / 2) / ref.imgH;
  const ANCHOR_Y = TEMPLATE_Y_PERCENT + (C_M - 0.5) * TEMPLATE_SCALE;

  const collectRs = (fn) => Object.values(measurements)
    .filter(m => !m.error).map(fn).filter(r => r != null).sort((a, b) => a - b);
  const medianHead = collectRs(headHeightR);
  const medianSubj = collectRs(subjectR);
  const fallbackHead = medianHead[Math.floor(medianHead.length / 2)] ?? R_M_head;
  const fallbackSubj = medianSubj[Math.floor(medianSubj.length / 2)] ?? R_M_subj;

  const overrides = new Map();
  for (const [absPath, m] of Object.entries(measurements)) {
    if (m.error) continue;
    const Rh = headHeightR(m) ?? fallbackHead;
    const Rs = subjectR(m) ?? fallbackSubj;
    const C = (m.y + m.h / 2) / m.imgH;
    const scaleFromHead = TEMPLATE_SCALE * R_M_head / Rh;
    const scaleFromSubj = TEMPLATE_SCALE * R_M_subj / Rs;
    const scalePercent = Math.max(scaleFromHead, scaleFromSubj);
    const yPercent = ANCHOR_Y - (C - 0.5) * scalePercent;
    const fadeOvalOffsetY = 100 * (C - 0.5);
    const src = "/img/" + absPath.split(/[\\/]/).slice(-1)[0];
    overrides.set(src, { scalePercent, yPercent, fadeOvalOffsetY, _C: C, _anchorY: ANCHOR_Y });
  }
  return overrides;
}

const round1 = (n) => Math.round(n * 10) / 10;

// ---------- main -----------------------------------------------------------

async function main() {
  const raw = await readFile(userDataPath, "utf8");

  // Back up once (separate from the automation backup).
  const backupPath = userDataPath + ".bak.nyc";
  try { await readFile(backupPath); }
  catch {
    await copyFile(userDataPath, backupPath);
    console.log(`Backed up original → ${backupPath}`);
  }

  const data = JSON.parse(raw);

  // Ensure Speakers NYC folder exists.
  let nyc = data.folders.find(f => f.name === NYC_FOLDER_NAME);
  if (!nyc) {
    nyc = { id: randomUUID(), name: NYC_FOLDER_NAME, createdAt: Date.now() };
    data.folders.push(nyc);
    console.log(`Created folder "${NYC_FOLDER_NAME}" (id=${nyc.id})`);
  } else {
    console.log(`Using existing "${NYC_FOLDER_NAME}" folder (id=${nyc.id})`);
  }

  const template = data.presets.find(p => p.name === TEMPLATE_NAME);
  if (!template) throw new Error(`Template preset "${TEMPLATE_NAME}" not found`);

  // Wipe prior NYC-* presets.
  const prior = data.presets.filter(p => p.name.startsWith("NYC-")).length;
  data.presets = data.presets.filter(p => !p.name.startsWith("NYC-"));

  // For fresh-generated speakers, run face detection (plus Mike as reference).
  const freshSrcs = [
    ...new Set(NYC_SPEAKERS.filter(s => !s.cloneFrom && !s._placeholder).map(s => s.img)),
  ];
  const measureSet = [...new Set([TEMPLATE_IMG_SRC, ...freshSrcs])];
  console.log(`Measuring faces in ${measureSet.length} image(s)…`);
  const measurements = runFaceMeasurement(measureSet);
  const overrides = computeImageOverrides(measurements, TEMPLATE_IMG_SRC);

  const generated = [];
  const rows = [];

  for (const spec of NYC_SPEAKERS) {
    let preset;

    if (spec.cloneFrom) {
      const source = data.presets.find(p => p.name === spec.cloneFrom);
      if (!source) {
        console.warn(`[warn] source preset "${spec.cloneFrom}" not found, skipping ${spec.presetName}`);
        continue;
      }
      preset = deepClone(source);
      preset.id = randomUUID();
      preset.name = spec.presetName;
      preset.createdAt = Date.now();
      preset.folderId = nyc.id;

      // Optional per-NYC overrides when same-person-different-session (e.g. Howard).
      if (spec.title || spec.company || spec.name || spec.role) {
        const talkA = preset.screens.find(s => s.name === "Talk A");
        if (talkA) {
          if (spec.title) {
            findTextBox(talkA, ID_TITLE_HIDDEN).content = spec.title;
            findTextBox(talkA, ID_TITLE_VISIBLE).content = spec.title;
          }
          if (spec.company) findTextBox(talkA, ID_COMPANY_TAG).content = spec.company;
          if (spec.name && spec.role) findTextBox(talkA, ID_NAME_ROLE).content = `${spec.name}\n${spec.role}`;
        }
      }

      rows.push({ preset: spec.presetName, source: `clone of ${spec.cloneFrom}` });
    } else {
      // Fresh from template.
      preset = deepClone(template);
      preset.id = randomUUID();
      preset.name = spec.presetName;
      preset.createdAt = Date.now();
      preset.folderId = nyc.id;

      const talkA = preset.screens.find(s => s.name === "Talk A");
      findTextBox(talkA, ID_TITLE_HIDDEN).content = spec.title;
      findTextBox(talkA, ID_TITLE_VISIBLE).content = spec.title;
      findTextBox(talkA, ID_COMPANY_TAG).content = spec.company;
      findTextBox(talkA, ID_NAME_ROLE).content = `${spec.name}\n${spec.role}`;

      talkA.images[0].src = spec.img;
      talkA.images[0].fadeOvalGuide = true;

      if (!spec._placeholder) {
        const ov = overrides.get(spec.img);
        if (ov) {
          talkA.images[0].scalePercent = round1(ov.scalePercent);
          talkA.images[0].yPercent = round1(ov.yPercent);
          talkA.images[0].fadeOvalOffsetY = round1(ov.fadeOvalOffsetY);
          rows.push({
            preset: spec.presetName,
            source: `fresh · scale=${round1(ov.scalePercent)} y=${round1(ov.yPercent)} offY=${round1(ov.fadeOvalOffsetY)}`,
          });
        } else {
          rows.push({ preset: spec.presetName, source: "fresh · no face detected (template defaults)" });
        }
      } else {
        rows.push({ preset: spec.presetName, source: "fresh · placeholder image (swap manually)" });
      }
    }

    data.presets.push(preset);
    generated.push(preset.name);
  }

  await writeFile(userDataPath, JSON.stringify(data, null, 2), "utf8");

  console.log(`\nRemoved ${prior} prior NYC-* preset(s).`);
  console.log(`Wrote ${generated.length} preset(s):`);
  for (const r of rows) console.log(`  • ${r.preset.padEnd(32)} ${r.source}`);
}

main().catch(err => { console.error(err); process.exit(1); });
