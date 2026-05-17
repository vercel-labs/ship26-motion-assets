import { NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import { join } from "path";
import { uploadDir, uploadedAssetUrl } from "@/lib/server-paths";

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const folderRaw = (formData.get("folder") as string) || "img";
    const folder: "img" | "svg" = folderRaw === "svg" ? "svg" : "img";

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const destDir = uploadDir(folder);
    await mkdir(destDir, { recursive: true });
    const destPath = join(destDir, safeName);

    await writeFile(destPath, buffer);

    return NextResponse.json({ path: uploadedAssetUrl(folder, safeName) });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
