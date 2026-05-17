import { NextResponse } from "next/server";
import { readFile, writeFile, mkdir } from "fs/promises";
import { dirname } from "path";
import { userDataJsonPath } from "@/lib/server-paths";

export const dynamic = "force-dynamic";

export async function GET() {
  const filePath = userDataJsonPath();
  try {
    const raw = await readFile(filePath, "utf-8");
    return NextResponse.json(JSON.parse(raw));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return NextResponse.json({ presets: [], folders: [] });
    }
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const filePath = userDataJsonPath();
  try {
    const data = await request.json();
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, JSON.stringify(data, null, 2) + "\n");
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
