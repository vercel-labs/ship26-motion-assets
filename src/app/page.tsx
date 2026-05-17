"use client";

import React, { useState, useCallback, useMemo, useRef, useEffect } from "react";
import { Toolbar } from "@/components/editor/Toolbar";
import { Sidebar } from "@/components/editor/Sidebar";
import { PresetsPanel, TEMPLATES_FOLDER_NAME } from "@/components/editor/PresetsPanel";
import {
  PreviewPanel,
  type PreviewPanelHandle,
} from "@/components/editor/PreviewPanel";
import { EditorViewport } from "@/components/editor/EditorViewport";
import { ExportPanel } from "@/components/editor/ExportPanel";
import { DevPanel } from "@/components/editor/DevPanel";
import { Timeline } from "@/components/editor/Timeline";
import { toast } from "sonner";
import type { VideoFormatKey } from "@/lib/formats";
import {
  DEFAULT_SCREENS,
  DEFAULT_STYLE,
  DEFAULT_DEV_CONFIG,
  DEFAULT_GENERAL_CONFIG,
  createTextBox,
  createImageElement,
  createPngSequenceElement,
  createSvgElement,
  createDefaultRevealGlobalConfig,
  createDefaultGridBackgroundConfig,
  type Screen,
  type StyleConfig,
  type DevConfig,
  type GeneralConfig,
  type TextBox,
  type ImageElement,
  type PngSequenceElement,
  type SvgElement,
} from "@/types";
import {
  loadPresets,
  addPreset,
  deletePreset,
  updatePreset,
  renamePreset,
  importPresetFromFile,
  loadFolders,
  createFolder,
  renameFolder as renameFolderFn,
  deleteFolder as deleteFolderFn,
  movePresetToFolder,
  saveFormatState,
  getFormatState,
  type Preset,
  type PresetFolder,
} from "@/lib/presets";
import { computeTotalDuration, computeScreenLayout } from "@/lib/screen-layout";

export default function Home() {
  const [format, setFormat] = useState<VideoFormatKey>("square");
  const [screens, setScreens] = useState<Screen[]>(DEFAULT_SCREENS);
  const [selectedScreenId, setSelectedScreenId] = useState<string | null>(
    DEFAULT_SCREENS[0]?.id ?? null
  );
  const [selectedTextBoxId, setSelectedTextBoxId] = useState<string | null>(
    DEFAULT_SCREENS[0]?.textBoxes[0]?.id ?? null
  );
  const [styleConfig, setStyleConfig] = useState<StyleConfig>(DEFAULT_STYLE);
  const [devConfig, setDevConfig] = useState<DevConfig>(DEFAULT_DEV_CONFIG);
  const [generalConfig, setGeneralConfig] = useState<GeneralConfig>(DEFAULT_GENERAL_CONFIG);
  const [presets, setPresets] = useState<Preset[]>([]);
  const [folders, setFolders] = useState<PresetFolder[]>([]);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [showDev, setShowDev] = useState(false);
  const [expandedViewport, setExpandedViewport] = useState<"editor" | "preview" | null>(null);
  const [sidebarTab, setSidebarTab] = useState("content");
  const [maskMode, setMaskMode] = useState<"off" | "paint" | "erase">("off");
  const [maskMenuOpen, setMaskMenuOpen] = useState(false);
  const previewRef = useRef<PreviewPanelHandle>(null);

  // Snapshot of the last loaded/saved state — used to detect unsaved edits.
  // Stored as a JSON string so equality is a single string compare.
  const cleanSnapshotRef = useRef<string>("");
  const pendingMarkCleanRef = useRef(false);
  const currentStateString = useMemo(
    () => JSON.stringify({ format, screens, styleConfig, devConfig, generalConfig }),
    [format, screens, styleConfig, devConfig, generalConfig]
  );
  useEffect(() => {
    if (pendingMarkCleanRef.current) {
      cleanSnapshotRef.current = currentStateString;
      pendingMarkCleanRef.current = false;
    }
  }, [currentStateString]);
  const markCleanOnNextRender = useCallback(() => {
    pendingMarkCleanRef.current = true;
  }, []);
  const hasUnsavedChanges = useCallback(() => {
    if (!cleanSnapshotRef.current) return false;
    return cleanSnapshotRef.current !== currentStateString;
  }, [currentStateString]);

  // Persist active preset ID so it survives page reloads
  const initialLoadDone = useRef(false);
  useEffect(() => {
    if (!initialLoadDone.current) return;
    if (activePresetId) {
      localStorage.setItem("ship26-active-preset", activePresetId);
    } else {
      localStorage.removeItem("ship26-active-preset");
    }
  }, [activePresetId]);

  // Restore last-active preset on load, falling back to the first available preset.
  useEffect(() => {
    (async () => {
      const allPresets = await loadPresets();
      setPresets(allPresets);

      const savedId = localStorage.getItem("ship26-active-preset");
      const preset =
        (savedId && allPresets.find((p) => p.id === savedId)) ||
        allPresets[0] ||
        null;
      if (preset) {
        setFormat(preset.format);
        setScreens(preset.screens);
        setSelectedScreenId(preset.screens[0]?.id ?? null);
        setSelectedTextBoxId(preset.screens[0]?.textBoxes[0]?.id ?? null);
        setStyleConfig(preset.styleConfig);
        setDevConfig({
          ...DEFAULT_DEV_CONFIG,
          ...preset.devConfig,
          reveal: { ...createDefaultRevealGlobalConfig(), ...preset.devConfig?.reveal },
          gridBackground: { ...createDefaultGridBackgroundConfig(), ...preset.devConfig?.gridBackground },
        });
        setGeneralConfig({ ...DEFAULT_GENERAL_CONFIG, ...preset.generalConfig });
        setActivePresetId(preset.id);
        markCleanOnNextRender();
      }
      setFolders(await loadFolders());
      initialLoadDone.current = true;
    })();
  }, [markCleanOnNextRender]);

  const handleFormatChange = useCallback(
    async (newFormat: VideoFormatKey) => {
      if (newFormat === format) return;

      // Auto-save current format's state on the active preset
      if (activePresetId) {
        await saveFormatState(activePresetId, format, { format, screens, styleConfig, devConfig, generalConfig });

        // Try to load saved state for the target format
        const saved = getFormatState(activePresetId, newFormat);
        if (saved) {
          setScreens(saved.screens);
          setStyleConfig(saved.styleConfig);
          setDevConfig({
            ...DEFAULT_DEV_CONFIG,
            ...saved.devConfig,
            reveal: { ...createDefaultRevealGlobalConfig(), ...saved.devConfig?.reveal },
            gridBackground: { ...createDefaultGridBackgroundConfig(), ...saved.devConfig?.gridBackground },
          });
          setGeneralConfig({ ...DEFAULT_GENERAL_CONFIG, ...saved.generalConfig });
          setSelectedScreenId(saved.screens[0]?.id ?? null);
          setSelectedTextBoxId(saved.screens[0]?.textBoxes[0]?.id ?? null);
        }
      }

      setFormat(newFormat);
    },
    [format, screens, styleConfig, devConfig, generalConfig, activePresetId],
  );

  const handleSavePreset = useCallback(
    async (name: string, folderId?: string | null) => {
      const preset = await addPreset(name, { format, screens, styleConfig, devConfig, generalConfig }, folderId ?? undefined);
      setPresets((prev) => [preset, ...prev]);
      setActivePresetId(preset.id);
      markCleanOnNextRender();
    },
    [format, screens, styleConfig, devConfig, generalConfig, markCleanOnNextRender]
  );

  /** Duplicate a preset's stored state under "{name} copy[N]" in the same folder. */
  const handleDuplicatePreset = useCallback(
    async (source: Preset) => {
      const existingNames = new Set(presets.map((p) => p.name));
      const base = `${source.name} copy`;
      let candidate = base;
      let n = 2;
      while (existingNames.has(candidate)) {
        candidate = `${base} ${n++}`;
      }
      const preset = await addPreset(
        candidate,
        {
          format: source.format,
          screens: source.screens,
          styleConfig: source.styleConfig,
          devConfig: source.devConfig,
          generalConfig: source.generalConfig,
        },
        source.folderId,
      );
      setPresets((prev) => [preset, ...prev]);
    },
    [presets],
  );

  /**
   * Create a fresh preset. `sourcePresetId` is the preset whose state we
   * clone (null = load editor defaults).
   */
  const handleNewPreset = useCallback(
    async (name: string, sourcePresetId: string | null) => {
      let state: {
        format: VideoFormatKey;
        screens: Screen[];
        styleConfig: StyleConfig;
        devConfig: DevConfig;
        generalConfig: GeneralConfig;
      };

      if (sourcePresetId) {
        const source = presets.find((p) => p.id === sourcePresetId);
        if (!source) {
          alert("Template not found in the library. Falling back to Blank.");
          state = {
            format: "square",
            screens: DEFAULT_SCREENS,
            styleConfig: DEFAULT_STYLE,
            devConfig: DEFAULT_DEV_CONFIG,
            generalConfig: DEFAULT_GENERAL_CONFIG,
          };
        } else {
          // Deep clone so editing the new preset never mutates the source.
          state = structuredClone({
            format: source.format,
            screens: source.screens,
            styleConfig: source.styleConfig,
            devConfig: source.devConfig,
            generalConfig: source.generalConfig,
          });
        }
      } else {
        state = {
          format: "square",
          screens: DEFAULT_SCREENS,
          styleConfig: DEFAULT_STYLE,
          devConfig: DEFAULT_DEV_CONFIG,
          generalConfig: DEFAULT_GENERAL_CONFIG,
        };
      }

      setFormat(state.format);
      setScreens(state.screens);
      setStyleConfig(state.styleConfig);
      setDevConfig(state.devConfig);
      setGeneralConfig(state.generalConfig);
      setSelectedScreenId(state.screens[0]?.id ?? null);
      setSelectedTextBoxId(state.screens[0]?.textBoxes[0]?.id ?? null);
      const preset = await addPreset(name, state);
      setPresets((prev) => [preset, ...prev]);
      setActivePresetId(preset.id);
      markCleanOnNextRender();
    },
    [presets, markCleanOnNextRender]
  );

  const handleLoadPreset = useCallback((preset: Preset) => {
    setFormat(preset.format);
    setScreens(preset.screens);
    setStyleConfig(preset.styleConfig);
    setDevConfig({
      ...DEFAULT_DEV_CONFIG,
      ...preset.devConfig,
      reveal: { ...createDefaultRevealGlobalConfig(), ...preset.devConfig?.reveal },
      gridBackground: { ...createDefaultGridBackgroundConfig(), ...preset.devConfig?.gridBackground },
    });
    setGeneralConfig({ ...DEFAULT_GENERAL_CONFIG, ...preset.generalConfig });
    setSelectedScreenId(preset.screens[0]?.id ?? null);
    setSelectedTextBoxId(preset.screens[0]?.textBoxes[0]?.id ?? null);
    setActivePresetId(preset.id);
    markCleanOnNextRender();
  }, [markCleanOnNextRender]);

  const handleUpdatePreset = useCallback(
    async (id: string) => {
      const updated = await updatePreset(id, { format, screens, styleConfig, devConfig, generalConfig });
      if (updated) {
        setPresets((prev) => prev.map((p) => (p.id === id ? updated : p)));
        markCleanOnNextRender();
      }
    },
    [format, screens, styleConfig, devConfig, generalConfig, markCleanOnNextRender]
  );

  const handleDeletePreset = useCallback(async (id: string) => {
    await deletePreset(id);
    setPresets((prev) => prev.filter((p) => p.id !== id));
    setActivePresetId((prev) => (prev === id ? null : prev));
  }, []);

  const handleRenamePreset = useCallback(
    async (id: string, newName: string) => {
      const updated = await renamePreset(id, newName);
      if (updated) {
        setPresets((prev) => prev.map((p) => (p.id === id ? updated : p)));
      }
    },
    [],
  );

  const handleCreateFolder = useCallback(async (name: string) => {
    const folder = await createFolder(name);
    setFolders((prev) => [...prev, folder]);
  }, []);

  const handleRenameFolder = useCallback(async (id: string, newName: string) => {
    const updated = await renameFolderFn(id, newName);
    if (updated) {
      setFolders((prev) => prev.map((f) => (f.id === id ? updated : f)));
    }
  }, []);

  const handleDeleteFolder = useCallback(async (id: string) => {
    await deleteFolderFn(id);
    setFolders((prev) => prev.filter((f) => f.id !== id));
    // Folder + its presets are gone — clear active id if it pointed inside, reload.
    const fresh = await loadPresets();
    setPresets(fresh);
    setActivePresetId((prev) => (prev && fresh.some((p) => p.id === prev) ? prev : null));
  }, []);

  const handleMovePresetToFolder = useCallback(async (presetId: string, folderId: string | null) => {
    const updated = await movePresetToFolder(presetId, folderId);
    if (updated) {
      setPresets((prev) => prev.map((p) => (p.id === presetId ? updated : p)));
    }
  }, []);

  const handleSyncToCode = useCallback(async () => {
    if (!activePresetId) {
      toast.error("No active preset to sync");
      return;
    }
    const active = presets.find((p) => p.id === activePresetId);
    if (!active) {
      toast.error("Active preset not found");
      return;
    }
    try {
      const res = await fetch("/api/presets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          presetId: activePresetId,
          state: { format, screens, styleConfig, devConfig, generalConfig },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      toast.success(`Synced "${active.name}" → ${data.file ?? "code"}`);
    } catch (err) {
      toast.error("Sync to code failed", { description: err instanceof Error ? err.message : String(err) });
    }
  }, [activePresetId, presets, format, screens, styleConfig, devConfig, generalConfig]);

  const selectedScreen = useMemo(
    () => screens.find((s) => s.id === selectedScreenId) ?? null,
    [screens, selectedScreenId]
  );

  // Reset selectedTextBoxId when screen changes
  useEffect(() => {
    if (selectedScreen) {
      setSelectedTextBoxId(selectedScreen.textBoxes[0]?.id ?? null);
    } else {
      setSelectedTextBoxId(null);
    }
  }, [selectedScreenId]); // eslint-disable-line react-hooks/exhaustive-deps


  const handleStyleConfigChange = useCallback(
    (patch: Partial<StyleConfig>) => {
      setStyleConfig((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const handleDevConfigChange = useCallback(
    (patch: Partial<DevConfig>) => {
      setDevConfig((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const handleScreenUpdate = useCallback(
    (id: string, patch: Partial<Screen>) => {
      setScreens((prev) =>
        prev.map((s) => (s.id === id ? { ...s, ...patch } : s))
      );
    },
    []
  );

  const handleScreenAdd = useCallback((screen: Screen) => {
    setScreens((prev) => [...prev, screen]);
    setSelectedScreenId(screen.id);
  }, []);

  const handleScreenDuplicate = useCallback((screen: Screen) => {
    const newId = crypto.randomUUID();
    const dup: Screen = {
      ...screen,
      id: newId,
      name: `${screen.name} Copy`,
      textBoxes: screen.textBoxes.map((tb) => ({ ...tb, id: crypto.randomUUID() })),
      images: (screen.images ?? []).map((img) => ({ ...img, id: crypto.randomUUID() })),
      pngSequences: (screen.pngSequences ?? []).map((lt) => ({ ...lt, id: crypto.randomUUID() })),
      svgs: (screen.svgs ?? []).map((sv) => ({ ...sv, id: crypto.randomUUID() })),
      modules: (screen.modules ?? []).map((m) => ({ ...m, id: crypto.randomUUID(), props: { ...m.props } })),
    };
    setScreens((prev) => {
      const idx = prev.findIndex((s) => s.id === screen.id);
      const next = [...prev];
      next.splice(idx + 1, 0, dup);
      return next;
    });
    setSelectedScreenId(newId);
  }, []);

  const handleScreenRemove = useCallback(
    (id: string) => {
      setScreens((prev) => {
        const next = prev.filter((s) => s.id !== id);
        if (selectedScreenId === id) {
          setSelectedScreenId(next[0]?.id ?? null);
        }
        return next;
      });
    },
    [selectedScreenId]
  );

  const handleScreenSelect = useCallback(
    (id: string) => {
      setSelectedScreenId(id);
      setSidebarTab("content");
      let startFrame = 0;
      for (const screen of screens) {
        if (screen.id === id) break;
        startFrame += screen.durationInFrames;
      }
      previewRef.current?.seekTo(startFrame);
    },
    [screens]
  );

  const handleTextBoxUpdate = useCallback(
    (screenId: string, textBoxId: string, patch: Partial<TextBox>) => {
      setScreens((prev) =>
        prev.map((s) =>
          s.id === screenId
            ? {
                ...s,
                textBoxes: s.textBoxes.map((tb) =>
                  tb.id === textBoxId ? { ...tb, ...patch } : tb
                ),
              }
            : s
        )
      );
    },
    []
  );

  const handleTextBoxAdd = useCallback(
    (screenId: string) => {
      const newTb = createTextBox();
      setScreens((prev) =>
        prev.map((s) =>
          s.id === screenId
            ? { ...s, textBoxes: [...s.textBoxes, newTb] }
            : s
        )
      );
      setSelectedTextBoxId(newTb.id);
    },
    []
  );

  const handleTextBoxRemove = useCallback(
    (screenId: string, textBoxId: string) => {
      setScreens((prev) =>
        prev.map((s) =>
          s.id === screenId
            ? { ...s, textBoxes: s.textBoxes.filter((tb) => tb.id !== textBoxId) }
            : s
        )
      );
      if (selectedTextBoxId === textBoxId) {
        setSelectedTextBoxId(null);
      }
    },
    [selectedTextBoxId]
  );

  const handleImageAdd = useCallback(
    (screenId: string) => {
      const img = createImageElement();
      setScreens((prev) =>
        prev.map((s) =>
          s.id === screenId ? { ...s, images: [...(s.images ?? []), img] } : s
        )
      );
    },
    []
  );

  const handleImageUpdate = useCallback(
    (screenId: string, imageId: string, patch: Partial<ImageElement>) => {
      setScreens((prev) =>
        prev.map((s) =>
          s.id === screenId
            ? { ...s, images: (s.images ?? []).map((i) => (i.id === imageId ? { ...i, ...patch } : i)) }
            : s
        )
      );
    },
    []
  );

  const handleImageRemove = useCallback(
    (screenId: string, imageId: string) => {
      setScreens((prev) =>
        prev.map((s) =>
          s.id === screenId
            ? { ...s, images: (s.images ?? []).filter((i) => i.id !== imageId) }
            : s
        )
      );
    },
    []
  );

  const handlePngSequenceAdd = useCallback(
    (screenId: string) => {
      const lt = createPngSequenceElement();
      setScreens((prev) =>
        prev.map((s) =>
          s.id === screenId ? { ...s, pngSequences: [...(s.pngSequences ?? []), lt] } : s
        )
      );
    },
    []
  );

  const handlePngSequenceUpdate = useCallback(
    (screenId: string, elementId: string, patch: Partial<PngSequenceElement>) => {
      setScreens((prev) =>
        prev.map((s) =>
          s.id === screenId
            ? { ...s, pngSequences: (s.pngSequences ?? []).map((l) => (l.id === elementId ? { ...l, ...patch } : l)) }
            : s
        )
      );
    },
    []
  );

  const handlePngSequenceRemove = useCallback(
    (screenId: string, elementId: string) => {
      setScreens((prev) =>
        prev.map((s) =>
          s.id === screenId
            ? { ...s, pngSequences: (s.pngSequences ?? []).filter((l) => l.id !== elementId) }
            : s
        )
      );
    },
    []
  );

  const handleSvgAdd = useCallback(
    (screenId: string) => {
      const svg = createSvgElement();
      setScreens((prev) =>
        prev.map((s) =>
          s.id === screenId ? { ...s, svgs: [...(s.svgs ?? []), svg] } : s
        )
      );
    },
    []
  );

  const handleSvgUpdate = useCallback(
    (screenId: string, svgId: string, patch: Partial<SvgElement>) => {
      setScreens((prev) =>
        prev.map((s) =>
          s.id === screenId
            ? { ...s, svgs: (s.svgs ?? []).map((sv) => (sv.id === svgId ? { ...sv, ...patch } : sv)) }
            : s
        )
      );
    },
    []
  );

  const handleSvgRemove = useCallback(
    (screenId: string, svgId: string) => {
      setScreens((prev) =>
        prev.map((s) =>
          s.id === screenId
            ? { ...s, svgs: (s.svgs ?? []).filter((sv) => sv.id !== svgId) }
            : s
        )
      );
    },
    []
  );

  const handleScreenMaskChange = useCallback(
    (screenId: string, mask: number[][]) => {
      setScreens((prev) =>
        prev.map((s) =>
          s.id === screenId ? { ...s, exclusionMask: mask } : s
        )
      );
    },
    []
  );

  const handleScreenMaskClear = useCallback(
    (screenId: string) => {
      setScreens((prev) =>
        prev.map((s) =>
          s.id === screenId ? { ...s, exclusionMask: undefined } : s
        )
      );
    },
    []
  );

  const handleEditorMaskChange = useCallback(
    (mask: number[][]) => {
      if (!selectedScreenId) return;
      handleScreenMaskChange(selectedScreenId, mask);
    },
    [selectedScreenId, handleScreenMaskChange]
  );

  const handleGeneralConfigChange = useCallback(
    (patch: Partial<GeneralConfig>) => {
      setGeneralConfig((prev) => ({ ...prev, ...patch }));
      // Sync grid controls to devConfig.gridBackground
      const gridPatch: Record<string, unknown> = {};
      if (patch.gridEnabled !== undefined) gridPatch.enabled = patch.gridEnabled;
      if (patch.gridSize !== undefined) gridPatch.gridSize = patch.gridSize;
      if (patch.gridSeed !== undefined) gridPatch.seed = patch.gridSeed;
      if (patch.gridColor !== undefined) gridPatch.gridColor = patch.gridColor;
      if (patch.gridOverflow !== undefined) gridPatch.overflow = patch.gridOverflow;
      if (patch.gridLoop !== undefined) gridPatch.loop = patch.gridLoop;
      if (patch.maskTransitionDuration !== undefined) gridPatch.maskTransitionDuration = patch.maskTransitionDuration;
      if (patch.maskTransitionOverlap !== undefined) gridPatch.maskTransitionOverlap = patch.maskTransitionOverlap;
      if (patch.maskUnionHoldFrames !== undefined) gridPatch.maskUnionHoldFrames = patch.maskUnionHoldFrames;
      if (patch.gridEndBehavior !== undefined) gridPatch.gridEndBehavior = patch.gridEndBehavior;
      if (patch.gridFadeInDuration !== undefined) gridPatch.gridFadeInDuration = patch.gridFadeInDuration;
      if (patch.gridFadeOutDuration !== undefined) gridPatch.gridFadeOutDuration = patch.gridFadeOutDuration;
      if (Object.keys(gridPatch).length > 0) {
        setDevConfig((prev) => ({ ...prev, gridBackground: { ...prev.gridBackground, ...gridPatch } }));
      }
    },
    []
  );

  const handleTextBoxContentUpdate = useCallback(
    (textBoxId: string, content: string) => {
      if (!selectedScreenId) return;
      handleTextBoxUpdate(selectedScreenId, textBoxId, { content });
    },
    [selectedScreenId, handleTextBoxUpdate]
  );

  const handleTextBoxMove = useCallback(
    (textBoxId: string, xPercent: number, yPercent: number) => {
      if (!selectedScreenId) return;
      handleTextBoxUpdate(selectedScreenId, textBoxId, { xPercent, yPercent });
    },
    [selectedScreenId, handleTextBoxUpdate]
  );

  const selectedScreenStartFrame = useMemo(() => {
    const { screenStarts } = computeScreenLayout(screens, devConfig.screenGap);
    const idx = screens.findIndex((s) => s.id === selectedScreenId);
    return idx >= 0 ? screenStarts[idx] : 0;
  }, [screens, selectedScreenId, devConfig.screenGap]);

  const totalDuration = useMemo(
    () => computeTotalDuration(screens, devConfig.screenGap, devConfig.endPadding ?? 0),
    [screens, devConfig.screenGap, devConfig.endPadding],
  );

  const templatePresets = useMemo(() => {
    const folder = folders.find((f) => f.name === TEMPLATES_FOLDER_NAME);
    if (!folder) return [];
    return presets
      .filter((p) => p.folderId === folder.id)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [folders, presets]);

  const inputProps = useMemo(
    () => ({
      screens,
      ...styleConfig,
      textAnimationDuration: devConfig.textAnimationDuration,
      textScramble: devConfig.textScramble,
      textScrambleDuration: devConfig.textScrambleDuration,
      textScrambleSymbolPct: devConfig.textScrambleSymbolPct,
      textScrambleStep: devConfig.textScrambleStep,
      posterizeFrames: devConfig.posterizeFrames,
      endPadding: devConfig.endPadding,
      screenGap: devConfig.screenGap,
      revealConfig: devConfig.reveal,
      gridBackground: devConfig.gridBackground,
    }),
    [screens, styleConfig, devConfig]
  );

  return (
    <div className="flex flex-col h-screen">
      <Toolbar showDev={showDev} onToggleDev={() => setShowDev((v) => !v)} />
      <div className="flex flex-1 overflow-hidden">
        <div className="flex flex-col w-[280px] shrink-0 border-r border-border">
          <PresetsPanel
            presets={presets}
            activePresetId={activePresetId}
            onSavePreset={handleSavePreset}
            onLoadPreset={handleLoadPreset}
            onDeletePreset={handleDeletePreset}
            onUpdatePreset={handleUpdatePreset}
            onRenamePreset={handleRenamePreset}
            folders={folders}
            onCreateFolder={handleCreateFolder}
            onRenameFolder={handleRenameFolder}
            onDeleteFolder={handleDeleteFolder}
            onMovePresetToFolder={handleMovePresetToFolder}
            onSyncToCode={handleSyncToCode}
            onImportPreset={async (file) => {
              await importPresetFromFile(file);
              setPresets(await loadPresets());
              setFolders(await loadFolders());
            }}
            onNewPreset={handleNewPreset}
            onDuplicatePreset={handleDuplicatePreset}
            hasUnsavedChanges={hasUnsavedChanges}
            templatePresets={templatePresets}
          />
        </div>
        <div className="flex flex-col w-[344px] shrink-0 border-r border-border">
          <Sidebar
            format={format}
            onFormatChange={handleFormatChange}
            selectedScreen={selectedScreen}
            styleConfig={styleConfig}
            generalConfig={generalConfig}
            globalRevealDuration={devConfig.reveal.durationInFrames}
            globalMaskTransitionDuration={devConfig.gridBackground.maskTransitionDuration ?? 15}
            selectedTextBoxId={selectedTextBoxId}
            onSelectTextBox={setSelectedTextBoxId}
            onScreenUpdate={handleScreenUpdate}
            onStyleConfigChange={handleStyleConfigChange}
            onGeneralConfigChange={handleGeneralConfigChange}
            onTextBoxUpdate={handleTextBoxUpdate}
            onTextBoxAdd={handleTextBoxAdd}
            onTextBoxRemove={handleTextBoxRemove}
            onImageAdd={handleImageAdd}
            onImageUpdate={handleImageUpdate}
            onImageRemove={handleImageRemove}
            onPngSequenceAdd={handlePngSequenceAdd}
            onPngSequenceUpdate={handlePngSequenceUpdate}
            onPngSequenceRemove={handlePngSequenceRemove}
            onSvgAdd={handleSvgAdd}
            onSvgUpdate={handleSvgUpdate}
            onSvgRemove={handleSvgRemove}
            activeTab={sidebarTab}
            onActiveTabChange={setSidebarTab}
            maskMode={maskMode}
            onMaskModeChange={setMaskMode}
            onScreenMaskChange={handleScreenMaskChange}
            onScreenMaskClear={handleScreenMaskClear}
            brushSize={devConfig.gridBackground.maskBrushSize}
            onBrushSizeChange={(v) => setDevConfig((prev) => ({ ...prev, gridBackground: { ...prev.gridBackground, maskBrushSize: v } }))}
            maskExpansion={devConfig.gridBackground.maskExpansion}
            onMaskExpansionChange={(v) => setDevConfig((prev) => ({ ...prev, gridBackground: { ...prev.gridBackground, maskExpansion: v } }))}
            maskMenuOpen={maskMenuOpen}
            onMaskMenuOpenChange={setMaskMenuOpen}
          />
        </div>
        <div className="flex-1 flex flex-col overflow-hidden relative">
          <div className="flex-1 flex items-start justify-center gap-6 bg-black overflow-auto p-6 pt-4">
            {expandedViewport !== "preview" && (
              <div className="flex flex-col items-center gap-3">
                <button
                  className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                  onClick={() => setExpandedViewport(expandedViewport === "editor" ? null : "editor")}
                >
                  Editor {expandedViewport === "editor" ? "[-]" : "[+]"}
                </button>
                <EditorViewport
                  format={format}
                  inputProps={inputProps}
                  durationInFrames={totalDuration}
                  selectedScreenStartFrame={selectedScreenStartFrame}
                  selectedScreenDuration={selectedScreen?.durationInFrames ?? 75}
                  textBoxes={selectedScreen?.textBoxes ?? []}
                  selectedTextBoxId={selectedTextBoxId}
                  onSelectTextBox={setSelectedTextBoxId}
                  onMoveTextBox={handleTextBoxMove}
                  onUpdateContent={handleTextBoxContentUpdate}
                  gridSize={20}
                  snapEnabled={false}
                  maskMode={maskMode}
                  maskMenuOpen={maskMenuOpen}
                  currentScreen={selectedScreen ?? undefined}
                  onScreenMaskChange={handleEditorMaskChange}
                  expanded={expandedViewport === "editor"}
                />
              </div>
            )}
            {expandedViewport !== "editor" && (
              <div className="flex flex-col items-center gap-3">
                <button
                  className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                  onClick={() => setExpandedViewport(expandedViewport === "preview" ? null : "preview")}
                >
                  Preview {expandedViewport === "preview" ? "[-]" : "[+]"}
                </button>
                <PreviewPanel
                  ref={previewRef}
                  format={format}
                  inputProps={inputProps}
                  durationInFrames={totalDuration}
                  expanded={expandedViewport === "preview"}
                />
              </div>
            )}
          </div>
          <div className="shrink-0">
            <Timeline
              screens={screens}
              selectedScreenId={selectedScreenId}
              onSelect={handleScreenSelect}
              onAdd={handleScreenAdd}
              onRemove={handleScreenRemove}
              onReorder={setScreens}
              onScreenUpdate={handleScreenUpdate}
              onDuplicate={handleScreenDuplicate}
            />
          </div>
          <div className="shrink-0 border-t border-border bg-background">
            <ExportPanel format={format} inputProps={inputProps} presetName={presets.find((p) => p.id === activePresetId)?.name} />
          </div>
        </div>
        {showDev && (
          <DevPanel
            devConfig={devConfig}
            onDevConfigChange={handleDevConfigChange}
          />
        )}
      </div>
    </div>
  );
}
