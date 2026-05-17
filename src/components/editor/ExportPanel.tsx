"use client";

import React, { useState, useCallback, useRef, useEffect } from "react";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Button } from "@/components/ui/button";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import type { VideoFormatKey } from "@/lib/formats";
import { VIDEO_FORMATS } from "@/lib/formats";

type ExportFormat = "mp4" | "webm" | "gif" | "prores";

const FORMAT_INFO: Record<ExportFormat, { label: string; ext: string; description: string }> = {
  mp4: { label: "MP4", ext: "mp4", description: "H.264 — universal, plays everywhere" },
  webm: { label: "WebM", ext: "webm", description: "VP8 — smaller files, good for web" },
  gif: { label: "GIF", ext: "gif", description: "Animated GIF — no audio, large files" },
  prores: { label: "ProRes", ext: "mov", description: "Lossless — for professional editing" },
};

const CRF_DEFAULTS: Record<string, number> = {
  mp4: 18,
  webm: 28,
};

interface ExportPanelProps {
  format: VideoFormatKey;
  inputProps: Record<string, unknown>;
  presetName?: string;
}

export const ExportPanel: React.FC<ExportPanelProps> = ({ format, inputProps, presetName }) => {
  const [exportFormat, setExportFormat] = useState<ExportFormat>("mp4");
  const [crf, setCrf] = useState(18);
  const [scale, setScale] = useState(1);
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const hasCrf = exportFormat === "mp4" || exportFormat === "webm";
  const videoFormat = VIDEO_FORMATS[format];

  // Update CRF when format changes
  useEffect(() => {
    if (CRF_DEFAULTS[exportFormat]) {
      setCrf(CRF_DEFAULTS[exportFormat]);
    }
  }, [exportFormat]);

  const handleExport = useCallback(async () => {
    setRendering(true);
    setProgress(0);
    setError(null);

    try {
      // Start render
      const res = await fetch("/api/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          format: exportFormat,
          crf: hasCrf ? crf : undefined,
          scale,
          videoFormat: format,
          inputProps,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to start render");
      }

      const { renderId } = await res.json();

      // Poll for progress
      pollRef.current = setInterval(async () => {
        try {
          const statusRes = await fetch(`/api/render/status?id=${renderId}`);
          const status = await statusRes.json();
          setProgress(status.progress ?? 0);

          if (status.status === "done") {
            if (pollRef.current) clearInterval(pollRef.current);
            pollRef.current = null;

            // Download the file
            const downloadRes = await fetch(`/api/render/download?id=${renderId}`);
            if (!downloadRes.ok) throw new Error("Download failed");

            const blob = await downloadRes.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            const name = (presetName ?? "export").replace(/[^a-zA-Z0-9-_ ]/g, "").replace(/\s+/g, "-");
            const date = new Date().toISOString().slice(0, 16).replace("T", "_").replace(/:/g, "");
            a.download = `${name}_${format}_${date}.${FORMAT_INFO[exportFormat].ext}`;
            a.click();
            URL.revokeObjectURL(url);

            setRendering(false);
            setProgress(1);
          } else if (status.status === "error") {
            if (pollRef.current) clearInterval(pollRef.current);
            pollRef.current = null;
            setRendering(false);
            setError(status.error || "Render failed");
          }
        } catch (err) {
          if (pollRef.current) clearInterval(pollRef.current);
          pollRef.current = null;
          setRendering(false);
          setError(String(err));
        }
      }, 500);
    } catch (err) {
      setRendering(false);
      setError(String(err));
    }
  }, [exportFormat, crf, scale, format, inputProps, hasCrf]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  return (
    <div className="flex flex-col">
      {/* Main horizontal control row */}
      <div className="flex items-center gap-5 px-6 py-4">
        {/* Resolution (read-only) */}
        <div className="flex items-baseline gap-1.5 shrink-0">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Res</Label>
          <span className="text-xs font-mono text-foreground">
            {Math.round(videoFormat.width * scale)}×{Math.round(videoFormat.height * scale)}
          </span>
        </div>

        {/* Scale */}
        <div className="flex items-center gap-1.5 shrink-0">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Scale</Label>
          <div className="flex gap-1">
            {[0.5, 1, 2].map((s) => (
              <Button
                key={s}
                variant={scale === s ? "default" : "outline"}
                size="sm"
                className="h-7 px-2 text-xs leading-none"
                onClick={() => setScale(s)}
              >
                {s}x
              </Button>
            ))}
          </div>
        </div>

        {/* Spacer pushes Quality/Format/CTA cluster to the right */}
        <div className="flex-1" />

        {/* Quality */}
        {hasCrf && (
          <div className="flex items-center gap-2 shrink-0 min-w-[180px] max-w-[260px]">
            <Label className="text-[10px] uppercase tracking-wider text-muted-foreground shrink-0">Quality</Label>
            <Slider
              value={[crf]}
              onValueChange={([v]) => setCrf(v)}
              min={0}
              max={exportFormat === "mp4" ? 51 : 63}
              step={1}
              className="flex-1"
            />
            <span className="text-xs font-mono text-foreground w-6 text-right shrink-0">{crf}</span>
          </div>
        )}

        {/* Format */}
        <div className="flex items-center gap-1.5 shrink-0">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Format</Label>
          <Select value={exportFormat} onValueChange={(v) => setExportFormat(v as ExportFormat)}>
            <SelectTrigger className="h-7 w-24 px-2 text-xs font-mono">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(FORMAT_INFO) as ExportFormat[]).map((f) => (
                <SelectItem key={f} value={f} className="text-xs">
                  {FORMAT_INFO[f].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Primary CTA */}
        <Button
          variant="default"
          size="sm"
          className="h-9 px-4 shrink-0"
          onClick={handleExport}
          disabled={rendering}
        >
          {rendering ? `Rendering ${Math.round(progress * 100)}%` : `Export ${FORMAT_INFO[exportFormat].label}`}
        </Button>
      </div>

      {/* Render progress bar (only visible when rendering) */}
      {rendering && (
        <div className="h-1 bg-accent overflow-hidden">
          <div
            className="h-full bg-foreground transition-all duration-300"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>
      )}

      {/* Error / Success messages below the bar */}
      {error && (
        <p className="px-6 pb-3 text-[10px] font-mono text-red-400 break-all">{error}</p>
      )}
      {!rendering && progress === 1 && !error && (
        <p className="px-6 pb-3 text-[10px] font-mono text-green-400">Export complete</p>
      )}
    </div>
  );
};
