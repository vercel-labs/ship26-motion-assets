"use client";

import React, { useState, useRef, useEffect } from "react";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Popover, PopoverTrigger, PopoverContent, PopoverPortal } from "@radix-ui/react-popover";
import { ChevronDown, ChevronRight, Folder, FolderOpen, Copy, X } from "lucide-react";
import { syncNow, onSync, exportPresetToFile, exportAllPresetsToFile, type Preset, type PresetFolder, type SyncResult } from "@/lib/presets";
import { BUILT_IN_PRESETS } from "@/lib/built-in-presets";
import { useAppMode } from "@/lib/app-mode";
import { SectionHeader } from "@/components/ui/section-header";
import { toast } from "sonner";

const BUILT_IN_IDS = new Set(BUILT_IN_PRESETS.map((p) => p.id));

/** Folder name whose presets become the New Preset template menu. */
export const TEMPLATES_FOLDER_NAME = "Templates";

interface PresetsPanelProps {
  presets: Preset[];
  activePresetId: string | null;
  /** folderId: when saving a copy from a card's "Save As", pass the source preset's folder so the copy lands beside it. Pass null/undefined to save with no folder. */
  onSavePreset: (name: string, folderId?: string | null) => void;
  onLoadPreset: (preset: Preset) => void;
  onDeletePreset: (id: string) => void;
  onUpdatePreset: (id: string) => void;
  onRenamePreset: (id: string, newName: string) => void;
  folders: PresetFolder[];
  onCreateFolder: (name: string) => void;
  onRenameFolder: (id: string, newName: string) => void;
  onDeleteFolder: (id: string) => void;
  onMovePresetToFolder: (presetId: string, folderId: string | null) => void;
  onSyncToCode: () => void;
  onImportPreset: (file: File) => Promise<void>;
  /** Source preset id when creating from a template, or null for Blank. */
  onNewPreset: (name: string, sourcePresetId: string | null) => Promise<void>;
  onDuplicatePreset: (preset: Preset) => Promise<void>;
  hasUnsavedChanges: () => boolean;
  /** Presets in the Templates folder, surfaced in the New Preset picker. */
  templatePresets: Preset[];
}

export const PresetsPanel: React.FC<PresetsPanelProps> = ({
  presets,
  activePresetId,
  onSavePreset,
  onLoadPreset,
  onDeletePreset,
  onUpdatePreset,
  onRenamePreset,
  folders,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onMovePresetToFolder,
  onSyncToCode,
  onImportPreset,
  onNewPreset,
  onDuplicatePreset,
  hasUnsavedChanges,
  templatePresets,
}) => {
  const importInputRef = useRef<HTMLInputElement>(null);
  const appMode = useAppMode();
  const isDevMode = appMode === "dev";
  const [newPresetOpen, setNewPresetOpen] = useState(false);
  const [newPresetName, setNewPresetName] = useState("");
  // "" = Blank (no source); otherwise the source preset id.
  const [newPresetSourceId, setNewPresetSourceId] = useState<string>("");
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const [editingPresetId, setEditingPresetId] = useState<string | null>(null);
  const [editingPresetName, setEditingPresetName] = useState("");
  // Inverted model: track which folders are EXPANDED. Empty by default
  // means every folder starts collapsed; user clicks to expand.
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState("");
  const [newFolderName, setNewFolderName] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const syncToastIdRef = useRef<string | number | null>(null);
  // Folder-header click handling: single-click toggles collapse, double-click renames.
  // The timer prevents the single-click toggle from firing on the first click of a dblclick.
  const folderClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toggleFolder = (folderId: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId); else next.add(folderId);
      return next;
    });
  };

  const handleFolderHeaderClick = (folderId: string) => {
    if (folderClickTimerRef.current) {
      clearTimeout(folderClickTimerRef.current);
      folderClickTimerRef.current = null;
      return;
    }
    folderClickTimerRef.current = setTimeout(() => {
      toggleFolder(folderId);
      folderClickTimerRef.current = null;
    }, 220);
  };

  const handleFolderHeaderDblClick = (folder: PresetFolder) => {
    if (folderClickTimerRef.current) {
      clearTimeout(folderClickTimerRef.current);
      folderClickTimerRef.current = null;
    }
    setEditingFolderId(folder.id);
    setEditingFolderName(folder.name);
  };

  useEffect(() => {
    const unsubscribe = onSync((r: SyncResult) => {
      if (r.pending) {
        setSyncing(true);
        if (syncToastIdRef.current) toast.dismiss(syncToastIdRef.current);
        syncToastIdRef.current = toast.loading(r.message);
        return;
      }
      setSyncing(false);
      if (syncToastIdRef.current) toast.dismiss(syncToastIdRef.current);
      syncToastIdRef.current = null;
      if (r.ok) toast.success(r.message);
      else toast.error(r.message, { description: r.error });
    });
    return unsubscribe;
  }, []);

  const renderPresetCard = (p: Preset) => {
    const isBuiltIn = BUILT_IN_IDS.has(p.id);
    const hasUserOverride = p.createdAt > 0;
    const isActive = p.id === activePresetId;
    const isConfirmingDelete = confirmingDeleteId === p.id;
    return (
      <div key={p.id} className="flex flex-col">
        <div className={`flex flex-col gap-2 rounded border p-2 ${isActive ? "border-green-600/50 bg-green-950/20" : "border-border"}`}>
          <div className="flex items-center gap-1.5">
            {isActive && <div className="h-1.5 w-1.5 rounded-full bg-green-500 shrink-0" />}
            {editingPresetId === p.id ? (
              <input
                ref={(el) => el?.focus()}
                className="text-xs font-mono text-foreground bg-transparent border-b border-muted-foreground/50 outline-none flex-1 min-w-0"
                value={editingPresetName}
                onChange={(e) => setEditingPresetName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && editingPresetName.trim()) { onRenamePreset(p.id, editingPresetName.trim()); setEditingPresetId(null); }
                  if (e.key === "Escape") setEditingPresetId(null);
                }}
                onBlur={() => { if (editingPresetName.trim()) onRenamePreset(p.id, editingPresetName.trim()); setEditingPresetId(null); }}
              />
            ) : (
              <span className="text-xs font-mono text-foreground cursor-pointer hover:text-muted-foreground" onDoubleClick={() => { setEditingPresetId(p.id); setEditingPresetName(p.name); }} title="Double-click to rename">
                {p.name}
              </span>
            )}
            {isBuiltIn && <span className="text-[10px] font-mono text-muted-foreground bg-accent rounded px-1 py-0.5 shrink-0">built-in</span>}
            {(!isBuiltIn || hasUserOverride) && (
              <button
                className="ml-auto shrink-0 flex items-center justify-center h-3.5 w-3.5 rounded-[3px] border border-red-600/30 text-red-400 hover:text-red-300 hover:bg-red-950/40 hover:border-red-500/60"
                title="Delete preset"
                onClick={() => setConfirmingDeleteId(isConfirmingDelete ? null : p.id)}
              >
                <X className="h-2.5 w-2.5" strokeWidth={2.5} />
              </button>
            )}
          </div>
          <span className="text-[10px] text-muted-foreground font-mono">
            {p.screens.length} screens
            {p.createdAt > 0 && <> &middot; {new Date(p.createdAt).toLocaleDateString()}</>}
          </span>
          <div className="flex flex-wrap gap-1 items-center">
            {!isActive && <Button variant="outline" size="sm" className="h-6 px-2 text-[10px] leading-none" onClick={() => onLoadPreset(p)}>Load</Button>}
            {isActive && (
              <>
                <Button variant="outline" size="sm" className="h-6 px-2 text-[10px] leading-none" onClick={() => onUpdatePreset(p.id)}>Save</Button>
                <Button variant="outline" size="sm" className="h-6 px-2 text-[10px] leading-none" onClick={() => exportPresetToFile(p)} title="Download as .preset.json">Export</Button>
              </>
            )}
            <div className="ml-auto flex items-center gap-1.5 shrink-0">
              <button
                className="rounded p-0.5 text-muted-foreground/60 hover:text-foreground hover:bg-accent"
                title="Duplicate preset"
                onClick={(e) => { e.stopPropagation(); onDuplicatePreset(p); }}
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              {folders.length > 0 && (() => {
                const currentFolder = folders.find((f) => f.id === p.folderId);
                const FolderGlyph = currentFolder ? Folder : FolderOpen;
                return (
                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        className={`shrink-0 rounded p-0.5 hover:bg-accent ${currentFolder ? "text-foreground" : "text-muted-foreground/60 hover:text-foreground"}`}
                        title={currentFolder ? `In: ${currentFolder.name}` : "No folder"}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <FolderGlyph className="h-3.5 w-3.5" />
                      </button>
                    </PopoverTrigger>
                    <PopoverPortal>
                      <PopoverContent
                        side="bottom"
                        align="end"
                        sideOffset={4}
                        className="z-50 rounded-md border border-border bg-background p-1 shadow-lg min-w-[160px] flex flex-col"
                      >
                        <button
                          className={`w-full text-left text-[10px] font-mono px-2 py-1 rounded hover:bg-accent ${!p.folderId ? "text-foreground" : "text-muted-foreground"}`}
                          onClick={() => onMovePresetToFolder(p.id, null)}
                        >
                          {!p.folderId ? "✓ " : "   "}No folder
                        </button>
                        {folders.map((f) => (
                          <button
                            key={f.id}
                            className={`w-full text-left text-[10px] font-mono px-2 py-1 rounded hover:bg-accent ${p.folderId === f.id ? "text-foreground" : "text-muted-foreground"}`}
                            onClick={() => onMovePresetToFolder(p.id, f.id)}
                          >
                            {p.folderId === f.id ? "✓ " : "   "}{f.name}
                          </button>
                        ))}
                      </PopoverContent>
                    </PopoverPortal>
                  </Popover>
                );
              })()}
            </div>
          </div>
        </div>

        {isConfirmingDelete && (
          <div className="flex items-center justify-between gap-2 rounded-b border border-t-0 border-red-600/30 bg-red-950/20 px-2 py-1.5 -mt-[1px]">
            <span className="text-[10px] text-red-300 font-mono">This can&apos;t be undone</span>
            <div className="flex gap-1 shrink-0">
              <Button variant="ghost" size="sm" className="h-6 px-2 text-[10px]" onClick={() => setConfirmingDeleteId(null)}>Cancel</Button>
              <Button variant="ghost" size="sm" className="h-6 px-2 text-[10px] text-red-400 hover:text-red-300 hover:bg-red-950/50" onClick={() => { onDeletePreset(p.id); setConfirmingDeleteId(null); }}>Delete</Button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-background">
      <div className="p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <SectionHeader>Presets</SectionHeader>
        </div>

        <div className="flex flex-col gap-2">
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                await onImportPreset(file);
                toast.success(`Imported "${file.name}"`);
              } catch (err) {
                toast.error("Import failed", { description: err instanceof Error ? err.message : String(err) });
              } finally {
                if (importInputRef.current) importInputRef.current.value = "";
              }
            }}
          />
          <div className="flex flex-wrap gap-1">
            <Button
              variant="secondary"
              size="sm"
              className="h-7 px-2 text-[10px]"
              onClick={() => {
                if (newPresetOpen) {
                  setNewPresetOpen(false);
                  return;
                }
                if (hasUnsavedChanges()) {
                  const ok = window.confirm("You have unsaved changes. Discard them and start a new preset?");
                  if (!ok) return;
                }
                setNewPresetName("");
                setNewPresetSourceId("");
                setNewPresetOpen(true);
              }}
              title="Create a new preset from a template"
            >
              + New preset
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2 text-[10px]"
              onClick={() => importInputRef.current?.click()}
              title="Load a .preset.json file (single preset or full bundle)"
            >
              Import
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2 text-[10px]"
              onClick={async () => {
                try {
                  const { count } = await exportAllPresetsToFile();
                  toast.success(`Exported ${count} preset${count === 1 ? "" : "s"}`);
                } catch (err) {
                  toast.error("Export failed", { description: err instanceof Error ? err.message : String(err) });
                }
              }}
              title="Download all presets and folders as one file"
            >
              Export all
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2 text-[10px]"
              onClick={() => setNewFolderName(newFolderName === null ? "" : null)}
              title="Create a new folder"
            >
              + Folder
            </Button>
          </div>
          {newFolderName !== null && (
            <div className="flex gap-1.5">
              <Input
                autoFocus
                placeholder="Folder name..."
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                className="h-7 text-[10px] flex-1"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && newFolderName.trim()) {
                    onCreateFolder(newFolderName.trim());
                    setNewFolderName(null);
                  }
                  if (e.key === "Escape") setNewFolderName(null);
                }}
              />
              <Button variant="secondary" size="sm" className="h-7 px-2 text-[10px]" disabled={!newFolderName.trim()} onClick={() => { onCreateFolder(newFolderName.trim()); setNewFolderName(null); }}>Create</Button>
              <Button variant="ghost" size="sm" className="h-7 px-1.5 text-[10px]" onClick={() => setNewFolderName(null)}>{"×"}</Button>
            </div>
          )}
          {newPresetOpen && (
            <div className="flex flex-col gap-2 rounded border border-border p-2">
              <div className="flex flex-col gap-1">
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Template</Label>
                <Select
                  value={newPresetSourceId === "" ? "__blank__" : newPresetSourceId}
                  onValueChange={(v) => setNewPresetSourceId(v === "__blank__" ? "" : v)}
                >
                  <SelectTrigger className="h-7 px-2 text-xs font-mono">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__blank__" className="text-xs">Blank</SelectItem>
                    {templatePresets.map((p) => (
                      <SelectItem key={p.id} value={p.id} className="text-xs">
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1">
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Name</Label>
                <Input
                  autoFocus
                  placeholder="Preset name..."
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                  className="h-7 text-xs"
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && newPresetName.trim() && !presets.some((p) => p.name === newPresetName.trim())) {
                      onNewPreset(newPresetName.trim(), newPresetSourceId === "" ? null : newPresetSourceId);
                      setNewPresetOpen(false);
                    }
                    if (e.key === "Escape") setNewPresetOpen(false);
                  }}
                />
              </div>
              {newPresetName.trim() && presets.some((p) => p.name === newPresetName.trim()) && (
                <span className="text-[10px] text-red-400 font-mono">Name already exists</span>
              )}
              <div className="flex justify-end gap-1">
                <Button variant="ghost" size="sm" className="h-7 px-2 text-[10px]" onClick={() => setNewPresetOpen(false)}>Cancel</Button>
                <Button
                  variant="secondary"
                  size="sm"
                  className="h-7 px-2 text-[10px]"
                  disabled={!newPresetName.trim() || presets.some((p) => p.name === newPresetName.trim())}
                  onClick={() => {
                    onNewPreset(newPresetName.trim(), newPresetSourceId === "" ? null : newPresetSourceId);
                    setNewPresetOpen(false);
                  }}
                >
                  Create
                </Button>
              </div>
            </div>
          )}
        </div>

        {isDevMode && (
          <div className="flex flex-col gap-2 pt-3 mt-1 border-t border-border">
            <div className="flex gap-1 flex-wrap">
              <Button variant="outline" size="sm" onClick={() => syncNow()} disabled={syncing}>
                {syncing ? "Syncing…" : "Sync to GitHub"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={onSyncToCode}
                disabled={!activePresetId || !BUILT_IN_IDS.has(activePresetId)}
                title={
                  !activePresetId
                    ? "Activate a preset first"
                    : !BUILT_IN_IDS.has(activePresetId)
                    ? "Only built-in presets can be synced to code"
                    : "Write current editor state to this built-in's source JSON"
                }
              >
                Sync to Code
              </Button>
            </div>
          </div>
        )}

        {/* Folders with presets */}
        <div className="flex flex-col gap-0.5">
        {folders.map((folder) => {
          const folderPresets = presets.filter((p) => p.folderId === folder.id);
          const isCollapsed = !expandedFolders.has(folder.id);
          return (
            <div key={folder.id} className="flex flex-col gap-1">
              <div
                className="flex items-center gap-1.5 py-1 cursor-pointer hover:text-foreground"
                onClick={() => { if (editingFolderId !== folder.id) handleFolderHeaderClick(folder.id); }}
                onDoubleClick={() => handleFolderHeaderDblClick(folder)}
                title="Click to toggle, double-click to rename"
              >
                <span className="shrink-0">
                  {isCollapsed ? <ChevronRight className="h-3 w-3 text-muted-foreground" /> : <ChevronDown className="h-3 w-3 text-muted-foreground" />}
                </span>
                {editingFolderId === folder.id ? (
                  <input
                    ref={(el) => el?.focus()}
                    className="text-[10px] font-mono text-foreground bg-transparent border-b border-muted-foreground/50 outline-none flex-1 min-w-0 uppercase tracking-wider"
                    value={editingFolderName}
                    onChange={(e) => setEditingFolderName(e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && editingFolderName.trim()) { onRenameFolder(folder.id, editingFolderName.trim()); setEditingFolderId(null); }
                      if (e.key === "Escape") setEditingFolderId(null);
                    }}
                    onBlur={() => { if (editingFolderName.trim()) onRenameFolder(folder.id, editingFolderName.trim()); setEditingFolderId(null); }}
                  />
                ) : (
                  <span className="text-[10px] font-mono text-muted-foreground uppercase tracking-wider flex-1">
                    {folder.name} ({folderPresets.length})
                  </span>
                )}
                <button
                  className="h-4 w-4 shrink-0 rounded flex items-center justify-center text-muted-foreground/40 hover:text-red-400 hover:bg-red-950/30"
                  onClick={(e) => {
                    e.stopPropagation();
                    const inside = presets.filter((p) => p.folderId === folder.id).length;
                    const msg = inside === 0
                      ? `Delete folder "${folder.name}"?`
                      : `Delete folder "${folder.name}" and the ${inside} preset${inside === 1 ? "" : "s"} inside?\n\nThis can't be undone.`;
                    if (window.confirm(msg)) onDeleteFolder(folder.id);
                  }}
                  title="Delete folder and all presets inside"
                >
                  <X className="h-2.5 w-2.5" strokeWidth={2.5} />
                </button>
              </div>
              {!isCollapsed && (
                <div className="flex flex-col gap-1.5 ml-4">
                  {folderPresets.length === 0 && <span className="text-[10px] text-muted-foreground font-mono py-1">Empty folder</span>}
                  {folderPresets.map((p) => renderPresetCard(p))}
                </div>
              )}
            </div>
          );
        })}
        </div>

        {/* Unfiled presets */}
        {(() => {
          const unfiled = presets.filter((p) => !p.folderId);
          if (unfiled.length === 0 && folders.length > 0) return null;
          return (
            <div className="flex flex-col gap-1.5">
              {folders.length > 0 && (
                <SectionHeader className="py-1">Unfiled</SectionHeader>
              )}
              {unfiled.map((p) => renderPresetCard(p))}
            </div>
          );
        })()}
      </div>
    </div>
  );
};
