import { NextResponse } from "next/server";
import { exec } from "child_process";
import { promisify } from "util";
import { IS_ELECTRON } from "@/lib/server-paths";

export const dynamic = "force-dynamic";

const execAsync = promisify(exec);

const FILES_TO_SYNC = [
  "src/lib/user-data.json",
  "src/lib/default-preset.json",
];

async function run(cmd: string) {
  return execAsync(cmd, { cwd: process.cwd(), maxBuffer: 10 * 1024 * 1024 });
}

export async function POST() {
  if (IS_ELECTRON) {
    return NextResponse.json(
      { ok: false, error: "Git sync is disabled in the packaged app." },
      { status: 503 },
    );
  }
  const steps: string[] = [];
  try {
    // 1. Pull latest, autostash to protect any unrelated working-tree edits
    steps.push("pull");
    await run("git pull --rebase --autostash");

    // 2. Stage only the preset files (not unrelated work)
    steps.push("add");
    await run(`git add ${FILES_TO_SYNC.join(" ")}`);

    // 3. Are there staged changes?
    steps.push("diff");
    const { stdout: staged } = await run("git diff --cached --name-only");
    const hasNew = staged.trim().length > 0;

    if (hasNew) {
      steps.push("commit");
      const ts = new Date().toISOString().replace("T", " ").slice(0, 16);
      // Escape for shell — keep simple, avoid $/`/" in message
      const msg = `Preset edits (${ts})`;
      await run(`git commit -m ${JSON.stringify(msg)}`);
    }

    // 4. Push (covers both new commit and any prior unpushed commits)
    steps.push("push");
    const { stdout: pushOut, stderr: pushErr } = await run("git push");
    const pushedSomething =
      /\bnew (branch|tag)\b|->/.test(pushOut + pushErr) &&
      !/Everything up-to-date/i.test(pushOut + pushErr);

    return NextResponse.json({
      ok: true,
      committed: hasNew,
      pushed: pushedSomething,
      message: hasNew
        ? "Synced — committed and pushed"
        : pushedSomething
          ? "Pushed pending commits"
          : "Up to date",
    });
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; message?: string };
    return NextResponse.json(
      {
        ok: false,
        failedStep: steps[steps.length - 1] ?? "unknown",
        error: (e.stderr || e.stdout || e.message || String(err)).trim(),
      },
      { status: 500 }
    );
  }
}
