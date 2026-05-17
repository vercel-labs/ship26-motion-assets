"use client";

import React, { useRef, useCallback, useEffect, useState } from "react";

export type MaskMode = "off" | "paint" | "erase";

interface MaskPainterProps {
  displayWidth: number;
  displayHeight: number;
  compositionWidth: number;
  compositionHeight: number;
  gridSize: number;
  gutterPct: number;
  mask: number[][] | undefined;
  onMaskChange: (mask: number[][]) => void;
  mode: MaskMode;
  brushSize: number;
  /** Show mask overlay without painting interaction (preview only) */
  showPreview?: boolean;
  maskExpansion?: number;
}

function computeGridDims(
  compWidth: number,
  compHeight: number,
  gridSize: number,
  gutterPct: number,
) {
  const base = Math.round(gridSize * 1.5);
  const ratio = compWidth / compHeight;
  let cols: number, rows: number;
  if (ratio > 1.2) {
    cols = Math.round((base * ratio) / 8) * 8;
    rows = base;
  } else if (ratio < 0.8) {
    cols = base;
    rows = Math.round(base / ratio / 8) * 8;
  } else {
    cols = base;
    rows = base;
  }
  const shortSide = Math.min(compWidth, compHeight);
  const shortCount = Math.min(cols, rows);
  const denom = shortCount + ((shortCount - 1) * gutterPct) / 100;
  const cellSz = Math.max(4, Math.floor(shortSide / denom));
  const gutter = Math.round((cellSz * gutterPct) / 100);
  const tw = cols * cellSz + (cols - 1) * gutter;
  const th = rows * cellSz + (rows - 1) * gutter;
  const offX = Math.floor((compWidth - tw) / 2);
  const offY = Math.floor((compHeight - th) / 2);
  return { rows, cols, cellSz, gutter, offX, offY };
}

export { computeGridDims as computeMaskGridDims };

/** Check if cell (dr, dc) is within the circular brush */
function inBrush(dr: number, dc: number, radius: number): boolean {
  return dr * dr + dc * dc <= radius * radius;
}

export const MaskPainter: React.FC<MaskPainterProps> = ({
  displayWidth,
  displayHeight,
  compositionWidth,
  compositionHeight,
  gridSize,
  gutterPct,
  mask,
  onMaskChange,
  mode,
  brushSize,
  showPreview,
  maskExpansion = 0,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paintingRef = useRef(false);
  const [localMask, setLocalMask] = useState<number[][]>([]);
  const [hoverCell, setHoverCell] = useState<{ row: number; col: number } | null>(null);

  const grid = computeGridDims(compositionWidth, compositionHeight, gridSize, gutterPct);
  const scaleX = displayWidth / compositionWidth;
  const scaleY = displayHeight / compositionHeight;

  useEffect(() => {
    if (!mask || mask.length === 0) {
      setLocalMask(
        Array.from({ length: grid.rows }, () => new Array(grid.cols).fill(0)),
      );
      return;
    }
    // Exact match — use directly
    if (mask.length === grid.rows && mask[0]?.length === grid.cols) {
      setLocalMask(mask);
      return;
    }
    // Resample stored mask to current grid resolution
    const maskRows = mask.length;
    const maskCols = mask[0]?.length ?? 0;
    const resampled = Array.from({ length: grid.rows }, (_, r) =>
      Array.from({ length: grid.cols }, (_, c) => {
        const mr = Math.min(maskRows - 1, Math.floor(r * maskRows / grid.rows));
        const mc = Math.min(maskCols - 1, Math.floor(c * maskCols / grid.cols));
        return mask[mr]?.[mc] ?? 0;
      })
    );
    setLocalMask(resampled);
  }, [mask, grid.rows, grid.cols]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const step = grid.cellSz + grid.gutter;
    const isInteractive = mode !== "off";

    // Brush is a `brushSize × brushSize` square centred on the hovered cell.
    // UI uses step=2 so brushSize is always odd; Math.floor handles any stale data.
    const brushRadius = Math.floor(brushSize / 2);
    const brushCells = new Set<string>();
    if (hoverCell && isInteractive) {
      for (let dr = -brushRadius; dr <= brushRadius; dr++) {
        for (let dc = -brushRadius; dc <= brushRadius; dc++) {
          const nr = hoverCell.row + dr;
          const nc = hoverCell.col + dc;
          if (nr >= 0 && nr < grid.rows && nc >= 0 && nc < grid.cols) {
            brushCells.add(`${nr},${nc}`);
          }
        }
      }
    }

    // Build expansion cells
    const expansionCells = new Set<string>();
    if (maskExpansion > 0) {
      for (let r = 0; r < grid.rows; r++) {
        for (let c = 0; c < grid.cols; c++) {
          if ((localMask[r]?.[c] ?? 0) > 0) continue;
          let near = false;
          for (let dr = -maskExpansion; dr <= maskExpansion && !near; dr++) {
            for (let dc = -maskExpansion; dc <= maskExpansion && !near; dc++) {
              if (dr * dr + dc * dc > maskExpansion * maskExpansion) continue;
              const nr = r + dr, nc = c + dc;
              if (nr >= 0 && nr < grid.rows && nc >= 0 && nc < grid.cols && (localMask[nr]?.[nc] ?? 0) > 0) {
                near = true;
              }
            }
          }
          if (near) expansionCells.add(`${r},${c}`);
        }
      }
    }

    for (let r = 0; r < grid.rows; r++) {
      for (let c = 0; c < grid.cols; c++) {
        const val = localMask[r]?.[c] ?? 0;
        const px = grid.offX + c * step;
        const py = grid.offY + r * step;
        const sx = px * scaleX;
        const sy = py * scaleY;
        const sw = grid.cellSz * scaleX;
        const sh = grid.cellSz * scaleY;
        const underBrush = brushCells.has(`${r},${c}`);
        const isExpansion = expansionCells.has(`${r},${c}`);

        if (val > 0) {
          ctx.fillStyle = underBrush
            ? (mode === "erase" ? "rgba(100, 100, 255, 0.4)" : "rgba(255, 60, 60, 0.5)")
            : "rgba(255, 60, 60, 0.35)";
          ctx.fillRect(sx, sy, sw, sh);
        } else if (isExpansion) {
          ctx.fillStyle = "rgba(180, 40, 40, 0.2)";
          ctx.fillRect(sx, sy, sw, sh);
        } else if (underBrush) {
          ctx.fillStyle = mode === "erase" ? "rgba(100, 100, 255, 0.15)" : "rgba(255, 60, 60, 0.2)";
          ctx.fillRect(sx, sy, sw, sh);
        } else if (isInteractive) {
          ctx.strokeStyle = "rgba(255, 255, 255, 0.06)";
          ctx.lineWidth = 0.5;
          ctx.strokeRect(sx, sy, sw, sh);
        }
      }
    }
  }, [localMask, grid, scaleX, scaleY, hoverCell, mode, brushSize, maskExpansion]);

  useEffect(() => {
    draw();
  }, [draw]);

  const getGridCell = useCallback(
    (e: React.MouseEvent) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return null;
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const cx = mx / scaleX;
      const cy = my / scaleY;
      const step = grid.cellSz + grid.gutter;
      const col = Math.floor((cx - grid.offX) / step);
      const row = Math.floor((cy - grid.offY) / step);
      if (row < 0 || row >= grid.rows || col < 0 || col >= grid.cols) return null;
      return { row, col };
    },
    [grid, scaleX, scaleY],
  );

  const paintCell = useCallback(
    (row: number, col: number, value: number) => {
      const brushRadius = Math.floor(brushSize / 2);
      setLocalMask((prev) => {
        const next = prev.map((r) => [...r]);
        let changed = false;
        for (let dr = -brushRadius; dr <= brushRadius; dr++) {
          for (let dc = -brushRadius; dc <= brushRadius; dc++) {
            const nr = row + dr;
            const nc = col + dc;
            if (nr >= 0 && nr < prev.length && nc >= 0 && nc < (prev[0]?.length ?? 0)) {
              if (next[nr][nc] !== value) {
                next[nr][nc] = value;
                changed = true;
              }
            }
          }
        }
        return changed ? next : prev;
      });
    },
    [brushSize],
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (mode === "off") return;
      e.preventDefault();
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      paintingRef.current = true;
      const value = mode === "erase" ? 0 : 1;
      const cell = getGridCell(e);
      if (cell) paintCell(cell.row, cell.col, value);
    },
    [mode, getGridCell, paintCell],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      const cell = getGridCell(e);
      setHoverCell(cell);
      if (!paintingRef.current || mode === "off") return;
      const value = mode === "erase" ? 0 : 1;
      if (cell) paintCell(cell.row, cell.col, value);
    },
    [mode, getGridCell, paintCell],
  );

  const handlePointerUp = useCallback(() => {
    if (paintingRef.current) {
      paintingRef.current = false;
      onMaskChange(localMask);
    }
  }, [localMask, onMaskChange]);

  const handlePointerLeave = useCallback(() => {
    setHoverCell(null);
  }, []);

  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
  }, []);

  const isVisible = mode !== "off" || (showPreview && mask && mask.some(row => row.some(v => v > 0)));
  if (!isVisible) return null;

  const isInteractive = mode !== "off";

  return (
    <canvas
      ref={canvasRef}
      width={displayWidth}
      height={displayHeight}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width: displayWidth,
        height: displayHeight,
        cursor: isInteractive ? "none" : "default",
        zIndex: 10,
        pointerEvents: isInteractive ? "auto" : "none",
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      onContextMenu={handleContextMenu}
    />
  );
};
