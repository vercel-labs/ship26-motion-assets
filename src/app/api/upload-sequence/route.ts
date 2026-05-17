import { NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import { join } from "path";
import { pngSeqsDir, uploadedSeqUrl } from "@/lib/server-paths";

/**
 * Multi-file uploader for PNG sequences. Accepts:
 *   - `subfolder`: name to create under public/png-seqs/ (sanitized)
 *   - `files`:     repeated form field, one File per PNG in the sequence
 */
export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const rawSubfolder = (formData.get("subfolder") as string) || "untitled-seq";
    const files = formData.getAll("files") as File[];

    if (files.length === 0) {
      return NextResponse.json({ error: "No files provided" }, { status: 400 });
    }

    const safeSubfolder = rawSubfolder.replace(/[^a-zA-Z0-9._-]/g, "_");
    const destDir = pngSeqsDir(safeSubfolder);
    await mkdir(destDir, { recursive: true });

    for (const file of files) {
      const baseName = file.name.split(/[\/\\]/).pop() ?? file.name;
      const bytes = await file.arrayBuffer();
      await writeFile(join(destDir, baseName), Buffer.from(bytes));
    }

    return NextResponse.json({
      ok: true,
      folder: uploadedSeqUrl(safeSubfolder),
      count: files.length,
    });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
