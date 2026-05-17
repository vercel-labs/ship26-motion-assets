"use client";

import React, { useState } from "react";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import type { DevConfig, RevealConfig, RevealWipeMode, RevealEasing, GridBackgroundConfig } from "@/types";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";

interface DevPanelProps {
  devConfig: DevConfig;
  onDevConfigChange: (config: Partial<DevConfig>) => void;
}

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex flex-col gap-1.5">
    <Label className="text-xs">{label}</Label>
    {children}
  </div>
);

const NumInput: React.FC<{ label: string; value: number; onChange: (v: number) => void; step?: number }> = ({ label, value, onChange, step = 1 }) => (
  <div className="flex items-center justify-between gap-2">
    <Label className="text-xs shrink-0">{label}</Label>
    <input
      type="number"
      value={value}
      onChange={(e) => onChange(step < 1 ? parseFloat(e.target.value) || 0 : parseInt(e.target.value) || 0)}
      step={step}
      className="w-20 h-7 rounded-md border border-input bg-transparent px-2 text-xs font-mono text-right focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
    />
  </div>
);

export const DevPanel: React.FC<DevPanelProps> = ({
  devConfig,
  onDevConfigChange,
}) => {
  const rev = devConfig.reveal;
  const updateReveal = (patch: Partial<RevealConfig>) =>
    onDevConfigChange({ reveal: { ...rev, ...patch } });

  return (
    <div className="w-[280px] border-l border-dashed border-yellow-600/30 h-full overflow-y-auto bg-background">
      <div className="p-4 flex flex-col gap-4">
        <p className="text-[10px] font-mono uppercase tracking-widest text-yellow-500">
          Dev Parameters
        </p>
        <Tabs defaultValue="params">
          <TabsList className="w-full">
            <TabsTrigger value="params" className="flex-1">Params</TabsTrigger>
            <TabsTrigger value="reveal" className="flex-1">Reveal</TabsTrigger>
            <TabsTrigger value="grid" className="flex-1">Grid</TabsTrigger>
          </TabsList>

          <TabsContent value="params">
            <div className="flex flex-col gap-3">
              <NumInput label="Text Anim Duration (f)" value={devConfig.textAnimationDuration} onChange={(v) => onDevConfigChange({ textAnimationDuration: v })} />
              <div className="flex items-center justify-between">
                <Label className="text-xs">Text Scramble</Label>
                <Button
                  variant={devConfig.textScramble ? "secondary" : "outline"}
                  size="sm"
                  className="h-6 text-[10px]"
                  onClick={() => onDevConfigChange({ textScramble: !devConfig.textScramble })}
                >
                  {devConfig.textScramble ? "On" : "Off"}
                </Button>
              </div>
              {devConfig.textScramble && (
                <>
                  <NumInput label="Scramble Duration (f)" value={devConfig.textScrambleDuration} onChange={(v) => onDevConfigChange({ textScrambleDuration: v })} />
                  <NumInput label="Scramble Step (f)" value={devConfig.textScrambleStep} onChange={(v) => onDevConfigChange({ textScrambleStep: Math.max(1, v) })} />
                  <NumInput label="Symbol %" value={devConfig.textScrambleSymbolPct} onChange={(v) => onDevConfigChange({ textScrambleSymbolPct: v })} />
                </>
              )}
              <NumInput label="Posterize (f)" value={devConfig.posterizeFrames} onChange={(v) => onDevConfigChange({ posterizeFrames: Math.max(1, v) })} />
              <NumInput label="End Padding (f)" value={devConfig.endPadding} onChange={(v) => onDevConfigChange({ endPadding: Math.max(0, v) })} />
              <NumInput label="Screen Gap (f)" value={devConfig.screenGap} onChange={(v) => onDevConfigChange({ screenGap: v })} />
            </div>
          </TabsContent>

          <TabsContent value="reveal">
            <div className="flex flex-col gap-3">
              {/* Enable toggle */}
              <div className="flex items-center justify-between">
                <Label>Pixel Reveal</Label>
                <Button
                  variant={rev.enabled ? "secondary" : "outline"}
                  size="sm"
                  className="h-7"
                  onClick={() => updateReveal({ enabled: !rev.enabled })}
                >
                  {rev.enabled ? "On" : "Off"}
                </Button>
              </div>

              {rev.enabled && (
                <div className="flex flex-col gap-3 pl-2 border-l border-border">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs">Wipe Mode</Label>
                    <div className="flex gap-1">
                      {(["linear", "random", "noise"] as RevealWipeMode[]).map((m) => (
                        <Button key={m} variant={rev.wipeMode === m ? "default" : "outline"} size="sm" className="h-6 px-2 text-[10px]" onClick={() => updateReveal({ wipeMode: m })}>
                          {m.charAt(0).toUpperCase() + m.slice(1)}
                        </Button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-xs shrink-0">Easing</Label>
                    <Select value={rev.easing ?? "ease-in-out"} onValueChange={(v) => updateReveal({ easing: v as RevealEasing })}>
                      <SelectTrigger className="h-6 w-32 text-[10px]"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="linear">Linear</SelectItem>
                        <SelectItem value="ease-in">Ease In</SelectItem>
                        <SelectItem value="ease-out">Ease Out</SelectItem>
                        <SelectItem value="ease-in-out">Ease In-Out</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <NumInput label="Duration (f)" value={rev.durationInFrames} onChange={(v) => updateReveal({ durationInFrames: v })} />
                  <NumInput label="Min Block" value={rev.minBlockSize} onChange={(v) => updateReveal({ minBlockSize: v })} />
                  <NumInput label="Max Block" value={rev.maxBlockSize} onChange={(v) => updateReveal({ maxBlockSize: v })} />
                  <NumInput label="Sensitivity Min" value={rev.sensitivityMin} onChange={(v) => updateReveal({ sensitivityMin: v })} />
                  <NumInput label="Sensitivity Max" value={rev.sensitivityMax} onChange={(v) => updateReveal({ sensitivityMax: v })} />
                  <NumInput label="Overlap %" value={rev.overlapPercent} onChange={(v) => updateReveal({ overlapPercent: v })} />
                  <NumInput label="Soft Zone" value={rev.softZone} onChange={(v) => updateReveal({ softZone: v })} />
                  <NumInput label="Wave Gap" value={rev.waveGap} onChange={(v) => updateReveal({ waveGap: v })} />
                  <div className="flex items-center justify-between">
                    <Label className="text-xs">Stroke</Label>
                    <Button variant={rev.strokeEnabled ? "secondary" : "outline"} size="sm" className="h-6 text-[10px]" onClick={() => updateReveal({ strokeEnabled: !rev.strokeEnabled })}>
                      {rev.strokeEnabled ? "On" : "Off"}
                    </Button>
                  </div>
                  {rev.strokeEnabled && (
                    <>
                      <Field label="Stroke Color">
                        <input type="color" value={rev.strokeColor} onChange={(e) => updateReveal({ strokeColor: e.target.value })} className="h-7 w-full cursor-pointer rounded border border-input bg-transparent" />
                      </Field>
                      <NumInput label="Stroke Large" value={rev.strokeWidthLarge} onChange={(v) => updateReveal({ strokeWidthLarge: v })} step={0.05} />
                      <NumInput label="Stroke Small" value={rev.strokeWidthSmall} onChange={(v) => updateReveal({ strokeWidthSmall: v })} step={0.05} />
                    </>
                  )}
                  <div className="flex items-center justify-between">
                    <Label className="text-xs">Border</Label>
                    <Button variant={rev.borderEnabled ? "secondary" : "outline"} size="sm" className="h-6 text-[10px]" onClick={() => updateReveal({ borderEnabled: !rev.borderEnabled })}>
                      {rev.borderEnabled ? "On" : "Off"}
                    </Button>
                  </div>
                  {rev.borderEnabled && (
                    <NumInput label="Inset (px)" value={rev.borderInset} onChange={(v) => updateReveal({ borderInset: v })} step={0.5} />
                  )}
                  <NumInput label="Noise Seed" value={rev.noiseSeed} onChange={(v) => updateReveal({ noiseSeed: v })} />
                  <NumInput label="BG Cutoff" value={rev.bgCutoff} onChange={(v) => updateReveal({ bgCutoff: v })} />
                </div>
              )}
            </div>
          </TabsContent>

          <TabsContent value="grid">
            <GridTab grid={devConfig.gridBackground} updateGrid={(patch) => onDevConfigChange({ gridBackground: { ...devConfig.gridBackground, ...patch } })} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};

const Fold: React.FC<{ label: string; defaultOpen?: boolean; children: React.ReactNode }> = ({ label, defaultOpen = false, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="flex flex-col gap-2">
      <button
        className="flex items-center gap-1 text-[10px] font-mono uppercase tracking-widest text-muted-foreground hover:text-foreground transition-colors cursor-pointer w-full text-left"
        onClick={() => setOpen(!open)}
      >
        <span className="w-3">{open ? "▾" : "▸"}</span>
        {label}
      </button>
      {open && <div className="flex flex-col gap-2 pl-3">{children}</div>}
    </div>
  );
};

const GridTab: React.FC<{
  grid: GridBackgroundConfig;
  updateGrid: (patch: Partial<GridBackgroundConfig>) => void;
}> = ({ grid, updateGrid }) => (
  <div className="flex flex-col gap-3">
    <div className="flex items-center justify-between">
      <Label>Grid Background</Label>
      <Button
        variant={grid.enabled ? "secondary" : "outline"}
        size="sm"
        className="h-7"
        onClick={() => updateGrid({ enabled: !grid.enabled })}
      >
        {grid.enabled ? "On" : "Off"}
      </Button>
    </div>

    {grid.enabled && (
      <div className="flex flex-col gap-3">
        <NumInput label="Grid Size" value={grid.gridSize} onChange={(v) => updateGrid({ gridSize: v })} />
        <NumInput label="Gutter %" value={grid.gutterPct} onChange={(v) => updateGrid({ gutterPct: v })} />
        <NumInput label="Border (px)" value={grid.borderSize} onChange={(v) => updateGrid({ borderSize: v })} />
        <NumInput label="Chars/Cell" value={grid.charsPerCell} onChange={(v) => updateGrid({ charsPerCell: v })} />
        <NumInput label="Weight" value={grid.charWeight} onChange={(v) => updateGrid({ charWeight: v })} step={100} />

        <Fold label="Square Symbols">
          <NumInput label="Symbol %" value={grid.squareSymbolPct} onChange={(v) => updateGrid({ squareSymbolPct: v })} />
          <NumInput label="Symbol Size" value={grid.squareSymbolSize} onChange={(v) => updateGrid({ squareSymbolSize: v })} />
        </Fold>

        <Fold label="Symbol Flicker">
          <div className="flex items-center justify-between">
            <Label className="text-xs">Flicker</Label>
            <Button variant={grid.flickerEnabled ? "secondary" : "outline"} size="sm" className="h-6 text-[10px]" onClick={() => updateGrid({ flickerEnabled: !grid.flickerEnabled })}>
              {grid.flickerEnabled ? "On" : "Off"}
            </Button>
          </div>
          {grid.flickerEnabled && (
            <>
              <div className="flex items-center justify-between">
                <Label className="text-xs">Mode</Label>
                <div className="flex gap-1">
                  {(["noise", "phase"] as const).map((m) => (
                    <Button key={m} variant={grid.flickerMode === m ? "default" : "outline"} size="sm" className="h-6 px-2 text-[10px]" onClick={() => updateGrid({ flickerMode: m })}>
                      {m.charAt(0).toUpperCase() + m.slice(1)}
                    </Button>
                  ))}
                </div>
              </div>
              {grid.flickerMode === "noise" && (
                <>
                  <NumInput label="Scale" value={grid.flickerNoiseScale} onChange={(v) => updateGrid({ flickerNoiseScale: v })} step={0.01} />
                  <NumInput label="Speed" value={grid.flickerNoiseSpeed} onChange={(v) => updateGrid({ flickerNoiseSpeed: v })} step={0.1} />
                  <NumInput label="Threshold %" value={grid.flickerNoiseThreshold} onChange={(v) => updateGrid({ flickerNoiseThreshold: v })} />
                </>
              )}
              {grid.flickerMode === "phase" && (
                <>
                  <NumInput label="Speed" value={grid.flickerPhaseSpeed} onChange={(v) => updateGrid({ flickerPhaseSpeed: v })} step={0.1} />
                  <NumInput label="Spread" value={grid.flickerPhaseSpread} onChange={(v) => updateGrid({ flickerPhaseSpread: v })} />
                  <NumInput label="Angle" value={grid.flickerPhaseAngle} onChange={(v) => updateGrid({ flickerPhaseAngle: v })} />
                  <NumInput label="Turbulence %" value={grid.flickerPhaseTurbulence} onChange={(v) => updateGrid({ flickerPhaseTurbulence: v })} />
                  <NumInput label="Duty Cycle %" value={grid.flickerDutyCycle} onChange={(v) => updateGrid({ flickerDutyCycle: v })} />
                </>
              )}
              <NumInput label="Opacity %" value={grid.flickerOpacity} onChange={(v) => updateGrid({ flickerOpacity: v })} />
              <NumInput label="Softness %" value={grid.flickerSoftness} onChange={(v) => updateGrid({ flickerSoftness: v })} />
            </>
          )}
        </Fold>

        <NumInput label="Empty Cells %" value={grid.emptyPct} onChange={(v) => updateGrid({ emptyPct: v })} />
        <Fold label="Empty Per Type">
          <NumInput label="Big Squares %" value={grid.emptyPctBigSquare ?? grid.emptyPct} onChange={(v) => updateGrid({ emptyPctBigSquare: v })} />
          <NumInput label="Small Squares %" value={grid.emptyPctSmallSquare ?? grid.emptyPct} onChange={(v) => updateGrid({ emptyPctSmallSquare: v })} />
          <NumInput label="Big Symbols %" value={grid.emptyPctBigSymbol ?? grid.emptyPct} onChange={(v) => updateGrid({ emptyPctBigSymbol: v })} />
          <NumInput label="Small Symbols %" value={grid.emptyPctSmallSymbol ?? grid.emptyPct} onChange={(v) => updateGrid({ emptyPctSmallSymbol: v })} />
        </Fold>
        <NumInput label="Symbol Lg" value={grid.symbolSizeLg} onChange={(v) => updateGrid({ symbolSizeLg: v })} />
        <NumInput label="Symbol Sm" value={grid.symbolSizeSm} onChange={(v) => updateGrid({ symbolSizeSm: v })} />

        <Fold label="Subdivision">
          <NumInput label="8×8 → 4×4 %" value={grid.subdiv8to4} onChange={(v) => updateGrid({ subdiv8to4: v })} />
          <NumInput label="4×4 → 2×2 %" value={grid.subdiv4to2} onChange={(v) => updateGrid({ subdiv4to2: v })} />
          <NumInput label="2×2 → 1×1 %" value={grid.subdiv2to1} onChange={(v) => updateGrid({ subdiv2to1: v })} />
        </Fold>

        <Fold label="Logo">
          <div className="flex items-center justify-between">
            <Label className="text-xs">Size</Label>
            <div className="flex gap-1">
              {(["1x", "2x"] as const).map((s) => (
                <Button key={s} variant={grid.logoSize === s ? "default" : "outline"} size="sm" className="h-6 px-2 text-[10px]" onClick={() => updateGrid({ logoSize: s })}>
                  {s === "1x" ? "1x (8)" : "2x (16)"}
                </Button>
              ))}
            </div>
          </div>
          <NumInput label="Icon Scale %" value={grid.logoScale} onChange={(v) => updateGrid({ logoScale: v })} />
          <NumInput label="Row" value={grid.logoRow} onChange={(v) => updateGrid({ logoRow: v })} />
          <NumInput label="Col" value={grid.logoCol} onChange={(v) => updateGrid({ logoCol: v })} />
          {grid.logoRow >= 0 && (
            <Button variant="outline" size="sm" className="h-7 text-[10px]" onClick={() => updateGrid({ logoRow: -1, logoCol: -1 })}>
              Remove Logo
            </Button>
          )}
        </Fold>

        <Fold label="Content Exclusion">
          <div className="flex items-center justify-between">
            <Label className="text-xs">Exclusion</Label>
            <Button variant={grid.contentExclusionEnabled ? "secondary" : "outline"} size="sm" className="h-6 text-[10px]" onClick={() => updateGrid({ contentExclusionEnabled: !grid.contentExclusionEnabled })}>
              {grid.contentExclusionEnabled ? "On" : "Off"}
            </Button>
          </div>
          {grid.contentExclusionEnabled && (
            <>
              <div className="flex items-center justify-between">
                <Label className="text-xs">Mode</Label>
                <div className="flex gap-1">
                  {(["auto", "mask"] as const).map((m) => (
                    <Button key={m} variant={grid.exclusionMode === m ? "default" : "outline"} size="sm" className="h-6 px-2 text-[10px]" onClick={() => updateGrid({ exclusionMode: m })}>
                      {m === "auto" ? "Auto" : "Mask"}
                    </Button>
                  ))}
                </div>
              </div>
              <NumInput label="Falloff (cells)" value={grid.exclusionFalloff} onChange={(v) => updateGrid({ exclusionFalloff: v })} />
              {grid.exclusionMode === "auto" && (
                <>
                  <NumInput label="Padding (cells)" value={grid.exclusionPadding} onChange={(v) => updateGrid({ exclusionPadding: v })} />
                  <NumInput label="Anticipation (f)" value={grid.exclusionAnticipation} onChange={(v) => updateGrid({ exclusionAnticipation: v })} />
                </>
              )}
              {grid.exclusionMode === "mask" && (
                <p className="text-[10px] text-muted-foreground font-mono">
                  Paint on the preview to define exclusion zones. Left-click to paint, right-click to erase.
                </p>
              )}
            </>
          )}
        </Fold>

        <NumInput label="Speed Lg (ms)" value={grid.speedLarge} onChange={(v) => updateGrid({ speedLarge: v })} />
        <NumInput label="Speed Sm (ms)" value={grid.speedSmall} onChange={(v) => updateGrid({ speedSmall: v })} />
        <NumInput label="Speed Var %" value={grid.speedVariation} onChange={(v) => updateGrid({ speedVariation: v })} />
        <NumInput label="Move Rate (ms)" value={grid.moveInterval} onChange={(v) => updateGrid({ moveInterval: v })} />
        <NumInput label="Rate Var %" value={grid.moveVariation} onChange={(v) => updateGrid({ moveVariation: v })} />
        <NumInput label="Small Extra" value={grid.smallMoveCount} onChange={(v) => updateGrid({ smallMoveCount: v })} />
        <NumInput label="Leash" value={grid.symbolLeash} onChange={(v) => updateGrid({ symbolLeash: v })} />
        <NumInput label="Teleport %" value={grid.teleportChance} onChange={(v) => updateGrid({ teleportChance: v })} />
        <NumInput label="Seed" value={grid.seed} onChange={(v) => updateGrid({ seed: v })} />
        <Button variant="outline" size="sm" className="h-7 text-[10px] w-full" onClick={() => updateGrid({ seed: Math.floor(Math.random() * 100000) })}>
          Regenerate
        </Button>
      </div>
    )}
  </div>
);
