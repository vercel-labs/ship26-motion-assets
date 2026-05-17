import { join } from "path";
import { tmpdir } from "os";

// When the Next.js server is launched from Electron's main process, the main
// process sets ELECTRON_USER_DATA to `app.getPath('userData')`. Any time we
// need to write something that wouldn't be writable inside the asar bundle,
// route it through here.
export const IS_ELECTRON = !!process.env.ELECTRON_USER_DATA;
const USER_DATA = process.env.ELECTRON_USER_DATA ?? "";

export function userDataJsonPath(): string {
  if (IS_ELECTRON) return join(USER_DATA, "user-data.json");
  return join(process.cwd(), "src/lib/user-data.json");
}

// Where uploaded raster/SVG assets live on disk.
export function uploadDir(folder: "img" | "svg"): string {
  if (IS_ELECTRON) return join(USER_DATA, "uploads", folder);
  return join(process.cwd(), "public", folder);
}

// Where uploaded PNG sequences live on disk.
export function pngSeqsDir(subfolder: string): string {
  if (IS_ELECTRON) return join(USER_DATA, "uploads", "png-seqs", subfolder);
  return join(process.cwd(), "public", "png-seqs", subfolder);
}

// Public URL prefix used to serve user-uploaded assets from the renderer.
// In dev, Next serves /img and /svg directly from /public.
// In Electron, those paths are inside userData and not statically served, so
// we expose them via a Next route handler at /api/user-asset/[...].
export function uploadedAssetUrl(folder: "img" | "svg", filename: string): string {
  if (IS_ELECTRON) return `/api/user-asset/${folder}/${encodeURIComponent(filename)}`;
  return `/${folder}/${filename}`;
}

export function uploadedSeqUrl(subfolder: string): string {
  if (IS_ELECTRON) return `/api/user-asset/png-seqs/${encodeURIComponent(subfolder)}`;
  return `/png-seqs/${subfolder}`;
}

// Where renders + their status files are written.
export function rendersDir(): string {
  if (IS_ELECTRON) return join(USER_DATA, "renders");
  return tmpdir();
}
