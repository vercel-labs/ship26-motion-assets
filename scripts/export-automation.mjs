// Batch-render every preset in a preset folder to MP4 via Remotion CLI.
//
// Usage:
//   node scripts/export-automation.mjs                              # render all in "London Speakers"
//   node scripts/export-automation.mjs LDN-01 LDN-03                # filter by name
//   node scripts/export-automation.mjs --folder="Speakers NYC"      # different folder
//   node scripts/export-automation.mjs --folder="Speakers NYC" --out=nyc   # custom output subdir
//
// Output: exports/<out-subdir>/<preset-name>.mp4
//   (default out-subdir = folder name lowercased, spaces→hyphens)
//
// No dev server required — this calls the Remotion CLI directly.

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, "..");
const userDataPath = resolve(projectRoot, "src", "lib", "user-data.json");
const remotionBin = resolve(projectRoot, "node_modules", ".bin", process.platform === "win32" ? "remotion.cmd" : "remotion");
const remotionEntry = resolve(projectRoot, "src", "remotion", "index.ts");

function parseArgs(argv) {
  const out = { folder: "London Speakers", outSubdir: null, filters: [] };
  for (const a of argv) {
    if (a.startsWith("--folder=")) out.folder = a.slice("--folder=".length);
    else if (a.startsWith("--out=")) out.outSubdir = a.slice("--out=".length);
    else out.filters.push(a);
  }
  if (!out.outSubdir) {
    out.outSubdir = out.folder.toLowerCase().replace(/\s+/g, "-");
  }
  return out;
}

/** Build the SocialPromo `inputProps` shape from a stored preset. Mirrors the
 *  spread in src/app/page.tsx so renders match the editor exactly. */
function presetToInputProps(p) {
  const dc = p.devConfig ?? {};
  return {
    screens: p.screens,
    ...(p.styleConfig ?? {}),
    textAnimationDuration: dc.textAnimationDuration,
    textScramble: dc.textScramble,
    textScrambleDuration: dc.textScrambleDuration,
    textScrambleSymbolPct: dc.textScrambleSymbolPct,
    textScrambleStep: dc.textScrambleStep,
    posterizeFrames: dc.posterizeFrames,
    endPadding: dc.endPadding,
    screenGap: dc.screenGap,
    revealConfig: dc.reveal,
    gridBackground: dc.gridBackground,
  };
}

/** Filenames are user-visible — strip any path-unsafe chars but otherwise
 *  preserve the preset name. */
function safeName(name) {
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_");
}

function runRemotion(args, label) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(remotionBin, args, {
      cwd: projectRoot,
      stdio: ["ignore", "inherit", "inherit"],
      shell: true,
    });
    child.on("close", (code) => {
      if (code === 0) resolvePromise();
      else rejectPromise(new Error(`${label} exited with code ${code}`));
    });
    child.on("error", rejectPromise);
  });
}

async function main() {
  const { folder: folderName, outSubdir, filters } = parseArgs(process.argv.slice(2));
  const outDir = resolve(projectRoot, "exports", outSubdir);

  const data = JSON.parse(await readFile(userDataPath, "utf8"));
  const folder = data.folders.find((f) => f.name === folderName);
  if (!folder) throw new Error(`Folder "${folderName}" not found`);

  let presets = data.presets.filter((p) => p.folderId === folder.id);
  if (filters.length) {
    presets = presets.filter((p) => filters.some((q) => p.name.includes(q)));
  }
  if (!presets.length) {
    console.log("No presets matched.");
    return;
  }

  await mkdir(outDir, { recursive: true });

  console.log(`Rendering ${presets.length} preset(s) → ${outDir}`);
  console.log(`Remotion binary: ${remotionBin}\n`);

  const tmpPropsDir = resolve(projectRoot, ".cache");
  await mkdir(tmpPropsDir, { recursive: true });

  const startedAt = Date.now();
  const results = [];

  for (let i = 0; i < presets.length; i++) {
    const p = presets[i];
    const fmt = p.format ?? "square";
    const compositionId = `SocialPromo-${fmt}`;
    const outFile = join(outDir, `${safeName(p.name)}.mp4`);
    const propsFile = join(tmpPropsDir, `props-${safeName(p.name)}.json`);

    const props = presetToInputProps(p);
    await writeFile(propsFile, JSON.stringify(props));

    const presetStart = Date.now();
    console.log(`[${i + 1}/${presets.length}] ${p.name} (${fmt}) → ${outFile}`);

    try {
      await runRemotion(
        [
          "render",
          `"${remotionEntry}"`,
          compositionId,
          `"${outFile}"`,
          "--codec", "h264",
          "--props", `"${propsFile}"`,
          "--concurrency", "1",
          "--crf", "18",
          "--log", "info",
        ],
        p.name,
      );
      const dur = ((Date.now() - presetStart) / 1000).toFixed(1);
      console.log(`    ✓ ${p.name} done in ${dur}s\n`);
      results.push({ preset: p.name, ok: true, outFile });
    } catch (err) {
      console.error(`    ✗ ${p.name} FAILED: ${err.message}\n`);
      results.push({ preset: p.name, ok: false, error: err.message });
    }
  }

  const totalDur = ((Date.now() - startedAt) / 1000).toFixed(1);
  const okCount = results.filter((r) => r.ok).length;
  const failCount = results.length - okCount;
  console.log("=".repeat(60));
  console.log(`Done in ${totalDur}s — ${okCount} ok, ${failCount} failed`);
  if (failCount > 0) {
    console.log("\nFailures:");
    for (const r of results.filter((r) => !r.ok)) console.log(`  • ${r.preset}: ${r.error}`);
    process.exit(1);
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
