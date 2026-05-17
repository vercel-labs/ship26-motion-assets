import { NextResponse } from "next/server";
import { readFile } from "fs/promises";
import { join } from "path";
import { rendersDir } from "@/lib/server-paths";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const renderId = searchParams.get("id");

  if (!renderId) {
    return NextResponse.json({ error: "Missing render ID" }, { status: 400 });
  }

  try {
    const data = await readFile(join(rendersDir(), `render-status-${renderId}.json`), "utf-8");
    return NextResponse.json(JSON.parse(data));
  } catch {
    return NextResponse.json({ progress: 0, status: "unknown" });
  }
}
