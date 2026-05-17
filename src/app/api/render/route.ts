import { NextResponse } from "next/server";
import { spawn } from "child_process";
import { join } from "path";
import { writeFile, mkdir } from "fs/promises";
import { rendersDir } from "@/lib/server-paths";

function statusPath(id: string) {
  return join(rendersDir(), `render-status-${id}.json`);
}

async function writeStatus(id: string, data: Record<string, unknown>) {
  await mkdir(rendersDir(), { recursive: true });
  await writeFile(statusPath(id), JSON.stringify(data));
}

const EXT_MAP: Record<string, string> = {
  mp4: "mp4",
  webm: "webm",
  gif: "gif",
  prores: "mov",
};

const CODEC_MAP: Record<string, string> = {
  mp4: "h264",
  webm: "vp8",
  gif: "gif",
  prores: "prores",
};

export async function POST(request: Request) {
  const renderId = crypto.randomUUID();

  try {
    const body = await request.json();
    const {
      format = "mp4",
      crf,
      scale = 1,
      videoFormat = "square",
      inputProps,
    } = body;

    const ext = EXT_MAP[format] ?? "mp4";
    const codec = CODEC_MAP[format] ?? "h264";
    const compositionId = `SocialPromo-${videoFormat}`;

    const outDir = rendersDir();
    await mkdir(outDir, { recursive: true });
    const outputPath = join(outDir, `render-${renderId}.${ext}`);

    const propsPath = join(outDir, `props-${renderId}.json`);
    await writeFile(propsPath, JSON.stringify(inputProps ?? {}));

    await writeStatus(renderId, { progress: 0, status: "rendering", filePath: outputPath, ext });

    // In Electron prod, process.cwd() is "/" — neither the remotion bin nor
    // the entry file are reachable that way. main.ts bridges absolute paths
    // through env. In dev/standalone, fall back to process.cwd().
    const remotionCliJs = process.env.ELECTRON_REMOTION_CLI ?? null;
    const entryPath = process.env.ELECTRON_REMOTION_ENTRY
      ?? join(process.cwd(), "src/remotion/index.ts");
    // The Remotion CLI loads remotion.config.ts relative to cwd and resolves
    // tsconfig paths from there too. In Electron prod use the bundled app dir
    // (real directory with asar disabled). In dev fall back to repo cwd.
    const spawnCwd = process.env.ELECTRON_APP_ROOT ?? process.cwd();

    const args = [
      "render",
      entryPath,
      compositionId,
      outputPath,
      "--codec", codec,
      "--props", propsPath,
      "--concurrency", "1",
    ];

    if (crf != null && format !== "gif" && format !== "prores") {
      args.push("--crf", String(crf));
    }
    if (scale !== 1) {
      args.push("--scale", String(scale));
    }
    if (format === "gif") {
      args.push("--image-format", "png");
    }

    // In Electron prod, spawn the Electron binary in node mode against the
    // unpacked CLI script. In dev, use the .bin/remotion shim directly.
    let cmd: string;
    let cmdArgs: string[];
    let spawnEnv: NodeJS.ProcessEnv;
    if (remotionCliJs) {
      cmd = process.execPath;
      cmdArgs = [remotionCliJs, ...args];
      spawnEnv = { ...process.env, ELECTRON_RUN_AS_NODE: "1" };
    } else {
      cmd = join(process.cwd(), "node_modules/.bin/remotion");
      cmdArgs = args;
      const nodeBinDir = process.execPath.replace(/\/node$/, "");
      spawnEnv = { ...process.env, PATH: `${nodeBinDir}:${process.env.PATH ?? ""}` };
    }

    const child = spawn(cmd, cmdArgs, {
      cwd: spawnCwd,
      env: spawnEnv,
      stdio: ["ignore", "pipe", "pipe"],
      shell: false,
    });

    let stderr = "";

    const updateProgress = async (line: string) => {
      const bundleMatch = line.match(/Bundling\s+(\d+)%/);
      if (bundleMatch) {
        const p = (parseInt(bundleMatch[1]) / 100) * 0.1;
        await writeStatus(renderId, { progress: p, status: "rendering", filePath: outputPath, ext }).catch(() => {});
        return;
      }
      const renderMatch = line.match(/Rendered\s+(\d+)\/(\d+)/);
      if (renderMatch) {
        const done = parseInt(renderMatch[1]);
        const total = parseInt(renderMatch[2]);
        if (total > 0) {
          const p = 0.1 + (done / total) * 0.9;
          await writeStatus(renderId, { progress: p, status: "rendering", filePath: outputPath, ext }).catch(() => {});
        }
      }
    };

    child.stdout.on("data", (data: Buffer) => {
      updateProgress(data.toString());
    });

    child.stderr.on("data", (data: Buffer) => {
      const line = data.toString();
      stderr += line;
      updateProgress(line);
    });

    child.on("close", async (code) => {
      if (code === 0) {
        await writeStatus(renderId, { progress: 1, status: "done", filePath: outputPath, ext }).catch(() => {});
      } else {
        await writeStatus(renderId, { progress: 0, status: "error", error: stderr.slice(-4000) || `Exit code ${code}`, filePath: outputPath, ext }).catch(() => {});
      }
    });

    child.on("error", async (err) => {
      await writeStatus(renderId, { progress: 0, status: "error", error: `Spawn failed: ${err.message}`, filePath: outputPath, ext }).catch(() => {});
    });

    return NextResponse.json({ renderId });
  } catch (error) {
    await writeStatus(renderId, { progress: 0, status: "error", error: String(error) }).catch(() => {});
    return NextResponse.json({ error: String(error), renderId }, { status: 500 });
  }
}
