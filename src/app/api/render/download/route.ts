import { NextResponse } from "next/server";
import { readFile, unlink } from "fs/promises";
import { join } from "path";
import { rendersDir } from "@/lib/server-paths";

const CONTENT_TYPE_MAP: Record<string, string> = {
  mp4: "video/mp4",
  webm: "video/webm",
  gif: "image/gif",
  mov: "video/quicktime",
};

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const renderId = searchParams.get("id");

  if (!renderId) {
    return NextResponse.json({ error: "Missing render ID" }, { status: 400 });
  }

  try {
    const statusFile = join(rendersDir(), `render-status-${renderId}.json`);
    const statusData = JSON.parse(await readFile(statusFile, "utf-8"));

    if (statusData.status !== "done" || !statusData.filePath) {
      return NextResponse.json({ error: "Render not ready" }, { status: 404 });
    }

    const fileBuffer = await readFile(statusData.filePath);
    const ext = statusData.ext ?? "mp4";
    const contentType = CONTENT_TYPE_MAP[ext] ?? "application/octet-stream";

    unlink(statusData.filePath).catch(() => {});
    unlink(statusFile).catch(() => {});
    unlink(join(rendersDir(), `props-${renderId}.json`)).catch(() => {});

    return new NextResponse(new Uint8Array(fileBuffer), {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="export.${ext}"`,
        "Content-Length": String(fileBuffer.length),
      },
    });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
