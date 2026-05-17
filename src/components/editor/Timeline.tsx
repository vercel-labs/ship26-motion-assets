"use client";

import React, { useState, useCallback, useEffect, useRef } from "react";
import { type Screen, createScreen } from "@/types";
import { Button } from "@/components/ui/button";
import { Plus, X, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

interface TimelineProps {
  screens: Screen[];
  selectedScreenId: string | null;
  onSelect: (id: string) => void;
  onAdd: (screen: Screen) => void;
  onRemove: (id: string) => void;
  onReorder: (screens: Screen[]) => void;
  onScreenUpdate: (id: string, patch: Partial<Screen>) => void;
  onDuplicate: (screen: Screen) => void;
}

// Get PNG sequence duration in composition frames (accounting for fps and speed)
function getPngSequenceCompositionFrames(ps: { frameCount: number; fps: number; speed?: number }): number {
  const compositionFps = 30;
  const speed = ps.speed ?? 1;
  // Source frames / (sourceFps / compositionFps) / speed = composition frames needed
  return Math.ceil(ps.frameCount / (ps.fps / compositionFps) / speed);
}

export const Timeline: React.FC<TimelineProps> = ({
  screens,
  selectedScreenId,
  onSelect,
  onAdd,
  onRemove,
  onReorder,
  onScreenUpdate,
  onDuplicate,
}) => {
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [minFrames, setMinFrames] = useState<Record<string, number>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // Compute minimum duration per screen based on PNG sequence durations
  useEffect(() => {
    const result: Record<string, number> = {};
    for (const screen of screens) {
      const seqs = screen.pngSequences ?? [];
      if (seqs.length === 0) {
        result[screen.id] = 30; // 1s minimum
        continue;
      }
      const durations = seqs.map((ps) => getPngSequenceCompositionFrames(ps));
      result[screen.id] = Math.max(30, ...durations);
    }
    setMinFrames(result);
  }, [screens.map((s) => s.pngSequences?.map((p) => `${p.frameCount}:${p.fps}:${p.speed}`).join(",")).join("|")]);

  const handleDragStart = useCallback(
    (e: React.DragEvent, id: string) => {
      setDragId(id);
      e.dataTransfer.effectAllowed = "move";
    },
    []
  );

  const handleDragOver = useCallback(
    (e: React.DragEvent, id: string) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setDragOverId(id);
    },
    []
  );

  const handleDrop = useCallback(
    (e: React.DragEvent, targetId: string) => {
      e.preventDefault();
      setDragOverId(null);
      setDragId(null);

      if (!dragId || dragId === targetId) return;

      const fromIndex = screens.findIndex((s) => s.id === dragId);
      const toIndex = screens.findIndex((s) => s.id === targetId);
      if (fromIndex === -1 || toIndex === -1) return;

      const next = [...screens];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      onReorder(next);
    },
    [dragId, screens, onReorder]
  );

  const handleDragEnd = useCallback(() => {
    setDragId(null);
    setDragOverId(null);
  }, []);

  const startEditing = useCallback((screen: Screen, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingId(screen.id);
    setEditValue((screen.durationInFrames / 30).toFixed(1));
  }, []);

  const commitEdit = useCallback((screenId: string) => {
    const seconds = parseFloat(editValue);
    if (!isNaN(seconds) && seconds > 0) {
      const frames = Math.round(seconds * 30);
      const min = minFrames[screenId] ?? 30;
      const clamped = Math.max(min, Math.min(900, frames));
      onScreenUpdate(screenId, { durationInFrames: clamped });
    }
    setEditingId(null);
  }, [editValue, minFrames, onScreenUpdate]);

  // Focus input when editing starts
  useEffect(() => {
    if (editingId && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editingId]);

  return (
    <div className="border-t border-border bg-background px-4 py-3">
      <div className="flex items-end justify-center gap-2 overflow-x-auto">
        {screens.map((screen) => {
          const seconds = (screen.durationInFrames / 30).toFixed(1);
          const isEditing = editingId === screen.id;
          const hasPngSequence = (screen.pngSequences ?? []).length > 0;

          return (
            <div
              key={screen.id}
              className="flex flex-col items-center gap-1 shrink-0"
            >
              {/* Duration input */}
              {isEditing ? (
                <input
                  ref={inputRef}
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  onBlur={() => commitEdit(screen.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitEdit(screen.id);
                    if (e.key === "Escape") setEditingId(null);
                  }}
                  className="w-12 h-5 text-[10px] font-mono text-center bg-transparent border border-border rounded px-1 focus:outline-none focus:border-white/40"
                  onClick={(e) => e.stopPropagation()}
                />
              ) : (
                <button
                  className="text-[10px] font-mono text-muted-foreground hover:text-foreground transition-colors cursor-text"
                  onClick={(e) => startEditing(screen, e)}
                  title={hasPngSequence ? `Min: ${((minFrames[screen.id] ?? 30) / 30).toFixed(1)}s (seq)` : "Click to edit duration"}
                >
                  {seconds}s
                </button>
              )}

              {/* Screen button */}
              <div
                draggable
                onDragStart={(e) => handleDragStart(e, screen.id)}
                onDragOver={(e) => handleDragOver(e, screen.id)}
                onDrop={(e) => handleDrop(e, screen.id)}
                onDragEnd={handleDragEnd}
                onClick={() => onSelect(screen.id)}
                className={cn(
                  "group relative flex items-center gap-1.5 rounded-md border px-3 py-2 cursor-grab transition-all select-none",
                  "hover:border-white/20",
                  selectedScreenId === screen.id
                    ? "border-white/40 bg-white/5"
                    : "border-border bg-accent",
                  dragId === screen.id && "opacity-40 cursor-grabbing",
                  dragOverId === screen.id &&
                    dragId !== screen.id &&
                    "border-white/30 border-dashed"
                )}
              >
                <span className="text-xs font-mono text-foreground truncate max-w-[120px]">
                  {screen.name}
                </span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onDuplicate(screen);
                  }}
                  className="absolute -top-1.5 -left-1.5 h-4 w-4 rounded-full bg-white/10 text-white/50 flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-blue-600 hover:text-white transition-all"
                >
                  <Copy className="h-2.5 w-2.5" />
                </button>
                {screens.length > 1 && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemove(screen.id);
                    }}
                    className="absolute -top-1.5 -right-1.5 h-4 w-4 rounded-full bg-white/10 text-white/50 flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-red-600 hover:text-white transition-all"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}

        <button
          className="aspect-square h-8 rounded-md border border-dashed border-border flex items-center justify-center text-muted-foreground hover:border-white/20 hover:text-foreground transition-all shrink-0"
          onClick={() => onAdd(createScreen())}
          title="Add screen"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
