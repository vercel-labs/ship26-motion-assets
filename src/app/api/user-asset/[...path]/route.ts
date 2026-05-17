import { NextResponse } from "next/server";
import { readFile, stat, readdir } from "fs/promises";
import { join, extname, normalize, sep } from "path";
import { IS_ELECTRON, uploadDir, pngSeqsDir } from "@/lib/server-paths";

const MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".svg": "image/svg+xml",
};

// Serves user-uploaded assets that live under app.getPath('userData') when the
// app is running inside Electron. In plain web dev mode this route is unused
// (assets sit under /public and Next serves them directly).
export async function GET(
  _request: Request,
  context: { params: Promise<{ path: string[] }> },
) {
  if (!IS_ELECTRON) {
    return NextResponse.json({ error: "Not in Electron mode" }, { status: 404 });
  }

  const { path: parts } = await context.params;
  if (!parts || parts.length === 0) {
    return NextResponse.json({ error: "Missing path" }, { status: 400 });
  }

  const folder = parts[0];
  const decoded = parts.slice(1).map((p) => decodeURIComponent(p));

  // Guard against ../ traversal.
  const joined = decoded.join("/");
  const normalized = normalize(joined);
  if (normalized.startsWith("..") || normalized.includes(`..${sep}`)) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  let basePath: string;
  if (folder === "img" || folder === "svg") {
    basePath = uploadDir(folder);
  } else if (folder === "png-seqs") {
    if (decoded.length === 0) {
      return NextResponse.json({ error: "Missing sequence path" }, { status: 400 });
    }
    const [subfolder, ...rest] = decoded;
    basePath = pngSeqsDir(subfolder);
    return serveFile(join(basePath, ...rest));
  } else {
    return NextResponse.json({ error: "Unknown folder" }, { status: 400 });
  }

  return serveFile(join(basePath, ...decoded));
}

async function serveFile(absPath: string): Promise<Response> {
  try {
    const s = await stat(absPath);
    if (s.isDirectory()) {
      // Convenience: list the directory so PNG-sequence discovery works.
      const entries = await readdir(absPath);
      return NextResponse.json({ files: entries });
    }
    const buf = await readFile(absPath);
    const contentType = MIME[extname(absPath).toLowerCase()] ?? "application/octet-stream";
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(buf.length),
        "Cache-Control": "no-cache",
      },
    });
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
}
