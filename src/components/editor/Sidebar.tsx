"use client";

import React, { useState } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Monitor, Smartphone, Square } from "lucide-react";
import { VIDEO_FORMATS, type VideoFormatKey } from "@/lib/formats";
import { SectionHeader } from "@/components/ui/section-header";
import { ScreenFields } from "./ScreenFields";
import { AssetsPanel } from "./AssetsPanel";
import type { Screen, StyleConfig, GeneralConfig, TextBox, ImageElement, PngSequenceElement, SvgElement } from "@/types";

const formatIcons: Record<VideoFormatKey, React.ReactNode> = {
  landscape: <Monitor className="h-3.5 w-3.5" />,
  portrait: <Smartphone className="h-3.5 w-3.5" />,
  square: <Square className="h-3.5 w-3.5" />,
};

interface SidebarProps {
  format: VideoFormatKey;
  onFormatChange: (format: VideoFormatKey) => void;
  selectedScreen: Screen | null;
  styleConfig: StyleConfig;
  generalConfig: GeneralConfig;
  /** Project-wide pixel-reveal duration; per-element overrides fall back to this. */
  globalRevealDuration: number;
  /** Project-wide mask-transition duration; per-screen overrides fall back to this. */
  globalMaskTransitionDuration: number;
  selectedTextBoxId: string | null;
  onSelectTextBox: (id: string | null) => void;
  onScreenUpdate: (id: string, patch: Partial<Screen>) => void;
  onStyleConfigChange: (config: Partial<StyleConfig>) => void;
  onGeneralConfigChange: (config: Partial<GeneralConfig>) => void;
  onTextBoxUpdate: (screenId: string, textBoxId: string, patch: Partial<TextBox>) => void;
  onTextBoxAdd: (screenId: string) => void;
  onTextBoxRemove: (screenId: string, textBoxId: string) => void;
  onImageAdd: (screenId: string) => void;
  onImageUpdate: (screenId: string, imageId: string, patch: Partial<ImageElement>) => void;
  onImageRemove: (screenId: string, imageId: string) => void;
  onPngSequenceAdd: (screenId: string) => void;
  onPngSequenceUpdate: (screenId: string, lottieId: string, patch: Partial<PngSequenceElement>) => void;
  onPngSequenceRemove: (screenId: string, lottieId: string) => void;
  onSvgAdd: (screenId: string) => void;
  onSvgUpdate: (screenId: string, svgId: string, patch: Partial<SvgElement>) => void;
  onSvgRemove: (screenId: string, svgId: string) => void;
  activeTab: string;
  onActiveTabChange: (tab: string) => void;
  maskMode: "off" | "paint" | "erase";
  onMaskModeChange: (mode: "off" | "paint" | "erase") => void;
  onScreenMaskChange: (screenId: string, mask: number[][]) => void;
  onScreenMaskClear: (screenId: string) => void;
  brushSize: number;
  onBrushSizeChange: (size: number) => void;
  maskExpansion: number;
  onMaskExpansionChange: (expansion: number) => void;
  maskMenuOpen: boolean;
  onMaskMenuOpenChange: (open: boolean) => void;
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 w-8 rounded border border-border bg-transparent cursor-pointer"
      />
      <div className="flex flex-col">
        <span className="text-xs text-muted-foreground uppercase tracking-wider">
          {label}
        </span>
        <span className="text-xs font-mono text-foreground">{value}</span>
      </div>
    </div>
  );
}

export const Sidebar: React.FC<SidebarProps> = ({
  format,
  onFormatChange,
  selectedScreen,
  styleConfig,
  generalConfig,
  globalRevealDuration,
  globalMaskTransitionDuration,
  selectedTextBoxId,
  onSelectTextBox,
  onScreenUpdate,
  onStyleConfigChange,
  onGeneralConfigChange,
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
  activeTab,
  onActiveTabChange,
  maskMode,
  onMaskModeChange,
  onScreenMaskChange,
  onScreenMaskClear,
  brushSize,
  onBrushSizeChange,
  maskExpansion,
  onMaskExpansionChange,
  maskMenuOpen,
  onMaskMenuOpenChange,
}) => {
  // Preset cards are rendered in PresetsPanel.tsx (dedicated column to the
  // left of this sidebar). Everything below is the Content/Assets/Grid tabs.


  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-background">
      <div className="p-4 flex flex-col gap-3">
        <div className="flex items-center gap-1">
          {(Object.keys(VIDEO_FORMATS) as VideoFormatKey[]).map((key) => (
            <Button
              key={key}
              variant={format === key ? "secondary" : "ghost"}
              size="sm"
              onClick={() => onFormatChange(key)}
              title={VIDEO_FORMATS[key].description}
              className="flex-1 gap-1.5"
            >
              {formatIcons[key]}
              <span className="text-xs">{VIDEO_FORMATS[key].label}</span>
            </Button>
          ))}
        </div>
        <Tabs value={activeTab} onValueChange={onActiveTabChange}>
          <TabsList className="w-full">
            <TabsTrigger value="content" className="flex-1 px-1.5">
              Content
            </TabsTrigger>
            <TabsTrigger value="assets" className="flex-1 px-1.5">
              Assets
            </TabsTrigger>
            <TabsTrigger value="general" className="flex-1 px-1.5">
              Grid
            </TabsTrigger>
          </TabsList>

          <TabsContent value="content">
            {selectedScreen ? (
              <ScreenFields
                screen={selectedScreen}
                canvasWidth={VIDEO_FORMATS[format].width}
                canvasHeight={VIDEO_FORMATS[format].height}
                globalRevealDuration={globalRevealDuration}
                globalMaskTransitionDuration={globalMaskTransitionDuration}
                selectedTextBoxId={selectedTextBoxId}
                onSelectTextBox={onSelectTextBox}
                onUpdate={onScreenUpdate}
                onTextBoxUpdate={onTextBoxUpdate}
                onTextBoxAdd={onTextBoxAdd}
                onTextBoxRemove={onTextBoxRemove}
                onImageAdd={onImageAdd}
                onImageUpdate={onImageUpdate}
                onImageRemove={onImageRemove}
                onPngSequenceAdd={onPngSequenceAdd}
                onPngSequenceUpdate={onPngSequenceUpdate}
                onPngSequenceRemove={onPngSequenceRemove}
                onSvgAdd={onSvgAdd}
                onSvgUpdate={onSvgUpdate}
                onSvgRemove={onSvgRemove}
                maskMode={maskMode}
                onMaskModeChange={onMaskModeChange}
                onMaskChange={(mask) => onScreenMaskChange(selectedScreen.id, mask)}
                onMaskClear={() => onScreenMaskClear(selectedScreen.id)}
                brushSize={brushSize}
                onBrushSizeChange={onBrushSizeChange}
                maskExpansion={maskExpansion}
                onMaskExpansionChange={onMaskExpansionChange}
                maskMenuOpen={maskMenuOpen}
                onMaskMenuOpenChange={onMaskMenuOpenChange}
              />
            ) : (
              <div className="flex items-center justify-center py-12">
                <p className="text-xs text-muted-foreground font-mono">
                  Select a screen from the timeline
                </p>
              </div>
            )}
          </TabsContent>

          <TabsContent value="assets">
            <AssetsPanel />
          </TabsContent>

          <TabsContent value="general">
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <Label>Grid Background</Label>
                <Button
                  variant={(generalConfig.gridEnabled ?? true) ? "secondary" : "outline"}
                  size="sm"
                  className="h-7"
                  onClick={() => onGeneralConfigChange({ gridEnabled: !(generalConfig.gridEnabled ?? true) })}
                >
                  {(generalConfig.gridEnabled ?? true) ? "On" : "Off"}
                </Button>
              </div>

              {(generalConfig.gridEnabled ?? true) && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-[10px] w-full"
                    title="Re-roll the random seed to get a different grid arrangement"
                    onClick={() => onGeneralConfigChange({ gridSeed: Math.floor(Math.random() * 100000) })}
                  >
                    Regenerate
                  </Button>

                  {/* ── Appearance ───────────────────────────────────────── */}
                  <div className="pt-2 mt-2 border-t border-border">
                    <SectionHeader>Appearance</SectionHeader>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label>Size: {generalConfig.gridSize}</Label>
                    <Slider
                      value={[generalConfig.gridSize]}
                      onValueChange={([v]) => onGeneralConfigChange({ gridSize: v })}
                      min={4}
                      max={40}
                      step={1}
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <Label>Color</Label>
                    <input
                      type="color"
                      value={generalConfig.gridColor ?? "#cccccc"}
                      onChange={(e) => onGeneralConfigChange({ gridColor: e.target.value })}
                      className="w-8 h-8 rounded border border-border cursor-pointer bg-transparent"
                    />
                    <Input
                      value={generalConfig.gridColor ?? "#cccccc"}
                      onChange={(e) => onGeneralConfigChange({ gridColor: e.target.value })}
                      className="flex-1 h-8 text-xs font-mono"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label title="How far the grid extends past the canvas edges">Edge bleed: {generalConfig.gridOverflow ?? 15}%</Label>
                    <Slider
                      value={[generalConfig.gridOverflow ?? 15]}
                      onValueChange={([v]) => onGeneralConfigChange({ gridOverflow: v })}
                      min={0}
                      max={50}
                      step={1}
                    />
                  </div>

                  {/* ── Screen transitions ──────────────────────────────── */}
                  <div className="pt-2 mt-2 border-t border-border">
                    <SectionHeader>Screen transitions</SectionHeader>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label title="How long the grid takes to reshape around new content">Reshape duration: {generalConfig.maskTransitionDuration ?? 15}f</Label>
                    <Slider
                      value={[generalConfig.maskTransitionDuration ?? 15]}
                      onValueChange={([v]) => onGeneralConfigChange({ maskTransitionDuration: v })}
                      min={0}
                      max={60}
                      step={1}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label title="When the reshape happens relative to the screen cut. 0% = after cut, 50% = centered, 100% = before cut">Reshape timing: {generalConfig.maskTransitionOverlap ?? 50}%</Label>
                    <Slider
                      value={[generalConfig.maskTransitionOverlap ?? 50]}
                      onValueChange={([v]) => onGeneralConfigChange({ maskTransitionOverlap: v })}
                      min={0}
                      max={100}
                      step={5}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label title="Frames to hide cells under the incoming content before new content animates in. 0 disables.">
                      Pre-clear hold: {generalConfig.maskUnionHoldFrames ?? 1}f
                    </Label>
                    <Slider
                      value={[generalConfig.maskUnionHoldFrames ?? 1]}
                      onValueChange={([v]) => onGeneralConfigChange({ maskUnionHoldFrames: v })}
                      min={0}
                      max={30}
                      step={1}
                    />
                  </div>

                  {/* ── Start & End ─────────────────────────────────────── */}
                  <div className="pt-2 mt-2 border-t border-border">
                    <SectionHeader>Start &amp; End</SectionHeader>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label>Fade in: {generalConfig.gridFadeInDuration ?? generalConfig.maskTransitionDuration ?? 15}f</Label>
                    <Slider
                      value={[generalConfig.gridFadeInDuration ?? generalConfig.maskTransitionDuration ?? 15]}
                      onValueChange={([v]) => onGeneralConfigChange({ gridFadeInDuration: v })}
                      min={0}
                      max={120}
                      step={1}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label>Fade out: {generalConfig.gridFadeOutDuration ?? generalConfig.maskTransitionDuration ?? 15}f</Label>
                    <Slider
                      value={[generalConfig.gridFadeOutDuration ?? generalConfig.maskTransitionDuration ?? 15]}
                      onValueChange={([v]) => onGeneralConfigChange({ gridFadeOutDuration: v })}
                      min={0}
                      max={120}
                      step={1}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <Label title="What the grid does after the last screen ends">End behavior</Label>
                    <div className="flex gap-1">
                      <Button
                        variant={(generalConfig.gridEndBehavior ?? "fill") === "fill" ? "secondary" : "outline"}
                        size="sm"
                        className="h-6 px-2 text-[10px]"
                        onClick={() => onGeneralConfigChange({ gridEndBehavior: "fill" })}
                      >
                        Fill
                      </Button>
                      <Button
                        variant={(generalConfig.gridEndBehavior ?? "fill") === "fadeOut" ? "secondary" : "outline"}
                        size="sm"
                        className="h-6 px-2 text-[10px]"
                        onClick={() => onGeneralConfigChange({ gridEndBehavior: "fadeOut" })}
                      >
                        Fade Out
                      </Button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <Label>Loop</Label>
                    <Button
                      variant={(generalConfig.gridLoop ?? true) ? "secondary" : "outline"}
                      size="sm"
                      className="h-7"
                      onClick={() => onGeneralConfigChange({ gridLoop: !(generalConfig.gridLoop ?? true) })}
                    >
                      {(generalConfig.gridLoop ?? true) ? "On" : "Off"}
                    </Button>
                  </div>

                </>
              )}
            </div>
          </TabsContent>

        </Tabs>
      </div>
    </div>
  );
};
