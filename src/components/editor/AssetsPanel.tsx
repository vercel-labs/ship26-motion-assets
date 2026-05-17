"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { ChevronDown, ChevronRight, Upload } from "lucide-react";
import { ASSET_REGISTRY, type AssetCategory, type Asset } from "@/lib/assets";
import { MODULE_REGISTRY } from "@/lib/module-registry";
import { loadPresets } from "@/lib/presets";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

const SECTIONS: { category: AssetCategory; label: string }[] = [
  { category: "svg", label: "SVGs" },
  { category: "image", label: "Images" },
  { category: "pngSequence", label: "PNG Sequences" },
];

type ExpandedSection = AssetCategory | "module" | null;

const UPLOADED_STORAGE_KEY = "ship26-uploaded-assets";

const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "webp", "avif"]);
const SVG_EXTENSIONS = new Set(["svg"]);
const ACCEPT_ATTR = ".svg,.png,.jpg,.jpeg,.gif,.webp,.avif,image/*";

function categorizeFile(fileName: string): { category: "svg" | "image"; folder: string } | null {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  if (SVG_EXTENSIONS.has(ext)) return { category: "svg", folder: "svg" };
  if (IMAGE_EXTENSIONS.has(ext)) return { category: "image", folder: "img" };
  return null;
}

/** A user-uploaded asset, kept in localStorage so it persists across reloads
 *  and shows up alongside the bundled ASSET_REGISTRY entries. */
type UploadedAsset =
  | { id: string; name: string; category: "svg"; src: string; thumbnail: string }
  | { id: string; name: string; category: "image"; src: string; thumbnail: string };

/** An image asset discovered by scanning all presets' image references.
 *  Surfaced in the Images section so frequently-used preset images are
 *  visible without hardcoding them in the asset registry. */
interface DiscoveredImage {
  id: string;
  name: string;
  category: "image";
  src: string;
  thumbnail: string;
}

function prettifyFileName(path: string): string {
  const base = path.split(/[\\/]/).pop() ?? path;
  const noExt = base.replace(/\.[^.]+$/, "");
  // Replace _ and - and runs of spaces with single spaces, then title-case words.
  return noExt
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((w) => (w.length ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

function loadUploaded(): UploadedAsset[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(UPLOADED_STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as UploadedAsset[];
  } catch {
    return [];
  }
}

function saveUploaded(list: UploadedAsset[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(UPLOADED_STORAGE_KEY, JSON.stringify(list));
}

export const AssetsPanel: React.FC = () => {
  const [expanded, setExpanded] = useState<ExpandedSection>("svg");
  const [uploaded, setUploaded] = useState<UploadedAsset[]>([]);
  const [discovered, setDiscovered] = useState<DiscoveredImage[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setUploaded(loadUploaded());
  }, []);

  // Scan all presets for images they reference. The bundled image registry
  // is empty; this surfaces every image already in use without us having to
  // hardcode entries.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const presets = await loadPresets();
        const srcs = new Set<string>();
        for (const p of presets) {
          for (const screen of p.screens ?? []) {
            for (const img of screen.images ?? []) {
              if (img?.src) srcs.add(img.src);
            }
          }
        }
        const list: DiscoveredImage[] = Array.from(srcs)
          .sort((a, b) => a.localeCompare(b))
          .map((src) => ({
            id: `discovered-image-${src}`,
            name: prettifyFileName(src),
            category: "image",
            src,
            thumbnail: src,
          }));
        if (!cancelled) setDiscovered(list);
      } catch (err) {
        console.warn("AssetsPanel: failed to scan presets for images:", err);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const handleUploadClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFiles = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    const added: UploadedAsset[] = [];
    const skipped: string[] = [];

    for (const file of Array.from(files)) {
      const cat = categorizeFile(file.name);
      if (!cat) { skipped.push(file.name); continue; }

      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", cat.folder);

      try {
        const res = await fetch("/api/upload", { method: "POST", body: fd });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (data.error) throw new Error(data.error);

        const path: string = data.path;
        const baseName = file.name.replace(/\.[^.]+$/, "");
        added.push({
          id: `uploaded-${cat.category}-${path}`,
          name: baseName,
          category: cat.category,
          src: path,
          thumbnail: path,
        });
      } catch (e) {
        toast.error(`Upload failed for ${file.name}`, { description: String((e as Error).message) });
      }
    }

    if (added.length) {
      setUploaded((prev) => {
        // Dedupe by id (re-uploading same filename replaces the prior entry).
        const map = new Map(prev.map((a) => [a.id, a]));
        for (const a of added) map.set(a.id, a);
        const next = Array.from(map.values());
        saveUploaded(next);
        return next;
      });
      // Open the section the first uploaded file landed in.
      setExpanded(added[0].category);
      toast.success(`Uploaded ${added.length} file${added.length === 1 ? "" : "s"}`);
    }
    if (skipped.length) {
      toast.error(`Skipped (unsupported type): ${skipped.join(", ")}`);
    }
    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, []);

  const handleRemoveUploaded = useCallback((id: string) => {
    setUploaded((prev) => {
      const next = prev.filter((a) => a.id !== id);
      saveUploaded(next);
      return next;
    });
  }, []);

  // Merge registry + uploaded + discovered (from presets) for display.
  // Dedupe so we don't show the same image twice if it's both uploaded and
  // referenced by a preset.
  const assetsByCategory = (
    category: AssetCategory,
  ): Array<Asset | UploadedAsset | DiscoveredImage> => {
    const registry = ASSET_REGISTRY.filter((a) => a.category === category);
    const userAdded = uploaded.filter((u) => u.category === category);
    const fromPresets = category === "image" ? discovered : [];

    const seen = new Set<string>();
    const out: Array<Asset | UploadedAsset | DiscoveredImage> = [];
    for (const a of [...registry, ...userAdded, ...fromPresets]) {
      const key = "src" in a ? a.src : (a as Asset & { folder: string }).folder;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(a);
    }
    return out;
  };

  return (
    <div className="flex flex-col gap-2">
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPT_ATTR}
        multiple
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
      <Button
        variant="outline"
        size="sm"
        className="h-7 text-[10px] gap-1.5 justify-start"
        onClick={handleUploadClick}
        disabled={uploading}
        title="Upload SVG, PNG, JPG, GIF, WebP, or AVIF — saved to public/svg or public/img"
      >
        <Upload className="h-3 w-3" />
        {uploading ? "Uploading…" : "Upload asset"}
      </Button>

      {SECTIONS.map(({ category, label }) => {
        const assets = assetsByCategory(category);
        const isOpen = expanded === category;
        return (
          <div key={category}>
            <button
              className="flex items-center gap-1.5 w-full text-left text-xs font-mono uppercase tracking-wider text-muted-foreground hover:text-foreground py-1"
              onClick={() => setExpanded(isOpen ? null : category)}
            >
              {isOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
              {label}
              <span className="text-[10px] ml-auto">{assets.length}</span>
            </button>
            {isOpen && (
              <div className="grid grid-cols-2 gap-1.5 pt-1 pb-2">
                {assets.length === 0 ? (
                  <p className="col-span-2 text-[10px] text-muted-foreground font-mono py-2 text-center">
                    No assets
                  </p>
                ) : (
                  assets.map((asset) => {
                    const isUserUploaded = "id" in asset && asset.id.startsWith("uploaded-");
                    const srcOrFolder = "src" in asset ? asset.src : (asset as Asset & { folder: string }).folder;
                    return (
                      <div
                        key={asset.id}
                        className="relative flex flex-col items-center gap-1 rounded border border-border p-2 bg-accent/30"
                      >
                        {isUserUploaded && (
                          <button
                            className="absolute top-0.5 right-0.5 text-[10px] text-muted-foreground hover:text-red-400 px-1 leading-none"
                            onClick={() => handleRemoveUploaded((asset as UploadedAsset).id)}
                            title="Remove from panel (keeps the file on disk)"
                          >
                            ×
                          </button>
                        )}
                        <div className="h-10 w-full flex items-center justify-center">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={asset.thumbnail}
                            alt={asset.name}
                            loading="lazy"
                            className="max-h-10 max-w-full object-contain"
                          />
                        </div>
                        <span className="text-[10px] font-mono text-foreground truncate w-full text-center">
                          {asset.name}
                        </span>
                        <span className="text-[10px] font-mono text-muted-foreground truncate w-full text-center">
                          {srcOrFolder}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* Modules */}
      <div>
        <button
          className="flex items-center gap-1.5 w-full text-left text-xs font-mono uppercase tracking-wider text-muted-foreground hover:text-foreground py-1"
          onClick={() => setExpanded(expanded === "module" ? null : "module")}
        >
          {expanded === "module" ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          Modules
          <span className="text-[10px] ml-auto">{MODULE_REGISTRY.length}</span>
        </button>
        {expanded === "module" && (
          <div className="grid grid-cols-2 gap-1.5 pt-1 pb-2">
            {MODULE_REGISTRY.length === 0 ? (
              <p className="col-span-2 text-[10px] text-muted-foreground font-mono py-2 text-center">
                No modules
              </p>
            ) : (
              MODULE_REGISTRY.map((mod) => (
                <div
                  key={mod.id}
                  className="flex flex-col items-center gap-1 rounded border border-border p-2 bg-accent/30"
                >
                  <div className="h-10 w-full flex items-center justify-center">
                    {mod.thumbnail && (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={mod.thumbnail}
                        alt={mod.name}
                        loading="lazy"
                        className="max-h-10 max-w-full object-contain"
                        style={{ imageRendering: "pixelated" }}
                      />
                    )}
                  </div>
                  <span className="text-[10px] font-mono text-foreground truncate w-full text-center">
                    {mod.name}
                  </span>
                  <span className="text-[10px] font-mono text-muted-foreground truncate w-full text-center">
                    {mod.propDefs.length} prop{mod.propDefs.length !== 1 ? "s" : ""}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
