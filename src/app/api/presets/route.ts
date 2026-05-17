import { NextResponse } from "next/server";
import { writeFile } from "fs/promises";
import { join } from "path";
import { BUILT_IN_FILE_PATHS } from "@/lib/built-in-presets";
import { IS_ELECTRON } from "@/lib/server-paths";

/**
 * Sync a built-in preset's state back to its on-disk JSON file.
 * Body: { presetId: string, state: { format, screens, styleConfig, devConfig, generalConfig } }
 * Only ids registered in BUILT_IN_FILE_PATHS are accepted.
 */
export async function POST(request: Request) {
  if (IS_ELECTRON) {
    return NextResponse.json(
      { error: "Sync to Code is disabled in the packaged app." },
      { status: 503 },
    );
  }
  try {
    const body = await request.json();
    const presetId: string | undefined = body?.presetId;
    const state = body?.state;

    if (!presetId || typeof presetId !== "string") {
      return NextResponse.json({ error: "Missing presetId" }, { status: 400 });
    }
    const relPath = BUILT_IN_FILE_PATHS[presetId];
    if (!relPath) {
      return NextResponse.json(
        { error: `Preset "${presetId}" is not a built-in (no file mapping)` },
        { status: 400 },
      );
    }
    if (!state || typeof state !== "object") {
      return NextResponse.json({ error: "Missing state payload" }, { status: 400 });
    }

    const filePath = join(process.cwd(), relPath);
    await writeFile(filePath, JSON.stringify(state, null, 2) + "\n");
    return NextResponse.json({ ok: true, file: relPath });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
