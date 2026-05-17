import React, { useEffect, useRef, useMemo, useState } from "react";
import { useCurrentFrame, useVideoConfig, delayRender, continueRender, staticFile } from "remotion";
import type { GridBackgroundConfig, ExclusionSnapshot, ContentExclusionRect } from "@/types";
import { GridEngine } from "@/lib/grid-engine";
import type { GridConfig, AspectRatio, BezierTuple } from "@/lib/grid-engine";
import { analyzeContentMask, approxCellSize } from "@/lib/content-mask";

interface GridBackgroundProps {
  gridBackground: GridBackgroundConfig;
  exclusionTimeline?: ExclusionSnapshot[];
  posterizeFrames?: number;
}

function deriveAspectRatio(width: number, height: number): AspectRatio {
  const ratio = width / height;
  if (ratio > 1.2) return "landscape";
  if (ratio < 0.8) return "portrait";
  return "square";
}

function buildFullConfig(
  bg: GridBackgroundConfig,
  width: number,
  height: number,
  loopDuration: number,
): GridConfig {
  return {
    gridSize: bg.gridSize,
    gutterPct: bg.gutterPct,
    emptyPct: bg.emptyPct,
    emptyPctBigSquare: bg.emptyPctBigSquare ?? bg.emptyPct,
    emptyPctSmallSquare: bg.emptyPctSmallSquare ?? bg.emptyPct,
    emptyPctBigSymbol: bg.emptyPctBigSymbol ?? bg.emptyPct,
    emptyPctSmallSymbol: bg.emptyPctSmallSymbol ?? bg.emptyPct,
    borderSize: bg.borderSize,
    subdiv8to4: bg.subdiv8to4,
    subdiv4to2: bg.subdiv4to2,
    subdiv2to1: bg.subdiv2to1,
    speedLarge: bg.speedLarge,
    speedSmall: bg.speedSmall,
    speedVariation: bg.speedVariation,
    moveInterval: bg.moveInterval,
    moveVariation: bg.moveVariation,
    smallMoveCount: bg.smallMoveCount,
    charsPerCell: bg.charsPerCell,
    charWeight: bg.charWeight,
    symbolSizeLg: bg.symbolSizeLg,
    symbolSizeSm: bg.symbolSizeSm,
    squareSymbolPct: bg.squareSymbolPct,
    squareSymbolSize: bg.squareSymbolSize,
    teleportChance: bg.teleportChance,
    symbolLeash: bg.symbolLeash,
    easing: bg.easing as BezierTuple,
    flickerEnabled: bg.flickerEnabled,
    flickerMode: bg.flickerMode,
    flickerOpacity: bg.flickerOpacity,
    flickerSoftness: bg.flickerSoftness,
    flickerNoiseScale: bg.flickerNoiseScale,
    flickerNoiseSpeed: bg.flickerNoiseSpeed,
    flickerNoiseThreshold: bg.flickerNoiseThreshold,
    flickerPhaseSpeed: bg.flickerPhaseSpeed,
    flickerPhaseSpread: bg.flickerPhaseSpread,
    flickerPhaseAngle: bg.flickerPhaseAngle,
    flickerPhaseTurbulence: bg.flickerPhaseTurbulence,
    flickerDutyCycle: bg.flickerDutyCycle,
    seed: bg.seed,
    aspectRatio: deriveAspectRatio(width, height),
    paused: false,
    loopMode: bg.loop !== false,
    loopDuration,
    mouseMode: false,
    attractRadius: 0,
    attractStrength: 0,
    dissolveSpread: 0,
    exclusionFalloff: bg.exclusionFalloff ?? 3,
    brushSize: bg.exclusionPadding ?? 1,
    logoSize: bg.logoSize,
    logoScale: bg.logoScale,
    logoRow: bg.logoRow,
    logoCol: bg.logoCol,
    color: bg.gridColor ?? '#cccccc',
    overflow: bg.overflow ?? 15,
  };
}

export const GridBackground: React.FC<GridBackgroundProps> = ({
  gridBackground,
  exclusionTimeline,
  posterizeFrames = 1,
}) => {
  const rawFrame = useCurrentFrame();
  // Posterize: quantize frame to step intervals for a stop-motion look
  const frame = posterizeFrames > 1 ? Math.floor(rawFrame / posterizeFrames) * posterizeFrames : rawFrame;
  const { width, height, fps, durationInFrames } = useVideoConfig();
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GridEngine | null>(null);
  const lastFrameRef = useRef(-1);
  const [handle] = useState(() => delayRender("Waiting for grid canvas"));
  const readyRef = useRef(false);
  const lastSnapshotIdxRef = useRef(-1);

  // Media brightness analysis
  const [analysisHandle] = useState(() =>
    exclusionTimeline?.some(s => s.rects.some(r => r.mediaSrc))
      ? delayRender("Analyzing media for grid exclusion")
      : null
  );
  const mediaMasksRef = useRef<Map<string, boolean[][]>>(new Map());
  const analysisCompleteRef = useRef(!analysisHandle);

  const loopDuration = (durationInFrames - 1) / fps;

  // Structural hash: only fields that require a full engine rebuild
  const structuralHash = useMemo(
    () => `${gridBackground.gridSize}|${gridBackground.seed}|${gridBackground.subdiv8to4}|${gridBackground.subdiv4to2}|${gridBackground.subdiv2to1}|${gridBackground.emptyPct}|${gridBackground.logoRow}|${gridBackground.logoCol}|${gridBackground.logoSize}|${width}|${height}`,
    [gridBackground.gridSize, gridBackground.seed, gridBackground.subdiv8to4, gridBackground.subdiv4to2, gridBackground.subdiv2to1, gridBackground.emptyPct, gridBackground.logoRow, gridBackground.logoCol, gridBackground.logoSize, width, height]
  );
  const structuralHashRef = useRef("");

  // Full config for initial creation and hot updates
  const fullConfig = useMemo(
    () => buildFullConfig(gridBackground, width, height, loopDuration),
    [gridBackground, width, height, loopDuration]
  );
  const prevConfigRef = useRef(fullConfig);

  // Async-analyze media brightness for content-aware exclusion
  useEffect(() => {
    if (!analysisHandle || !exclusionTimeline) return;
    const cellSz = approxCellSize(width, height, gridBackground.gridSize, gridBackground.gutterPct);

    // Collect all unique mediaSrc entries
    const mediaSrcs = new Set<string>();
    const mediaDimensions = new Map<string, { widthPx: number; heightPx: number }>();
    for (const snap of exclusionTimeline) {
      for (const rect of snap.rects) {
        if (rect.mediaSrc && !mediaSrcs.has(rect.mediaSrc)) {
          mediaSrcs.add(rect.mediaSrc);
          mediaDimensions.set(rect.mediaSrc, { widthPx: rect.widthPx, heightPx: rect.heightPx });
        }
      }
    }

    if (mediaSrcs.size === 0) {
      analysisCompleteRef.current = true;
      continueRender(analysisHandle);
      return;
    }

    Promise.all(
      Array.from(mediaSrcs).map(async (src) => {
        const dims = mediaDimensions.get(src)!;
        const sampleCols = Math.max(4, Math.ceil(dims.widthPx / cellSz));
        const sampleRows = Math.max(4, Math.ceil(dims.heightPx / cellSz));
        const resolvedSrc = src.startsWith("http") ? src : staticFile(src);
        try {
          const mask = await analyzeContentMask(resolvedSrc, sampleCols, sampleRows, 30);
          mediaMasksRef.current.set(src, mask);
        } catch (e) {
          console.warn("Content mask analysis failed for", src, e);
        }
      })
    ).then(() => {
      analysisCompleteRef.current = true;
      continueRender(analysisHandle);
    });
  }, []); // Run once on mount

  // Init engine on mount or structural config change; hot-update for visual changes
  if (canvas && (structuralHash !== structuralHashRef.current || !engineRef.current)) {
    // Full rebuild needed
    if (engineRef.current) engineRef.current.stop();
    const engine = new GridEngine(canvas, fullConfig, { interactive: false });
    engine.setSize(width, height, 1);
    engine.resetGrid();
    engine.startLoop();
    engineRef.current = engine;
    lastFrameRef.current = -1;
    lastSnapshotIdxRef.current = -1;
    structuralHashRef.current = structuralHash;
    prevConfigRef.current = fullConfig;
  } else if (canvas && engineRef.current && fullConfig !== prevConfigRef.current) {
    // Hot-update: only apply the diff (color, overflow, speed, easing, etc.)
    const prev = prevConfigRef.current;
    const diff: Partial<typeof fullConfig> = {};
    for (const k of Object.keys(fullConfig) as (keyof typeof fullConfig)[]) {
      if (fullConfig[k] !== prev[k]) {
        (diff as Record<string, unknown>)[k] = fullConfig[k];
      }
    }
    if (Object.keys(diff).length > 0) {
      engineRef.current.updateConfig(diff);
    }
    prevConfigRef.current = fullConfig;
  }

  // Helper: apply mask exclusion for a given frame (instant, no stagger)
  const applyMaskForFrame = (f: number, eng: GridEngine, useStagger: boolean) => {
    if (!analysisCompleteRef.current || !exclusionTimeline || exclusionTimeline.length === 0) return;
    let snapshotIdx = -1;
    for (let i = 0; i < exclusionTimeline.length; i++) {
      const snap = exclusionTimeline[i];
      if (f >= snap.fromFrame && f < snap.toFrame) { snapshotIdx = i; break; }
    }
    if (snapshotIdx === lastSnapshotIdxRef.current) return;
    lastSnapshotIdxRef.current = snapshotIdx;
    const snap = snapshotIdx >= 0 ? exclusionTimeline[snapshotIdx] : null;
    const transitionFrames = snap?.staggerFrames ?? gridBackground.maskTransitionDuration ?? 15;
    eng.setStaggerDuration(useStagger ? (transitionFrames / fps) * 1000 : 0);
    if (snap) {
      if (snap.rawMask) {
        eng.setRawMask(snap.rawMask, gridBackground.maskExpansion ?? 0);
      } else {
        const rects = snap.rects.map(rect => {
          if (rect.mediaSrc && mediaMasksRef.current.has(rect.mediaSrc)) {
            return { ...rect, mask: mediaMasksRef.current.get(rect.mediaSrc)! };
          }
          return rect;
        });
        eng.setContentExclusions(rects);
      }
    } else {
      eng.setContentExclusions([]);
    }
  };

  // Handle seek/loop resets and frame rendering
  const engine = engineRef.current;
  if (engine && canvas) {
    const timeMs = (frame / fps) * 1000;

    if (frame <= lastFrameRef.current && frame === 0) {
      // Player looped back to start
      engine.resetLoop();
      lastSnapshotIdxRef.current = -1;
      applyMaskForFrame(0, engine, false);
      engine.renderFrame(0);
      lastFrameRef.current = 0;
    } else if (frame < lastFrameRef.current) {
      // Backward seek — replay from 0 with mask transitions applied at correct boundaries
      engine.resetLoop();
      lastSnapshotIdxRef.current = -1;
      for (let f = 0; f <= frame; f++) {
        applyMaskForFrame(f, engine, false);
        engine.renderFrame((f / fps) * 1000);
      }
      lastFrameRef.current = frame;
    } else {
      // Forward — apply mask (with stagger for normal playback, instant if scrubbing or first frame)
      const isFirstFrame = lastFrameRef.current === -1;
      const isScrubbing = frame > lastFrameRef.current + 1;
      applyMaskForFrame(frame, engine, !isScrubbing && !isFirstFrame);
      engine.renderFrame(timeMs);
      lastFrameRef.current = frame;
    }

    // Signal Remotion that the frame is ready to capture
    if (!readyRef.current) {
      readyRef.current = true;
      continueRender(handle);
    }
  }

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (engineRef.current) {
        engineRef.current.stop();
        engineRef.current = null;
      }
    };
  }, []);

  return (
    <canvas
      ref={setCanvas}
      width={width}
      height={height}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width: "100%",
        height: "100%",
      }}
    />
  );
};
