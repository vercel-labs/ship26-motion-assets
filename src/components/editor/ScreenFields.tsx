"use client";

import React, { useState, useRef, useCallback } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Plus, Trash2, Copy, AlignLeft, AlignCenter, AlignRight, Type, ImageIcon, Film, Shapes, Code, Puzzle, Paintbrush, Eraser, XCircle, ChevronDown, ChevronRight, FolderOpen, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Eye, EyeOff } from "lucide-react";
import * as Popover from "@radix-ui/react-popover";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import type { Screen, TextBox, TextJustification, TextAnchor, ImageElement, PngSequenceElement, SvgElement, ModuleElement, RevealWipeMode } from "@/types";
import { createModuleElement, resolveTextAnchor, getAnchorOffsetFractions } from "@/types";
import { estimateTextBoxSize } from "@/lib/text-metrics";
import type { ScriptElement, ScriptCommand } from "@/lib/script-commands";
import { createScriptElement, SCRIPT_PRESETS } from "@/lib/script-commands";
import { MODULE_REGISTRY, getModuleById, getDefaultProps, type ModulePropDef } from "@/lib/module-registry";
import { FONT_OPTIONS } from "@/lib/fonts";
import { TEXT_ANIMATION_PRESETS } from "@/lib/text-animations";
import { AssetPickerButton } from "./AssetPickerButton";

interface ScreenFieldsProps {
  screen: Screen;
  canvasWidth: number;
  canvasHeight: number;
  /** Project-wide pixel-reveal duration; per-element overrides fall back to this. */
  globalRevealDuration: number;
  /** Project-wide mask-transition duration; per-screen overrides fall back to this. */
  globalMaskTransitionDuration: number;
  selectedTextBoxId: string | null;
  onSelectTextBox: (id: string | null) => void;
  onUpdate: (id: string, patch: Partial<Screen>) => void;
  onTextBoxUpdate: (screenId: string, textBoxId: string, patch: Partial<TextBox>) => void;
  onTextBoxAdd: (screenId: string) => void;
  onTextBoxRemove: (screenId: string, textBoxId: string) => void;
  onImageAdd: (screenId: string) => void;
  onImageUpdate: (screenId: string, imageId: string, patch: Partial<ImageElement>) => void;
  onImageRemove: (screenId: string, imageId: string) => void;
  onPngSequenceAdd: (screenId: string) => void;
  onPngSequenceUpdate: (screenId: string, elementId: string, patch: Partial<PngSequenceElement>) => void;
  onPngSequenceRemove: (screenId: string, elementId: string) => void;
  onSvgAdd: (screenId: string) => void;
  onSvgUpdate: (screenId: string, svgId: string, patch: Partial<SvgElement>) => void;
  onSvgRemove: (screenId: string, svgId: string) => void;
  maskMode: "off" | "paint" | "erase";
  onMaskModeChange: (mode: "off" | "paint" | "erase") => void;
  onMaskChange: (mask: number[][]) => void;
  onMaskClear: () => void;
  brushSize: number;
  onBrushSizeChange: (size: number) => void;
  maskExpansion: number;
  onMaskExpansionChange: (expansion: number) => void;
  maskMenuOpen: boolean;
  onMaskMenuOpenChange: (open: boolean) => void;
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function NumField({ label, value, onChange, step = 1, suffix }: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  step?: number;
  suffix?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <Label className="text-xs shrink-0">{label}</Label>
      <div className="flex items-center gap-1">
        <input
          type="number"
          value={step < 1 ? value : Math.round(value)}
          onChange={(e) => {
            const v = step < 1 ? parseFloat(e.target.value) : parseInt(e.target.value);
            if (!isNaN(v)) onChange(v);
          }}
          step={step}
          className="w-16 h-6 rounded-md border border-input bg-transparent px-2 text-[10px] font-mono text-right focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        />
        {suffix && <span className="text-[10px] text-muted-foreground font-mono">{suffix}</span>}
      </div>
    </div>
  );
}

const ANCHOR_OPTIONS: TextAnchor[] = [
  "top-left", "top-center", "top-right",
  "middle-left", "middle-center", "middle-right",
  "bottom-left", "bottom-center", "bottom-right",
];

function AnchorIcon({ anchor }: { anchor: TextAnchor }) {
  const [v, h] = anchor.split("-") as ["top" | "middle" | "bottom", "left" | "center" | "right"];
  const cx = h === "left" ? 3 : h === "right" ? 11 : 7;
  const cy = v === "top" ? 3 : v === "bottom" ? 11 : 7;
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <rect x="2" y="2" width="10" height="10" fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1" />
      <rect x={cx - 1} y={cy - 1} width="2" height="2" fill="currentColor" />
    </svg>
  );
}

function AnchorGrid({ value, onChange }: { value: TextAnchor; onChange: (a: TextAnchor) => void }) {
  return (
    <div className="grid grid-cols-3 gap-0.5">
      {ANCHOR_OPTIONS.map((a) => {
        const selected = value === a;
        return (
          <button
            key={a}
            type="button"
            onClick={() => onChange(a)}
            aria-label={a}
            aria-pressed={selected}
            title={a.replace("-", " ")}
            className={`h-5 w-5 flex items-center justify-center rounded-sm border transition-colors ${
              selected
                ? "border-foreground bg-foreground/15 text-foreground"
                : "border-border bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <AnchorIcon anchor={a} />
          </button>
        );
      })}
    </div>
  );
}

export const ScreenFields: React.FC<ScreenFieldsProps> = ({
  screen,
  canvasWidth,
  canvasHeight,
  globalRevealDuration,
  globalMaskTransitionDuration,
  selectedTextBoxId,
  onSelectTextBox,
  onUpdate,
  onTextBoxUpdate,
  onTextBoxAdd,
  onTextBoxRemove,
  onImageAdd,
  onImageUpdate,
  onImageRemove,
  onPngSequenceAdd,
  onPngSequenceUpdate,
  onPngSequenceRemove,
  onSvgAdd,
  onSvgUpdate,
  onSvgRemove,
  maskMode,
  onMaskModeChange,
  onMaskChange,
  onMaskClear,
  brushSize,
  onBrushSizeChange,
  maskExpansion,
  onMaskExpansionChange,
  maskMenuOpen,
  onMaskMenuOpenChange,
}) => {
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const dragItemRef = useRef<string | null>(null);
  const dragOverRef = useRef<string | null>(null);

  const toggle = (id: string) => {
    const next = expandedId === id ? null : id;
    setExpandedId(next);
    // Sync text box selection with editor viewport
    const isTextBox = screen.textBoxes.some((tb) => tb.id === id);
    onSelectTextBox(isTextBox && next === id ? id : null);
  };

  // Build unified element list
  type Entry =
    | { type: "text"; id: string; data: TextBox }
    | { type: "image"; id: string; data: ImageElement }
    | { type: "pngSequence"; id: string; data: PngSequenceElement }
    | { type: "svg"; id: string; data: SvgElement }
    | { type: "script"; id: string; data: ScriptElement }
    | { type: "module"; id: string; data: ModuleElement };

  const unorderedElements: Entry[] = [
    ...screen.textBoxes.map((d): Entry => ({ type: "text", id: d.id, data: d })),
    ...(screen.images ?? []).map((d): Entry => ({ type: "image", id: d.id, data: d })),
    ...(screen.pngSequences ?? []).map((d): Entry => ({ type: "pngSequence", id: d.id, data: d })),
    ...(screen.svgs ?? []).map((d): Entry => ({ type: "svg", id: d.id, data: d })),
    ...(screen.scripts ?? []).map((d): Entry => ({ type: "script", id: d.id, data: d })),
    ...(screen.modules ?? []).map((d): Entry => ({ type: "module", id: d.id, data: d })),
  ];

  // Sort by contentOrder if available (first = bottom, last = top in render)
  const contentOrder = screen.contentOrder ?? unorderedElements.map((e) => e.id);
  const orderMap = new Map(contentOrder.map((id, i) => [id, i]));
  const elements = [...unorderedElements].sort(
    (a, b) => (orderMap.get(a.id) ?? 999) - (orderMap.get(b.id) ?? 999),
  );

  const handleDragEnd = useCallback(() => {
    const fromId = dragItemRef.current;
    const toId = dragOverRef.current;
    dragItemRef.current = null;
    dragOverRef.current = null;
    if (!fromId || !toId || fromId === toId) return;

    const order = elements.map((e) => e.id);
    const fromIdx = order.indexOf(fromId);
    const toIdx = order.indexOf(toId);
    if (fromIdx === -1 || toIdx === -1) return;

    order.splice(fromIdx, 1);
    order.splice(toIdx, 0, fromId);
    onUpdate(screen.id, { contentOrder: order });
  }, [elements, onUpdate, screen.id]);

  const handleToggleVisibility = (entry: Entry) => {
    const hidden = !(entry.data as { hidden?: boolean }).hidden;
    switch (entry.type) {
      case "text": onTextBoxUpdate(screen.id, entry.id, { hidden }); break;
      case "image": onImageUpdate(screen.id, entry.id, { hidden }); break;
      case "pngSequence": onPngSequenceUpdate(screen.id, entry.id, { hidden }); break;
      case "svg": onSvgUpdate(screen.id, entry.id, { hidden }); break;
      case "script": onUpdate(screen.id, { scripts: (screen.scripts ?? []).map((s) => s.id === entry.id ? { ...s, hidden } : s) }); break;
      case "module": onUpdate(screen.id, { modules: (screen.modules ?? []).map((m) => m.id === entry.id ? { ...m, hidden } : m) }); break;
    }
  };

  const isHidden = (entry: Entry) => !!(entry.data as { hidden?: boolean }).hidden;

  const getIcon = (type: Entry["type"]) => {
    switch (type) {
      case "text": return <Type className="h-3 w-3 shrink-0 opacity-50" />;
      case "image": return <ImageIcon className="h-3 w-3 shrink-0 opacity-50" />;
      case "pngSequence": return <Film className="h-3 w-3 shrink-0 opacity-50" />;
      case "svg": return <Shapes className="h-3 w-3 shrink-0 opacity-50" />;
      case "script": return <Code className="h-3 w-3 shrink-0 opacity-50" />;
      case "module": return <Puzzle className="h-3 w-3 shrink-0 opacity-50" />;
    }
  };

  const getLabel = (entry: Entry) => {
    switch (entry.type) {
      case "text": return entry.data.content.split("\n")[0] || "Empty";
      case "image": return entry.data.src.split("/").pop() ?? "Image";
      case "pngSequence": return entry.data.folder.split("/").pop() ?? "Sequence";
      case "svg": return entry.data.src.split("/").pop() ?? "SVG";
      case "script": return entry.data.name || "Script";
      case "module": return getModuleById(entry.data.moduleId)?.name ?? entry.data.moduleId;
    }
  };

  const handleRemove = (entry: Entry) => {
    switch (entry.type) {
      case "text": onTextBoxRemove(screen.id, entry.id); break;
      case "image": onImageRemove(screen.id, entry.id); break;
      case "pngSequence": onPngSequenceRemove(screen.id, entry.id); break;
      case "svg": onSvgRemove(screen.id, entry.id); break;
      case "script": onUpdate(screen.id, { scripts: (screen.scripts ?? []).filter((s) => s.id !== entry.id) }); break;
      case "module": onUpdate(screen.id, { modules: (screen.modules ?? []).filter((m) => m.id !== entry.id) }); break;
    }
    if (expandedId === entry.id) setExpandedId(null);
  };

  const handleDuplicate = (entry: Entry) => {
    const newId = crypto.randomUUID();
    switch (entry.type) {
      case "text": {
        const clone = { ...entry.data, id: newId };
        onUpdate(screen.id, { textBoxes: [...screen.textBoxes, clone] });
        break;
      }
      case "image": {
        const clone = { ...entry.data, id: newId };
        onUpdate(screen.id, { images: [...(screen.images ?? []), clone] });
        break;
      }
      case "pngSequence": {
        const clone = { ...entry.data, id: newId };
        onUpdate(screen.id, { pngSequences: [...(screen.pngSequences ?? []), clone] });
        break;
      }
      case "svg": {
        const clone = { ...entry.data, id: newId };
        onUpdate(screen.id, { svgs: [...(screen.svgs ?? []), clone] });
        break;
      }
      case "script": {
        const clone = { ...entry.data, id: newId, commands: [...entry.data.commands] };
        onUpdate(screen.id, { scripts: [...(screen.scripts ?? []), clone] });
        break;
      }
      case "module": {
        const clone = { ...entry.data, id: newId, props: { ...entry.data.props } };
        onUpdate(screen.id, { modules: [...(screen.modules ?? []), clone] });
        break;
      }
    }
    if (screen.contentOrder) {
      const idx = screen.contentOrder.indexOf(entry.id);
      const newOrder = [...screen.contentOrder];
      newOrder.splice(idx + 1, 0, newId);
      onUpdate(screen.id, { contentOrder: newOrder });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <Field label="Screen Name">
        <Input
          value={screen.name}
          onChange={(e) => onUpdate(screen.id, { name: e.target.value })}
        />
      </Field>

      {/* Content header + Add menu */}
      <div className="flex items-center justify-between pt-3 border-t border-border">
        <Label>Content</Label>
        <Popover.Root open={addMenuOpen} onOpenChange={setAddMenuOpen}>
          <Popover.Trigger asChild>
            <Button variant="outline" size="sm" className="h-7 px-2 text-xs">
              <Plus className="h-3 w-3 mr-1" />
              Add
            </Button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              className="z-50 rounded-md border border-border bg-background p-1 shadow-lg"
              side="bottom"
              sideOffset={4}
              align="end"
              collisionPadding={8}
            >
              <button className="flex w-full items-center gap-2 rounded-sm px-3 py-1.5 text-xs font-mono hover:bg-accent hover:text-accent-foreground cursor-pointer" onClick={() => { onTextBoxAdd(screen.id); setAddMenuOpen(false); }}>
                <Type className="h-3 w-3" /> Text Box
              </button>
              <button className="flex w-full items-center gap-2 rounded-sm px-3 py-1.5 text-xs font-mono hover:bg-accent hover:text-accent-foreground cursor-pointer" onClick={() => { onImageAdd(screen.id); setAddMenuOpen(false); }}>
                <ImageIcon className="h-3 w-3" /> Image
              </button>
              <button className="flex w-full items-center gap-2 rounded-sm px-3 py-1.5 text-xs font-mono hover:bg-accent hover:text-accent-foreground cursor-pointer" onClick={() => { onPngSequenceAdd(screen.id); setAddMenuOpen(false); }}>
                <Film className="h-3 w-3" /> PNG Sequence
              </button>
              <button className="flex w-full items-center gap-2 rounded-sm px-3 py-1.5 text-xs font-mono hover:bg-accent hover:text-accent-foreground cursor-pointer" onClick={() => { onSvgAdd(screen.id); setAddMenuOpen(false); }}>
                <Shapes className="h-3 w-3" /> SVG
              </button>
              <button className="flex w-full items-center gap-2 rounded-sm px-3 py-1.5 text-xs font-mono hover:bg-accent hover:text-accent-foreground cursor-pointer" onClick={() => { onUpdate(screen.id, { scripts: [...(screen.scripts ?? []), createScriptElement()] }); setAddMenuOpen(false); }}>
                <Code className="h-3 w-3" /> Script
              </button>
              {MODULE_REGISTRY.map((mod) => (
                <button key={mod.id} className="flex w-full items-center gap-2 rounded-sm px-3 py-1.5 text-xs font-mono hover:bg-accent hover:text-accent-foreground cursor-pointer" onClick={() => {
                  const el = createModuleElement(mod.id, getDefaultProps(mod));
                  onUpdate(screen.id, { modules: [...(screen.modules ?? []), el] });
                  setAddMenuOpen(false);
                }}>
                  <Puzzle className="h-3 w-3" /> {mod.name}
                </button>
              ))}
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      </div>

      {elements.length === 0 && (
        <span className="text-[10px] text-muted-foreground font-mono">No content yet</span>
      )}

      {/* Unified element list */}
      <div className="flex flex-col gap-1">
        {elements.map((entry, idx) => {
          const isOpen = expandedId === entry.id;
          return (
            <div key={entry.id}>
              <div
                draggable
                onDragStart={() => { dragItemRef.current = entry.id; }}
                onDragOver={(e) => { e.preventDefault(); dragOverRef.current = entry.id; }}
                onDrop={(e) => { e.preventDefault(); handleDragEnd(); }}
                onDragEnd={handleDragEnd}
                className={`flex items-center gap-2 px-2 py-1.5 rounded cursor-grab text-xs font-mono transition-colors ${
                  isOpen ? "bg-accent text-accent-foreground" : "hover:bg-accent/50"
                }`}
                onClick={() => toggle(entry.id)}
              >
                <span className="text-[10px] text-muted-foreground w-3 text-center shrink-0">{idx + 1}</span>
                {getIcon(entry.type)}
                <span className={`flex-1 truncate ${isHidden(entry) ? "opacity-30" : ""}`}>{getLabel(entry)}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  className={`h-5 w-5 p-0 shrink-0 ${isHidden(entry) ? "opacity-50" : ""}`}
                  onClick={(e) => { e.stopPropagation(); handleToggleVisibility(entry); }}
                  title={isHidden(entry) ? "Show" : "Hide"}
                >
                  {isHidden(entry) ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-5 w-5 p-0 shrink-0"
                  onClick={(e) => { e.stopPropagation(); handleDuplicate(entry); }}
                  title="Duplicate"
                >
                  <Copy className="h-3 w-3" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-5 w-5 p-0 shrink-0"
                  onClick={(e) => { e.stopPropagation(); handleRemove(entry); }}
                  title="Delete"
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
                {isOpen ? <ChevronDown className="h-3 w-3 shrink-0 opacity-50" /> : <ChevronRight className="h-3 w-3 shrink-0 opacity-50" />}
              </div>

              {isOpen && (
                <div className="flex flex-col gap-2 pl-5 pr-1 pt-2 pb-3">
                  {entry.type === "text" && <TextFields tb={entry.data} screenId={screen.id} canvasWidth={canvasWidth} canvasHeight={canvasHeight} onUpdate={onTextBoxUpdate} />}
                  {entry.type === "image" && <ImageFields img={entry.data} screenId={screen.id} globalRevealDuration={globalRevealDuration} onUpdate={onImageUpdate} />}
                  {entry.type === "pngSequence" && <PngSequenceFields ps={entry.data} screenId={screen.id} onUpdate={onPngSequenceUpdate} />}
                  {entry.type === "svg" && <SvgFields svg={entry.data} screenId={screen.id} globalRevealDuration={globalRevealDuration} onUpdate={onSvgUpdate} />}
                  {entry.type === "script" && <ScriptFields script={entry.data} screenId={screen.id} onUpdate={(sid, scriptId, patch) => {
                    onUpdate(sid, { scripts: (screen.scripts ?? []).map((s) => s.id === scriptId ? { ...s, ...patch } : s) });
                  }} />}
                  {entry.type === "module" && <ModuleFields mod={entry.data} screenId={screen.id} onUpdate={onUpdate} screen={screen} />}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Exclusion Mask */}
      <MaskSection
        mask={screen.exclusionMask}
        maskMode={maskMode}
        onMaskModeChange={onMaskModeChange}
        onMaskClear={onMaskClear}
        brushSize={brushSize}
        onBrushSizeChange={onBrushSizeChange}
        maskExpansion={maskExpansion}
        onMaskExpansionChange={onMaskExpansionChange}
        transitionOffset={screen.maskTransitionOffset}
        transitionDuration={screen.maskTransitionDuration}
        globalTransitionDuration={globalMaskTransitionDuration}
        onTransitionOffsetChange={(v) => onUpdate(screen.id, { maskTransitionOffset: v })}
        onTransitionDurationChange={(v) => onUpdate(screen.id, { maskTransitionDuration: v })}
        open={maskMenuOpen}
        onOpenChange={onMaskMenuOpenChange}
      />
    </div>
  );
};

/* ── Inline settings components per element type ── */

const CollapsibleGroup: React.FC<{ label: string; defaultOpen?: boolean; children: React.ReactNode }> = ({ label, defaultOpen = false, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="flex flex-col gap-1.5">
      <button
        className="flex items-center gap-1.5 w-full text-left text-xs font-mono uppercase tracking-wider text-muted-foreground hover:text-foreground py-0.5"
        onClick={() => setOpen(!open)}
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        {label}
      </button>
      {open && <div className="flex flex-col gap-2 pl-1">{children}</div>}
    </div>
  );
};

const TextFields: React.FC<{ tb: TextBox; screenId: string; canvasWidth: number; canvasHeight: number; onUpdate: (sid: string, tid: string, patch: Partial<TextBox>) => void }> = ({ tb, screenId, canvasWidth, canvasHeight, onUpdate }) => (
  <>
    <Field label="Content">
      <textarea
        value={tb.content}
        onChange={(e) => onUpdate(screenId, tb.id, { content: e.target.value })}
        rows={3}
        className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-y font-mono"
      />
    </Field>

    <CollapsibleGroup label="Animation" defaultOpen>
      <Field label="Preset">
        <Select value={tb.animationType ?? "dissolve"} onValueChange={(v) => onUpdate(screenId, tb.id, { animationType: v as import("@/lib/text-animations").TextAnimationType })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{TEXT_ANIMATION_PRESETS.map((p) => <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>)}</SelectContent>
        </Select>
      </Field>
      {((tb.animationType ?? "dissolve") === "word-slide" || tb.animationType === "line-slide") && (
        <div className="flex flex-col gap-1.5">
          <Label>Direction</Label>
          <div className="flex gap-1">
            {([["left", ArrowRight], ["right", ArrowLeft], ["up", ArrowDown], ["down", ArrowUp]] as const).map(([dir, Icon]) => (
              <Button key={dir} variant={(tb.slideDirection ?? "right") === dir ? "default" : "outline"} size="sm" className="flex-1 h-8" onClick={() => onUpdate(screenId, tb.id, { slideDirection: dir })}>
                <Icon className="h-3.5 w-3.5" />
              </Button>
            ))}
          </div>
        </div>
      )}
      {tb.animationType === "typewriter" && (
        <div className="flex items-center justify-between">
          <Label className="text-xs">Cursor</Label>
          <Button variant={tb.typewriterCursor ? "secondary" : "outline"} size="sm" className="h-6 px-2 text-[10px]" onClick={() => onUpdate(screenId, tb.id, { typewriterCursor: !tb.typewriterCursor })}>
            {tb.typewriterCursor ? "On" : "Off"}
          </Button>
        </div>
      )}
      <NumField label="In Offset" value={tb.animationDelay ?? 0} onChange={(v) => onUpdate(screenId, tb.id, { animationDelay: v })} suffix="f" />
      <NumField label="Out Offset" value={tb.animationOutDelay ?? 0} onChange={(v) => onUpdate(screenId, tb.id, { animationOutDelay: v })} suffix="f" />
      <div className="flex items-center justify-between gap-2">
        <NumField label="Duration" value={tb.animationDuration ?? 15} onChange={(v) => onUpdate(screenId, tb.id, { animationDuration: v })} suffix="f" />
        {tb.animationDuration != null && (
          <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[10px] text-muted-foreground" onClick={() => onUpdate(screenId, tb.id, { animationDuration: undefined })}>Reset</Button>
        )}
      </div>
      {(tb.animationType ?? "dissolve") !== "none" && (
        <div className="flex items-center justify-between">
          <Label className="text-xs">Reveal</Label>
          <div className="flex gap-1">
            <Button variant={!tb.revealInDisabled ? "secondary" : "outline"} size="sm" className="h-6 px-2 text-[10px]" onClick={() => onUpdate(screenId, tb.id, { revealInDisabled: !tb.revealInDisabled })}>In</Button>
            <Button variant={!tb.revealOutDisabled ? "secondary" : "outline"} size="sm" className="h-6 px-2 text-[10px]" onClick={() => onUpdate(screenId, tb.id, { revealOutDisabled: !tb.revealOutDisabled })}>Out</Button>
          </div>
        </div>
      )}
    </CollapsibleGroup>

    <CollapsibleGroup label="Typography">
      <div className="flex flex-col gap-1.5">
        <Label>Justification</Label>
        <div className="flex gap-1">
          {(["left", "center", "right"] as TextJustification[]).map((j) => (
            <Button key={j} variant={tb.justification === j ? "default" : "outline"} size="sm" className="flex-1 h-8" onClick={() => onUpdate(screenId, tb.id, { justification: j })}>
              {j === "left" && <AlignLeft className="h-3.5 w-3.5" />}
              {j === "center" && <AlignCenter className="h-3.5 w-3.5" />}
              {j === "right" && <AlignRight className="h-3.5 w-3.5" />}
            </Button>
          ))}
        </div>
      </div>
      <Field label="Font">
        <Select value={tb.fontFamily} onValueChange={(v) => onUpdate(screenId, tb.id, { fontFamily: v })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{FONT_OPTIONS.map((f) => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}</SelectContent>
        </Select>
      </Field>
      <NumField label="Size" value={tb.fontSize} onChange={(v) => onUpdate(screenId, tb.id, { fontSize: v })} suffix="px" step={2} />
      <NumField label="Weight" value={tb.fontWeight} onChange={(v) => onUpdate(screenId, tb.id, { fontWeight: v })} step={100} />
      <NumField label="Spacing" value={tb.letterSpacing} onChange={(v) => onUpdate(screenId, tb.id, { letterSpacing: v })} suffix="em" step={0.01} />
      <NumField label="Line Height" value={tb.lineHeight ?? 1.1} onChange={(v) => onUpdate(screenId, tb.id, { lineHeight: v })} step={0.05} />
    </CollapsibleGroup>

    <CollapsibleGroup label="Position">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs shrink-0">Anchor</Label>
        <AnchorGrid
          value={resolveTextAnchor(tb)}
          onChange={(a) => {
            // Compensate xPercent/yPercent so the box stays in the same
            // visual spot when the anchor moves. Anchor offset fractions
            // describe how far the box shifts from its (x, y) point;
            // translating into percent space requires the canvas dims.
            const oldFr = getAnchorOffsetFractions(resolveTextAnchor(tb));
            const newFr = getAnchorOffsetFractions(a);
            const { width: tw, height: th } = estimateTextBoxSize(tb);
            const dxPct = (oldFr.x - newFr.x) * (tw / canvasWidth) * 100;
            const dyPct = (oldFr.y - newFr.y) * (th / canvasHeight) * 100;
            const round = (n: number) => Math.round(n * 100) / 100;
            onUpdate(screenId, tb.id, {
              anchor: a,
              xPercent: round(tb.xPercent + dxPct),
              yPercent: round(tb.yPercent + dyPct),
            });
          }}
        />
      </div>
      <NumField label="X" value={tb.xPercent} onChange={(v) => onUpdate(screenId, tb.id, { xPercent: v })} suffix="%" step={0.1} />
      <NumField label="Y" value={tb.yPercent} onChange={(v) => onUpdate(screenId, tb.id, { yPercent: v })} suffix="%" step={0.1} />
    </CollapsibleGroup>
  </>
);

const ImageFields: React.FC<{ img: ImageElement; screenId: string; globalRevealDuration: number; onUpdate: (sid: string, iid: string, patch: Partial<ImageElement>) => void }> = ({ img, screenId, globalRevealDuration, onUpdate }) => (
  <>
    <Field label="Source">
      <div className="flex gap-1">
        <Input value={img.src} onChange={(e) => onUpdate(screenId, img.id, { src: e.target.value })} placeholder="/img/filename.png" className="flex-1" />
        <AssetPickerButton categories={["image"]} onSelect={(asset) => { if (asset.category === "image") onUpdate(screenId, img.id, { src: asset.src }); }} />
        <FilePickerButton accept="image/*" folder="img" onUploaded={(path) => onUpdate(screenId, img.id, { src: path })} />
      </div>
    </Field>
    <NumField label="X" value={img.xPercent} onChange={(v) => onUpdate(screenId, img.id, { xPercent: v })} suffix="%" step={0.1} />
    <NumField label="Y" value={img.yPercent} onChange={(v) => onUpdate(screenId, img.id, { yPercent: v })} suffix="%" step={0.1} />
    <NumField label="Scale" value={img.scalePercent} onChange={(v) => onUpdate(screenId, img.id, { scalePercent: v })} suffix="%" />
    <div className="flex items-center justify-between">
      <Label className="text-xs">Reveal</Label>
      <Button variant={!img.revealInDisabled || !img.revealOutDisabled ? "secondary" : "outline"} size="sm" className="h-6 px-2 text-[10px]" onClick={() => {
        const allOff = img.revealInDisabled && img.revealOutDisabled;
        onUpdate(screenId, img.id, { revealInDisabled: !allOff, revealOutDisabled: !allOff });
      }}>Pixel</Button>
    </div>
    {(!img.revealInDisabled || !img.revealOutDisabled) && (
      <>
        <div className="flex items-center justify-between pl-2">
          <div className="flex gap-1">
            <Button variant={!img.revealInDisabled ? "secondary" : "outline"} size="sm" className="h-6 px-2 text-[10px]" onClick={() => onUpdate(screenId, img.id, { revealInDisabled: !img.revealInDisabled })}>In</Button>
            <Button variant={!img.revealOutDisabled ? "secondary" : "outline"} size="sm" className="h-6 px-2 text-[10px]" onClick={() => onUpdate(screenId, img.id, { revealOutDisabled: !img.revealOutDisabled })}>Out</Button>
          </div>
        </div>
        {!img.revealInDisabled && (
          <div className="pl-2"><NumField label="In Offset" value={img.revealInDelay ?? 0} onChange={(v) => onUpdate(screenId, img.id, { revealInDelay: v })} suffix="f" /></div>
        )}
        {!img.revealOutDisabled && (
          <div className="pl-2"><NumField label="Out Offset" value={img.revealOutDelay ?? 0} onChange={(v) => onUpdate(screenId, img.id, { revealOutDelay: v })} suffix="f" /></div>
        )}
        <div className="pl-2 flex items-center justify-between gap-2">
          <NumField label="Duration" value={img.revealDuration ?? globalRevealDuration} onChange={(v) => onUpdate(screenId, img.id, { revealDuration: v })} suffix="f" />
          {img.revealDuration != null && (
            <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[10px] text-muted-foreground" onClick={() => onUpdate(screenId, img.id, { revealDuration: undefined })}>Reset</Button>
          )}
        </div>
        <div className="pl-2 flex items-center justify-between gap-2">
          <Label className="text-xs shrink-0">Mode</Label>
          <div className="flex items-center gap-1">
            <Select
              value={img.wipeMode ?? "__default__"}
              onValueChange={(v) => onUpdate(screenId, img.id, { wipeMode: v === "__default__" ? undefined : (v as RevealWipeMode) })}
            >
              <SelectTrigger className="h-6 w-24 text-[10px] font-mono"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__default__">Default</SelectItem>
                <SelectItem value="linear">Linear</SelectItem>
                <SelectItem value="random">Random</SelectItem>
                <SelectItem value="noise">Noise</SelectItem>
              </SelectContent>
            </Select>
            {img.wipeMode != null && (
              <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[10px] text-muted-foreground" onClick={() => onUpdate(screenId, img.id, { wipeMode: undefined })}>Reset</Button>
            )}
          </div>
        </div>
      </>
    )}
    <div className="flex items-center justify-between">
      <Label className="text-xs">Fade</Label>
      <Button
        variant={img.fadeOvalSize !== undefined || img.fadeOvalSizeY !== undefined || img.fadeSize !== undefined || img.fadeOvalOffsetX !== undefined || img.fadeOvalOffsetY !== undefined ? "secondary" : "outline"}
        size="sm"
        className="h-6 px-2 text-[10px]"
        onClick={() => {
          const enabled = img.fadeOvalSize !== undefined || img.fadeOvalSizeY !== undefined || img.fadeSize !== undefined || img.fadeOvalOffsetX !== undefined || img.fadeOvalOffsetY !== undefined;
          if (enabled) onUpdate(screenId, img.id, { fadeOvalSize: undefined, fadeOvalSizeY: undefined, fadeOvalOffsetX: undefined, fadeOvalOffsetY: undefined, fadeSize: undefined, fadeOvalGuide: undefined });
          else onUpdate(screenId, img.id, { fadeOvalSize: 60, fadeOvalSizeY: 80, fadeOvalOffsetX: 0, fadeOvalOffsetY: 0, fadeSize: 30, fadeOvalGuide: true });
        }}
      >Oval</Button>
    </div>
    {(img.fadeOvalSize !== undefined || img.fadeOvalSizeY !== undefined || img.fadeSize !== undefined || img.fadeOvalOffsetX !== undefined || img.fadeOvalOffsetY !== undefined) && (
      <>
        <div className="pl-2 flex items-center justify-between">
          <Label className="text-xs">Guide</Label>
          <Button
            variant={(img.fadeOvalGuide ?? true) ? "secondary" : "outline"}
            size="sm"
            className="h-6 px-2 text-[10px]"
            onClick={() => onUpdate(screenId, img.id, { fadeOvalGuide: !(img.fadeOvalGuide ?? true) })}
          >Show</Button>
        </div>
        <div className="pl-2 flex items-center justify-between gap-2">
          <Label className="text-xs shrink-0">Oval W×H</Label>
          <div className="flex items-center gap-1">
            <input
              type="number"
              value={Math.round(img.fadeOvalSize ?? 0)}
              onChange={(e) => { const v = parseInt(e.target.value); if (!isNaN(v)) onUpdate(screenId, img.id, { fadeOvalSize: v }); }}
              className="w-12 h-6 rounded-md border border-input bg-transparent px-2 text-[10px] font-mono text-right focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
            <span className="text-[10px] text-muted-foreground font-mono">×</span>
            <input
              type="number"
              value={Math.round(img.fadeOvalSizeY ?? img.fadeOvalSize ?? 0)}
              onChange={(e) => { const v = parseInt(e.target.value); if (!isNaN(v)) onUpdate(screenId, img.id, { fadeOvalSizeY: v }); }}
              className="w-12 h-6 rounded-md border border-input bg-transparent px-2 text-[10px] font-mono text-right focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
            <span className="text-[10px] text-muted-foreground font-mono">%</span>
          </div>
        </div>
        <div className="pl-2 flex items-center justify-between gap-2">
          <Label className="text-xs shrink-0">Position X,Y</Label>
          <div className="flex items-center gap-1">
            <input
              type="number"
              value={Math.round(img.fadeOvalOffsetX ?? 0)}
              onChange={(e) => { const v = parseInt(e.target.value); if (!isNaN(v)) onUpdate(screenId, img.id, { fadeOvalOffsetX: v }); }}
              className="w-12 h-6 rounded-md border border-input bg-transparent px-2 text-[10px] font-mono text-right focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
            <span className="text-[10px] text-muted-foreground font-mono">,</span>
            <input
              type="number"
              value={Math.round(img.fadeOvalOffsetY ?? 0)}
              onChange={(e) => { const v = parseInt(e.target.value); if (!isNaN(v)) onUpdate(screenId, img.id, { fadeOvalOffsetY: v }); }}
              className="w-12 h-6 rounded-md border border-input bg-transparent px-2 text-[10px] font-mono text-right focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
            <span className="text-[10px] text-muted-foreground font-mono">%</span>
          </div>
        </div>
        <div className="pl-2"><NumField label="Fade Size" value={img.fadeSize ?? 0} onChange={(v) => onUpdate(screenId, img.id, { fadeSize: v })} suffix="%" /></div>
      </>
    )}
  </>
);

const PngSequenceFields: React.FC<{ ps: PngSequenceElement; screenId: string; onUpdate: (sid: string, pid: string, patch: Partial<PngSequenceElement>) => void }> = ({ ps, screenId, onUpdate }) => (
  <>
    <Field label="Folder">
      <div className="flex gap-1">
        <Input value={ps.folder} onChange={(e) => onUpdate(screenId, ps.id, { folder: e.target.value })} placeholder="/png-seqs/folder" className="flex-1" />
        <AssetPickerButton categories={["pngSequence"]} onSelect={(asset) => { if (asset.category === "pngSequence") onUpdate(screenId, ps.id, { folder: asset.folder, filePrefix: asset.filePrefix, startFrame: asset.startFrame, frameCount: asset.frameCount, pixelated: asset.pixelated ?? false }); }} />
        <SequencePickerButton onUploaded={(info) => onUpdate(screenId, ps.id, info)} />
      </div>
    </Field>
    <Field label="File Prefix">
      <Input value={ps.filePrefix} onChange={(e) => onUpdate(screenId, ps.id, { filePrefix: e.target.value })} placeholder="Frame " />
    </Field>
    <NumField label="Start" value={ps.startFrame} onChange={(v) => onUpdate(screenId, ps.id, { startFrame: v })} />
    <NumField label="Frames" value={ps.frameCount} onChange={(v) => onUpdate(screenId, ps.id, { frameCount: v })} />
    <NumField label="FPS" value={ps.fps} onChange={(v) => onUpdate(screenId, ps.id, { fps: v })} />
    <NumField label="Speed" value={ps.speed ?? 1} onChange={(v) => onUpdate(screenId, ps.id, { speed: v })} step={0.05} suffix="x" />
    <NumField label="Start Delay" value={ps.startDelay ?? 0} onChange={(v) => onUpdate(screenId, ps.id, { startDelay: v })} suffix="f" />
    <NumField label="In Offset" value={ps.inOffset ?? 0} onChange={(v) => onUpdate(screenId, ps.id, { inOffset: v })} suffix="f" />
    <NumField label="Out Offset" value={ps.outOffset ?? 0} onChange={(v) => onUpdate(screenId, ps.id, { outOffset: v })} suffix="f" />
    <NumField label="X" value={ps.xPercent} onChange={(v) => onUpdate(screenId, ps.id, { xPercent: v })} suffix="%" step={0.1} />
    <NumField label="Y" value={ps.yPercent} onChange={(v) => onUpdate(screenId, ps.id, { yPercent: v })} suffix="%" step={0.1} />
    <NumField label="Scale" value={ps.scalePercent} onChange={(v) => onUpdate(screenId, ps.id, { scalePercent: v })} suffix="%" />
  </>
);

const SvgFields: React.FC<{ svg: SvgElement; screenId: string; globalRevealDuration: number; onUpdate: (sid: string, sid2: string, patch: Partial<SvgElement>) => void }> = ({ svg, screenId, globalRevealDuration, onUpdate }) => (
  <>
    <Field label="Source">
      <div className="flex gap-1">
        <Input value={svg.src} onChange={(e) => onUpdate(screenId, svg.id, { src: e.target.value })} placeholder="/svg/filename.svg" className="flex-1" />
        <AssetPickerButton categories={["svg"]} onSelect={(asset) => { if (asset.category === "svg") onUpdate(screenId, svg.id, { src: asset.src }); }} />
        <FilePickerButton accept="image/svg+xml,.svg" folder="svg" onUploaded={(path) => onUpdate(screenId, svg.id, { src: path })} />
      </div>
    </Field>
    <NumField label="X" value={svg.xPercent} onChange={(v) => onUpdate(screenId, svg.id, { xPercent: v })} suffix="%" step={0.1} />
    <NumField label="Y" value={svg.yPercent} onChange={(v) => onUpdate(screenId, svg.id, { yPercent: v })} suffix="%" step={0.1} />
    <NumField label="Scale" value={svg.scalePercent} onChange={(v) => onUpdate(screenId, svg.id, { scalePercent: v })} suffix="%" />
    <div className="flex items-center justify-between">
      <Label className="text-xs">Reveal</Label>
      <div className="flex gap-1">
        <Button variant={!svg.revealInDisabled || !svg.revealOutDisabled ? "secondary" : "outline"} size="sm" className="h-6 px-2 text-[10px]" onClick={() => {
          const allOff = svg.revealInDisabled && svg.revealOutDisabled;
          onUpdate(screenId, svg.id, { revealInDisabled: !allOff, revealOutDisabled: !allOff });
        }}>Pixel</Button>
        <Button variant={svg.svgRevealDuration ? "secondary" : "outline"} size="sm" className="h-6 px-2 text-[10px]" onClick={() => {
          onUpdate(screenId, svg.id, { svgRevealDuration: svg.svgRevealDuration ? undefined : 15 });
        }}>Shapes</Button>
      </div>
    </div>
    {(!svg.revealInDisabled || !svg.revealOutDisabled) && (
      <>
        <div className="flex items-center justify-between pl-2">
          <Label className="text-[10px] text-muted-foreground">Pixel</Label>
          <div className="flex gap-1">
            <Button variant={!svg.revealInDisabled ? "secondary" : "outline"} size="sm" className="h-6 px-2 text-[10px]" onClick={() => onUpdate(screenId, svg.id, { revealInDisabled: !svg.revealInDisabled })}>In</Button>
            <Button variant={!svg.revealOutDisabled ? "secondary" : "outline"} size="sm" className="h-6 px-2 text-[10px]" onClick={() => onUpdate(screenId, svg.id, { revealOutDisabled: !svg.revealOutDisabled })}>Out</Button>
          </div>
        </div>
        {!svg.revealInDisabled && (
          <div className="pl-2"><NumField label="In Offset" value={svg.revealInDelay ?? 0} onChange={(v) => onUpdate(screenId, svg.id, { revealInDelay: v })} suffix="f" /></div>
        )}
        {!svg.revealOutDisabled && (
          <div className="pl-2"><NumField label="Out Offset" value={svg.revealOutDelay ?? 0} onChange={(v) => onUpdate(screenId, svg.id, { revealOutDelay: v })} suffix="f" /></div>
        )}
        <div className="pl-2 flex items-center justify-between gap-2">
          <NumField label="Duration" value={svg.revealDuration ?? globalRevealDuration} onChange={(v) => onUpdate(screenId, svg.id, { revealDuration: v })} suffix="f" />
          {svg.revealDuration != null && (
            <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[10px] text-muted-foreground" onClick={() => onUpdate(screenId, svg.id, { revealDuration: undefined })}>Reset</Button>
          )}
        </div>
      </>
    )}
    {svg.svgRevealDuration && (
      <>
        <div className="flex items-center justify-between pl-2">
          <Label className="text-[10px] text-muted-foreground">Shapes</Label>
          <div className="flex items-center gap-1">
            <Button variant={!svg.svgRevealInDisabled ? "secondary" : "outline"} size="sm" className="h-6 px-2 text-[10px]" onClick={() => onUpdate(screenId, svg.id, { svgRevealInDisabled: !svg.svgRevealInDisabled })}>In</Button>
            <Button variant={!svg.svgRevealOutDisabled ? "secondary" : "outline"} size="sm" className="h-6 px-2 text-[10px]" onClick={() => onUpdate(screenId, svg.id, { svgRevealOutDisabled: !svg.svgRevealOutDisabled })}>Out</Button>
            <input
              type="number"
              value={svg.svgRevealDuration}
              onChange={(e) => { const v = parseInt(e.target.value) || 0; onUpdate(screenId, svg.id, { svgRevealDuration: v || undefined }); }}
              min={1}
              className="w-16 h-6 rounded-md border border-input bg-transparent px-2 text-[10px] font-mono text-right focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
          </div>
        </div>
        {!svg.svgRevealInDisabled && (
          <div className="pl-2"><NumField label="In Offset" value={svg.svgRevealDelay ?? 0} onChange={(v) => onUpdate(screenId, svg.id, { svgRevealDelay: v })} suffix="f" /></div>
        )}
        {!svg.svgRevealOutDisabled && (
          <div className="pl-2"><NumField label="Out Offset" value={svg.svgRevealOutDelay ?? 0} onChange={(v) => onUpdate(screenId, svg.id, { svgRevealOutDelay: v })} suffix="f" /></div>
        )}
      </>
    )}
  </>
);

const MaskSection: React.FC<{
  mask?: number[][];
  maskMode: "off" | "paint" | "erase";
  onMaskModeChange: (mode: "off" | "paint" | "erase") => void;
  onMaskClear: () => void;
  brushSize: number;
  onBrushSizeChange: (size: number) => void;
  maskExpansion: number;
  onMaskExpansionChange: (expansion: number) => void;
  /** Per-screen frame offset to shift the transition leaving this screen. Undefined = no override. */
  transitionOffset?: number;
  /** Per-screen frame duration override for the transition leaving this screen. Undefined = use global. */
  transitionDuration?: number;
  /** Project-wide default duration, shown when no per-screen override is set. */
  globalTransitionDuration: number;
  onTransitionOffsetChange: (v: number | undefined) => void;
  onTransitionDurationChange: (v: number | undefined) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}> = ({ mask, maskMode, onMaskModeChange, onMaskClear, brushSize, onBrushSizeChange, maskExpansion, onMaskExpansionChange, transitionOffset, transitionDuration, globalTransitionDuration, onTransitionOffsetChange, onTransitionDurationChange, open, onOpenChange }) => {
  const hasMask = !!mask;

  return (
    <div className="flex flex-col gap-2 pt-2">
      <button
        className="flex items-center gap-1 text-[10px] font-mono uppercase tracking-widest text-muted-foreground hover:text-foreground transition-colors cursor-pointer w-full text-left"
        onClick={() => onOpenChange(!open)}
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        Exclusion Mask
        {hasMask && <span className="ml-auto text-[10px] text-yellow-500">painted</span>}
      </button>
      {open && (
        <div className="flex flex-col gap-2 pl-4">
          <div className="flex gap-1">
            <Button
              variant={maskMode === "paint" ? "default" : "outline"}
              size="sm"
              className="h-7 flex-1 text-[10px] gap-1"
              onClick={() => onMaskModeChange(maskMode === "paint" ? "off" : "paint")}
            >
              <Paintbrush className="h-3 w-3" />
              Paint
            </Button>
            <Button
              variant={maskMode === "erase" ? "default" : "outline"}
              size="sm"
              className="h-7 flex-1 text-[10px] gap-1"
              onClick={() => onMaskModeChange(maskMode === "erase" ? "off" : "erase")}
            >
              <Eraser className="h-3 w-3" />
              Erase
            </Button>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>Brush Size: {brushSize}×{brushSize}</Label>
            <Slider
              value={[brushSize]}
              onValueChange={([v]) => onBrushSizeChange(v)}
              min={1}
              max={7}
              step={2}
            />
          </div>
          <NumField label="Mask Expansion" value={maskExpansion} onChange={onMaskExpansionChange} />
          <div className="flex items-center justify-between gap-2">
            <NumField label="Transition Offset" value={transitionOffset ?? 0} onChange={(v) => onTransitionOffsetChange(v === 0 ? undefined : v)} suffix="f" />
            {transitionOffset != null && (
              <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[10px] text-muted-foreground" onClick={() => onTransitionOffsetChange(undefined)}>Reset</Button>
            )}
          </div>
          <div className="flex items-center justify-between gap-2">
            <NumField label="Transition Duration" value={transitionDuration ?? globalTransitionDuration} onChange={(v) => onTransitionDurationChange(v)} suffix="f" />
            {transitionDuration != null && (
              <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[10px] text-muted-foreground" onClick={() => onTransitionDurationChange(undefined)}>Reset</Button>
            )}
          </div>
          {hasMask && (
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-[10px] gap-1 text-destructive hover:text-destructive"
              onClick={() => { onMaskClear(); onMaskModeChange("off"); }}
            >
              <XCircle className="h-3 w-3" />
              Clear Mask
            </Button>
          )}
          {!hasMask && maskMode === "off" && (
            <p className="text-[10px] text-muted-foreground font-mono">
              No mask painted. Click Paint to start.
            </p>
          )}
          {maskMode !== "off" && (
            <p className="text-[10px] text-muted-foreground font-mono">
              {maskMode === "paint" ? "Click on the editor to paint exclusion zones." : "Click on the editor to erase zones."}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

const ScriptFields: React.FC<{ script: ScriptElement; screenId: string; onUpdate: (sid: string, scriptId: string, patch: Partial<ScriptElement>) => void }> = ({ script, screenId, onUpdate }) => {
  const [jsonText, setJsonText] = useState(() => JSON.stringify(script.commands, null, 2));
  const [jsonError, setJsonError] = useState<string | null>(null);

  const handleJsonChange = (text: string) => {
    setJsonText(text);
    try {
      const parsed = JSON.parse(text) as ScriptCommand[];
      if (!Array.isArray(parsed)) throw new Error("Must be an array");
      setJsonError(null);
      onUpdate(screenId, script.id, { commands: parsed });
    } catch (e: unknown) {
      setJsonError(e instanceof Error ? e.message : "Invalid JSON");
    }
  };

  return (
    <>
      <Field label="Name">
        <Input value={script.name} onChange={(e) => onUpdate(screenId, script.id, { name: e.target.value })} />
      </Field>
      {SCRIPT_PRESETS.length > 0 && (
        <Field label="Preset">
          <Select value="" onValueChange={(presetId) => {
            const preset = SCRIPT_PRESETS.find((p) => p.id === presetId);
            if (preset) {
              onUpdate(screenId, script.id, { commands: preset.commands, name: preset.name });
              setJsonText(JSON.stringify(preset.commands, null, 2));
              setJsonError(null);
            }
          }}>
            <SelectTrigger><SelectValue placeholder="Load preset..." /></SelectTrigger>
            <SelectContent>{SCRIPT_PRESETS.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
      )}
      <CollapsibleGroup label="Commands" defaultOpen>
        <textarea
          value={jsonText}
          onChange={(e) => handleJsonChange(e.target.value)}
          rows={8}
          spellCheck={false}
          className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-[10px] shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-y font-mono leading-relaxed"
        />
        {jsonError && <span className="text-[10px] text-red-400 font-mono">{jsonError}</span>}
        <span className="text-[10px] text-muted-foreground font-mono">{script.commands.length} command{script.commands.length !== 1 ? "s" : ""}</span>
      </CollapsibleGroup>
      <CollapsibleGroup label="Position">
        <NumField label="X" value={script.xPercent} onChange={(v) => onUpdate(screenId, script.id, { xPercent: v })} suffix="%" step={0.1} />
        <NumField label="Y" value={script.yPercent} onChange={(v) => onUpdate(screenId, script.id, { yPercent: v })} suffix="%" step={0.1} />
        <NumField label="Scale" value={script.scalePercent} onChange={(v) => onUpdate(screenId, script.id, { scalePercent: v })} suffix="%" />
      </CollapsibleGroup>
    </>
  );
};

const ModuleFields: React.FC<{
  mod: ModuleElement;
  screenId: string;
  onUpdate: (id: string, patch: Partial<Screen>) => void;
  screen: Screen;
}> = ({ mod, screenId, onUpdate, screen }) => {
  const def = getModuleById(mod.moduleId);
  if (!def) return <span className="text-[10px] text-red-400 font-mono">Unknown module: {mod.moduleId}</span>;

  const updateProp = (key: string, value: unknown) => {
    const updated = (screen.modules ?? []).map((m) =>
      m.id === mod.id ? { ...m, props: { ...m.props, [key]: value } } : m
    );
    onUpdate(screenId, { modules: updated });
  };

  const updatePosition = (patch: Partial<ModuleElement>) => {
    const updated = (screen.modules ?? []).map((m) =>
      m.id === mod.id ? { ...m, ...patch } : m
    );
    onUpdate(screenId, { modules: updated });
  };

  return (
    <>
      {def.description && (
        <span className="text-[10px] text-muted-foreground font-mono">{def.description}</span>
      )}
      {def.propDefs.length > 0 && (
        <CollapsibleGroup label="Props" defaultOpen>
          {def.propDefs.map((propDef) => {
            const value = mod.props[propDef.key] ?? propDef.default;
            switch (propDef.type) {
              case "number":
                return (
                  <NumField key={propDef.key} label={propDef.label} value={value as number} onChange={(v) => updateProp(propDef.key, v)} step={propDef.step} />
                );
              case "string":
                return (
                  <Field key={propDef.key} label={propDef.label}>
                    <Input
                      value={value as string}
                      placeholder={propDef.placeholder}
                      onChange={(e) => updateProp(propDef.key, e.target.value)}
                    />
                  </Field>
                );
              case "boolean":
                return (
                  <div key={propDef.key} className="flex items-center justify-between">
                    <Label className="text-xs">{propDef.label}</Label>
                    <Button
                      variant={(value as boolean) ? "secondary" : "outline"}
                      size="sm"
                      className="h-6 px-2 text-[10px]"
                      onClick={() => updateProp(propDef.key, !(value as boolean))}
                    >
                      {(value as boolean) ? "On" : "Off"}
                    </Button>
                  </div>
                );
              case "select":
                return (
                  <Field key={propDef.key} label={propDef.label}>
                    <Select value={value as string} onValueChange={(v) => updateProp(propDef.key, v)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {propDef.options.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                );
              case "color":
                return (
                  <div key={propDef.key} className="flex items-center gap-2">
                    <input
                      type="color"
                      value={value as string}
                      onChange={(e) => updateProp(propDef.key, e.target.value)}
                      className="h-8 w-8 rounded border border-border bg-transparent cursor-pointer"
                    />
                    <span className="text-xs font-mono">{propDef.label}: {value as string}</span>
                  </div>
                );
              default:
                return null;
            }
          })}
        </CollapsibleGroup>
      )}
      <CollapsibleGroup label="Position">
        <NumField label="X" value={mod.xPercent} onChange={(v) => updatePosition({ xPercent: v })} suffix="%" step={0.1} />
        <NumField label="Y" value={mod.yPercent} onChange={(v) => updatePosition({ yPercent: v })} suffix="%" step={0.1} />
        <NumField label="Scale" value={mod.scalePercent} onChange={(v) => updatePosition({ scalePercent: v })} suffix="%" />
      </CollapsibleGroup>
    </>
  );
};

/**
 * Picks a local FOLDER of PNGs (via webkitdirectory), uploads all of them
 * under public/png-seqs/<source-folder-name>/, and auto-fills the four
 * sequence fields by parsing the filenames. One click → done.
 */
const SequencePickerButton: React.FC<{
  onUploaded: (info: { folder: string; filePrefix: string; startFrame: number; frameCount: number }) => void;
}> = ({ onUploaded }) => {
  const inputRef = React.useRef<HTMLInputElement>(null);

  const handleFiles = async (fileList: FileList) => {
    const pngs = Array.from(fileList).filter((f) => f.name.toLowerCase().endsWith(".png"));
    if (pngs.length === 0) return;
    // Sort numerically so "Foo 9.png" < "Foo 10.png" instead of lexicographically.
    pngs.sort((a, b) => {
      const an = parseInt(a.name.match(/(\d+)\.png$/i)?.[1] ?? "0", 10);
      const bn = parseInt(b.name.match(/(\d+)\.png$/i)?.[1] ?? "0", 10);
      return an - bn || a.name.localeCompare(b.name);
    });

    // webkitRelativePath looks like "shipLND_1/Ship 26 DM 400.png" — first segment is the source folder.
    const relPath = (pngs[0] as File & { webkitRelativePath?: string }).webkitRelativePath ?? "";
    const subfolder = relPath.includes("/") ? relPath.split("/")[0] : pngs[0].name.replace(/\.png$/i, "");

    // Parse "<prefix><number>.png" off the first file.
    const match = pngs[0].name.match(/^(.+?)(\d+)\.png$/i);
    const filePrefix = match?.[1] ?? "";
    const startFrame = match ? parseInt(match[2], 10) : 0;

    const formData = new FormData();
    formData.append("subfolder", subfolder);
    for (const f of pngs) formData.append("files", f);

    try {
      const res = await fetch("/api/upload-sequence", { method: "POST", body: formData });
      const data = await res.json();
      if (data.ok) {
        onUploaded({
          folder: data.folder,
          filePrefix,
          startFrame,
          frameCount: pngs.length,
        });
      }
    } catch {
      // upload failed silently
    }
  };

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/png"
        multiple
        // webkitdirectory is a non-standard attribute supported by Chromium/WebKit.
        // React/TS doesn't have it typed, so cast through any.
        {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
        className="hidden"
        onChange={(e) => {
          if (e.target.files) handleFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <Button
        variant="outline"
        size="sm"
        className="h-9 w-9 p-0 shrink-0"
        onClick={() => inputRef.current?.click()}
        title="Upload a folder of PNGs (auto-fills the sequence fields)"
      >
        <FolderOpen className="h-3.5 w-3.5" />
      </Button>
    </>
  );
};

const FilePickerButton: React.FC<{
  accept: string;
  folder: string;
  onUploaded: (path: string) => void;
}> = ({ accept, folder, onUploaded }) => {
  const inputRef = React.useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("folder", folder);
    try {
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json();
      if (data.path) onUploaded(data.path);
    } catch {
      // upload failed silently
    }
  };

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file);
          e.target.value = "";
        }}
      />
      <Button
        variant="outline"
        size="sm"
        className="h-9 w-9 p-0 shrink-0"
        onClick={() => inputRef.current?.click()}
      >
        <FolderOpen className="h-3.5 w-3.5" />
      </Button>
    </>
  );
};
