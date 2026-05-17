import React, { useMemo } from "react";
import { AbsoluteFill, Sequence, useVideoConfig, useCurrentFrame, interpolate, Img, staticFile } from "remotion";
import type { SocialPromoProps } from "./schemas";
import type { TextBox, ImageElement, PngSequenceElement as PngSequenceElementType, SvgElement as SvgElementType, RevealConfig, ImageRevealConfig, GridBackgroundConfig, Screen, ContentExclusionRect, ExclusionSnapshot } from "@/types";
import { resolveTextAnchor, getAnchorOffsetFractions, getAnchorTranslate } from "@/types";
import { estimateTextBoxSize } from "@/lib/text-metrics";
import { computeScreenLayout } from "@/lib/screen-layout";
import type { ScriptElement } from "@/lib/script-commands";
import type { ModuleElement } from "@/types";
import { getModuleById } from "@/lib/module-registry";
import { AnimatedText } from "../elements/AnimatedText";
import { ImageReveal } from "../elements/ImageReveal";
import { PngSequence } from "../elements/PngSequence";
import { GridBackground } from "../elements/GridBackground";
import { ScriptedElement } from "../elements/ScriptedElement";
import { SvgReveal } from "../elements/SvgReveal";
import { loadProjectFonts } from "@/lib/fonts";

loadProjectFonts();

function computeContentRects(
  screen: Screen,
  width: number,
  height: number,
): ContentExclusionRect[] {
  const rects: ContentExclusionRect[] = [];
  const minDim = Math.min(width, height);

  // Images — include mediaSrc for brightness analysis
  for (const img of screen.images ?? []) {
    const size = (img.scalePercent / 100) * minDim;
    const cx = (img.xPercent / 100) * width;
    const cy = (img.yPercent / 100) * height;
    rects.push({ xPx: cx - size / 2, yPx: cy - size / 2, widthPx: size, heightPx: size, mediaSrc: img.src });
  }

  // PNG sequences — use middle frame for static exclusion analysis
  for (const ps of screen.pngSequences ?? []) {
    const size = (ps.scalePercent / 100) * minDim;
    const cx = (ps.xPercent / 100) * width;
    const cy = (ps.yPercent / 100) * height;
    const midFrame = ps.startFrame + Math.floor(ps.frameCount / 2);
    const mediaSrc = `${ps.folder}/${ps.filePrefix}${midFrame}.png`;
    rects.push({ xPx: cx - size / 2, yPx: cy - size / 2, widthPx: size, heightPx: size, mediaSrc });
  }

  // SVGs — include mediaSrc for brightness analysis
  for (const svg of screen.svgs ?? []) {
    const size = (svg.scalePercent / 100) * minDim;
    const cx = (svg.xPercent / 100) * width;
    const cy = (svg.yPercent / 100) * height;
    rects.push({ xPx: cx - size / 2, yPx: cy - size / 2, widthPx: size, heightPx: size, mediaSrc: svg.src });
  }

  // Modules — opaque exclusion rect based on position/scale
  for (const mod of screen.modules ?? []) {
    const size = (mod.scalePercent / 100) * minDim;
    const cx = (mod.xPercent / 100) * width;
    const cy = (mod.yPercent / 100) * height;
    rects.push({ xPx: cx - size / 2, yPx: cy - size / 2, widthPx: size, heightPx: size });
  }

  // TextBoxes — estimate bounding box from font metrics
  for (const tb of screen.textBoxes) {
    const { width: textWidth, height: textHeight } = estimateTextBoxSize(tb);
    const cx = (tb.xPercent / 100) * width;
    const cy = (tb.yPercent / 100) * height;

    const { x: ax, y: ay } = getAnchorOffsetFractions(resolveTextAnchor(tb));
    const xPx = cx + ax * textWidth;
    const yPx = cy + ay * textHeight;

    rects.push({ xPx, yPx, widthPx: textWidth, heightPx: textHeight });
  }

  return rects;
}

function computeExclusionTimeline(
  screens: Screen[],
  screenGap: number,
  width: number,
  height: number,
  anticipationFrames: number,
): ExclusionSnapshot[] {
  if (!screens.length) return [];

  const { screenStarts } = computeScreenLayout(screens, screenGap);

  // Compute content rects per screen
  const screenRects = screens.map(s => computeContentRects(s, width, height));

  const snapshots: ExclusionSnapshot[] = [];

  for (let i = 0; i < screens.length; i++) {
    const from = screenStarts[i];
    const to = from + screens[i].durationInFrames;
    const currentRects = screenRects[i];
    const nextRects = i < screens.length - 1 ? screenRects[i + 1] : [];
    const hasAnticipation = anticipationFrames > 0 && nextRects.length > 0;

    if (hasAnticipation) {
      const splitFrame = to - anticipationFrames;
      // Normal phase: just current screen's rects
      if (splitFrame > from) {
        snapshots.push({ fromFrame: from, toFrame: splitFrame, rects: currentRects });
      }
      // Anticipation phase: current + next screen's rects merged
      snapshots.push({ fromFrame: Math.max(from, splitFrame), toFrame: to, rects: [...currentRects, ...nextRects] });
    } else {
      snapshots.push({ fromFrame: from, toFrame: to, rects: currentRects });
    }
  }

  return snapshots;
}

function getTransformOrigin(justification: string): string {
  switch (justification) {
    case "left": return "0% 50%";
    case "right": return "100% 50%";
    default: return "50% 50%";
  }
}

function getTextBoxTranslate(tb: TextBox): string {
  return getAnchorTranslate(resolveTextAnchor(tb));
}

/**
 * Element-wise OR of two grid masks. Treats undefined/missing cells as 0
 * (not excluded). The result has rows/cols equal to the larger of the two
 * inputs along each axis. Returns undefined when both inputs are undefined.
 */
function unionMasks(a?: number[][], b?: number[][]): number[][] | undefined {
  if (!a && !b) return undefined;
  if (!a) return b;
  if (!b) return a;
  const rows = Math.max(a.length, b.length);
  let cols = 0;
  for (const row of a) cols = Math.max(cols, row.length);
  for (const row of b) cols = Math.max(cols, row.length);
  const result: number[][] = [];
  for (let r = 0; r < rows; r++) {
    const aRow = a[r];
    const bRow = b[r];
    const row: number[] = new Array(cols).fill(0);
    for (let c = 0; c < cols; c++) {
      const va = aRow?.[c] ?? 0;
      const vb = bRow?.[c] ?? 0;
      row[c] = va || vb ? 1 : 0;
    }
    result.push(row);
  }
  return result;
}

function buildRevealConfig(
  base: RevealConfig,
  direction: "in" | "out",
  delayInFrames: number,
): ImageRevealConfig {
  return {
    ...base,
    direction,
    delayInFrames,
  };
}

const TitleCard: React.FC<{
  textBoxes: TextBox[];
  images: ImageElement[];
  pngSequences: PngSequenceElementType[];
  svgs: SvgElementType[];
  scripts?: ScriptElement[];
  modules?: ModuleElement[];
  durationInFrames: number;
  textAnimationDuration: number;
  textScramble?: boolean;
  textScrambleDuration?: number;
  textScrambleSymbolPct?: number;
  textScrambleStep?: number;
  revealConfig?: RevealConfig;
  contentOrder?: string[];
  bleedFrames?: number;
  editorMode?: boolean;
}> = ({ textBoxes, images, pngSequences, svgs, scripts, modules, durationInFrames, textAnimationDuration, textScramble, textScrambleDuration, textScrambleSymbolPct, textScrambleStep, revealConfig, contentOrder, bleedFrames, editorMode }) => {
  const { width, height } = useVideoConfig();
  const localFrame = useCurrentFrame();
  const zMap = new Map((contentOrder ?? []).map((id, i) => [id, i + 1]));

  const inDelay = bleedFrames ?? 0;
  const outDelay = inDelay + durationInFrames - textAnimationDuration;

  return (
    <AbsoluteFill>
      {/* Images */}
      {images.map((img) => {
        if (img.hidden) return null;
        const leftPx = (img.xPercent / 100) * width;
        const topPx = (img.yPercent / 100) * height;
        const scale = img.scalePercent ?? (img as any).widthPercent ?? 30;
        const size = (scale / 100) * Math.min(width, height);
        const w = size;
        const h = size;
        const src = img.src.startsWith("http") ? img.src : staticFile(img.src);

        // Elliptical vignette mask with independent X/Y. Opt-in: only applies when a field is set.
        // ovalXPct/ovalYPct = sharp inner ellipse full diameter as % of wrapper width/height.
        // fadePct = transition band width in % of wrapper dimension.
        // The radial-gradient ellipse <X%> <Y%> uses CSS semi-axes (50% = touches mid-edge),
        // so user values are halved when fed to CSS. Inner stop is averaged across axes for
        // a single radial color-stop position; this introduces a small fade-thickness asymmetry
        // when ovalX != ovalY, which is visually acceptable.
        let maskStyle: React.CSSProperties = {};
        let ovalXPct = 0;
        let ovalYPct = 0;
        let atX = 50;
        let atY = 50;
        const fadeEnabled = img.fadeOvalSize !== undefined || img.fadeOvalSizeY !== undefined || img.fadeSize !== undefined || img.fadeOvalOffsetX !== undefined || img.fadeOvalOffsetY !== undefined;
        if (fadeEnabled) {
          ovalXPct = Math.max(0, Math.min(100, img.fadeOvalSize ?? 0));
          ovalYPct = Math.max(0, Math.min(100, img.fadeOvalSizeY ?? img.fadeOvalSize ?? 0));
          const fadePct = Math.max(0, Math.min(100, img.fadeSize ?? 0));
          const outerX = Math.min(100, ovalXPct + fadePct);
          const outerY = Math.min(100, ovalYPct + fadePct);
          const innerStopX = outerX > 0 ? (ovalXPct / outerX) * 100 : 100;
          const innerStopY = outerY > 0 ? (ovalYPct / outerY) * 100 : 100;
          const innerStop = (innerStopX + innerStopY) / 2;
          atX = 50 + Math.max(-100, Math.min(100, img.fadeOvalOffsetX ?? 0));
          atY = 50 + Math.max(-100, Math.min(100, img.fadeOvalOffsetY ?? 0));
          const mask = `radial-gradient(ellipse ${outerX / 2}% ${outerY / 2}% at ${atX}% ${atY}%, #fff 0%, #fff ${innerStop}%, transparent 100%)`;
          maskStyle = { WebkitMaskImage: mask, maskImage: mask };
        }
        // Blue guideline ring at the sharp ellipse boundary. Editor-only chrome:
        // shows when fadeOvalGuide is on AND the host is the editor viewport.
        // The Remotion Player preview and MP4 render never set editorMode.
        const showGuide = fadeEnabled && (img.fadeOvalGuide ?? true) && editorMode === true;
        const guide = showGuide ? (
          <div
            style={{
              position: "absolute",
              left: `${atX}%`,
              top: `${atY}%`,
              width: `${ovalXPct}%`,
              height: `${ovalYPct}%`,
              transform: "translate(-50%, -50%)",
              border: "2px dashed #4a9eff",
              borderRadius: "50%",
              pointerEvents: "none",
              boxSizing: "border-box",
            }}
          />
        ) : null;

        // Determine reveal per direction
        const wantsIn = revealConfig?.enabled && !img.revealInDisabled;
        const wantsOut = revealConfig?.enabled && !img.revealOutDisabled;

        if ((wantsIn || wantsOut) && revealConfig) {
          // IN at screen start, OUT at screen end. Duration is honored as-is —
          // if the user picks a value longer than the screen, the reveal simply
          // gets cut short when the next screen starts. ImageReveal's dispatch
          // gives IN priority during any IN/OUT overlap, so a long IN doesn't
          // corrupt the OUT phase.
          const revealDuration = img.revealDuration ?? revealConfig.durationInFrames;
          const wipeMode = img.wipeMode ?? revealConfig.wipeMode;

          const revealIn = wantsIn ? buildRevealConfig(
            { ...revealConfig, durationInFrames: revealDuration, wipeMode },
            "in",
            inDelay + (img.revealInDelay ?? 0),
          ) : undefined;
          const revealOut = wantsOut ? buildRevealConfig(
            { ...revealConfig, durationInFrames: revealDuration, wipeMode },
            "out",
            outDelay + (img.revealOutDelay ?? 0),
          ) : undefined;

          return (
            <div
              key={img.id}
              style={{
                position: "absolute",
                left: leftPx,
                top: topPx,
                width: w,
                height: h,
                transform: "translate(-50%, -50%)",
                zIndex: zMap.get(img.id) ?? 0,
                ...maskStyle,
              }}
            >
              <ImageReveal src={img.src} width={w} height={h} revealIn={revealIn} revealOut={revealOut} />
              {guide}
            </div>
          );
        }

        // No reveal: plain image
        return (
          <div
            key={img.id}
            style={{
              position: "absolute",
              left: leftPx,
              top: topPx,
              width: w,
              height: h,
              transform: "translate(-50%, -50%)",
              zIndex: zMap.get(img.id) ?? 0,
              ...maskStyle,
            }}
          >
            <Img src={src} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
            {guide}
          </div>
        );
      })}

      {/* PNG Sequences */}
      {pngSequences.map((ps) => {
        if (ps.hidden) return null;
        const visibleStart = inDelay + (ps.inOffset ?? 0);
        const visibleEnd = inDelay + durationInFrames - (ps.outOffset ?? 0);
        if (localFrame < visibleStart || localFrame >= visibleEnd) return null;
        const leftPx = (ps.xPercent / 100) * width;
        const topPx = (ps.yPercent / 100) * height;
        const scale = ps.scalePercent ?? 100;
        const size = (scale / 100) * Math.min(width, height);
        return (
          <div
            key={ps.id}
            style={{
              position: "absolute",
              left: leftPx,
              top: topPx,
              width: size,
              height: size,
              transform: "translate(-50%, -50%)",
              zIndex: zMap.get(ps.id) ?? 0,
            }}
          >
            <PngSequence element={ps} />
          </div>
        );
      })}

      {/* SVGs */}
      {svgs.map((svg) => {
        if (svg.hidden) return null;
        const leftPx = (svg.xPercent / 100) * width;
        const topPx = (svg.yPercent / 100) * height;
        const scale = svg.scalePercent ?? 30;
        const size = (scale / 100) * Math.min(width, height);
        const svgSrc = svg.src.startsWith("http") ? svg.src : staticFile(svg.src);

        const svgWantsIn = revealConfig?.enabled && !svg.revealInDisabled;
        const svgWantsOut = revealConfig?.enabled && !svg.revealOutDisabled;

        if ((svgWantsIn || svgWantsOut) && revealConfig) {
          const revealDuration = svg.revealDuration ?? revealConfig.durationInFrames;

          const revealIn = svgWantsIn ? buildRevealConfig(
            { ...revealConfig, durationInFrames: revealDuration },
            "in",
            inDelay + (svg.revealInDelay ?? 0),
          ) : undefined;
          const revealOut = svgWantsOut ? buildRevealConfig(
            { ...revealConfig, durationInFrames: revealDuration },
            "out",
            outDelay + (svg.revealOutDelay ?? 0),
          ) : undefined;

          return (
            <div
              key={svg.id}
              style={{
                position: "absolute",
                left: leftPx,
                top: topPx,
                width: size,
                height: size,
                transform: "translate(-50%, -50%)",
                zIndex: zMap.get(svg.id) ?? 0,
              }}
            >
              <ImageReveal src={svg.src} width={size} height={size} revealIn={revealIn} revealOut={revealOut} />
            </div>
          );
        }

        // SVG reveal animation (staggered shape reveal)
        if (svg.svgRevealDuration) {
          return (
            <div
              key={svg.id}
              style={{
                position: "absolute",
                left: leftPx,
                top: topPx,
                width: size,
                height: size,
                transform: "translate(-50%, -50%)",
                zIndex: zMap.get(svg.id) ?? 0,
              }}
            >
              <SvgReveal
                src={svg.src}
                duration={svg.svgRevealDuration}
                seed={42}
                inDelay={inDelay + (svg.svgRevealDelay ?? 0)}
                outDelay={outDelay + (svg.svgRevealOutDelay ?? 0)}
                outDuration={svg.svgRevealDuration}
                inDisabled={svg.svgRevealInDisabled}
                outDisabled={svg.svgRevealOutDisabled}
              />
            </div>
          );
        }

        return (
          <div
            key={svg.id}
            style={{
              position: "absolute",
              left: leftPx,
              top: topPx,
              width: size,
              height: size,
              transform: "translate(-50%, -50%)",
              zIndex: zMap.get(svg.id) ?? 0,
            }}
          >
            <Img src={svgSrc} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
          </div>
        );
      })}

      {/* Text boxes */}
      {textBoxes.map((tb) => {
        if (tb.hidden) return null;
        const leftPx = (tb.xPercent / 100) * width;
        const topPx = (tb.yPercent / 100) * height;
        return (
          <div
            key={tb.id}
            style={{
              position: "absolute",
              left: leftPx,
              top: topPx,
              transform: getTextBoxTranslate(tb),
              zIndex: zMap.get(tb.id) ?? 0,
            }}
          >
            <AnimatedText
              text={tb.content}
              animationType={tb.revealInDisabled && tb.revealOutDisabled ? "none" : (tb.animationType ?? "dissolve")}
              slideDirection={tb.slideDirection ?? "right"}
              delay={tb.revealInDisabled ? -9999 : inDelay + (tb.animationDelay ?? 0)}
              outDelay={tb.revealOutDisabled ? undefined : outDelay + (tb.animationOutDelay ?? 0)}
              duration={tb.animationDuration ?? textAnimationDuration}
              typewriterCursor={tb.typewriterCursor}
              scramble={textScramble}
              scrambleDuration={textScrambleDuration}
              scrambleSymbolPct={textScrambleSymbolPct}
              scrambleStep={textScrambleStep}
              style={{
                fontSize: tb.fontSize,
                fontWeight: tb.fontWeight,
                fontFamily: `'${tb.fontFamily}', monospace`,
                color: "#ffffff",
                letterSpacing: `${tb.letterSpacing}em`,
                textAlign: tb.justification,
                lineHeight: tb.lineHeight ?? 1.1,
                whiteSpace: "pre",
              }}
            />
          </div>
        );
      })}

      {/* Scripts */}
      {(scripts ?? []).map((script) => {
        if (script.hidden) return null;
        const leftPx = (script.xPercent / 100) * width;
        const topPx = (script.yPercent / 100) * height;
        const scale = script.scalePercent ?? 50;
        const size = (scale / 100) * Math.min(width, height);
        return (
          <div
            key={script.id}
            style={{
              position: "absolute",
              left: leftPx,
              top: topPx,
              width: size,
              height: size,
              transform: "translate(-50%, -50%)",
              zIndex: zMap.get(script.id) ?? 0,
            }}
          >
            <ScriptedElement element={script} />
          </div>
        );
      })}

      {/* Modules */}
      {(modules ?? []).map((mod) => {
        if (mod.hidden) return null;
        const def = getModuleById(mod.moduleId);
        if (!def) return null;
        const Component = def.component;
        const leftPx = (mod.xPercent / 100) * width;
        const topPx = (mod.yPercent / 100) * height;
        const scale = mod.scalePercent ?? 50;
        const size = (scale / 100) * Math.min(width, height);
        return (
          <div
            key={mod.id}
            style={{
              position: "absolute",
              left: leftPx,
              top: topPx,
              width: size,
              height: size,
              transform: "translate(-50%, -50%)",
              zIndex: zMap.get(mod.id) ?? 0,
            }}
          >
            <Component {...mod.props} />
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

export const SocialPromo: React.FC<SocialPromoProps> = ({
  screens,
  textAnimationDuration = 15,
  textScramble,
  textScrambleDuration = 10,
  textScrambleSymbolPct = 50,
  textScrambleStep = 2,
  posterizeFrames = 1,
  screenGap = 0,
  revealConfig,
  gridBackground,
  editorMode,
}) => {
  const { width, height, durationInFrames: totalDuration } = useVideoConfig();

  const { screenStarts, screenBleeds: screenBleed } = computeScreenLayout(screens, screenGap);

  const exclusionTimeline = useMemo(() => {
    if (!gridBackground?.enabled || !gridBackground?.contentExclusionEnabled) return undefined;

    const mode = gridBackground.exclusionMode ?? "auto";

    if (mode === "mask") {
      // Manual mask mode: use per-screen exclusionMask data with transitions
      // Animation starts and ends with full grid (no mask) for seamless looping
      const transitionDuration = gridBackground.maskTransitionDuration ?? 15;
      const transitionOverlap = (gridBackground.maskTransitionOverlap ?? 50) / 100;
      const snapshots: ExclusionSnapshot[] = [];
      const { screenStarts: maskScreenStarts } = computeScreenLayout(screens, screenGap);
      for (let i = 0; i < screens.length; i++) {
        const from = maskScreenStarts[i];
        const to = from + screens[i].durationInFrames;
        const isFirst = i === 0;
        const isLast = i === screens.length - 1;

        if (transitionDuration > 0) {
          let screenFrom = from;
          let screenTo = to;
          // When the intro adds a fully-hidden/fully-shown hold, the next snap
          // (the first content snap) is what triggers the reveal stagger. Size
          // that stagger to the intro hold's duration so the visible reveal-in
          // mirrors the END fade-out window.
          let postIntroStaggerFrames: number | undefined;

          const endBehavior = gridBackground.gridEndBehavior ?? "fill";
          const fadeInDur = gridBackground.gridFadeInDuration ?? transitionDuration;
          const fadeOutDur = gridBackground.gridFadeOutDuration ?? transitionDuration;

          // First screen: dissolve in from empty/full.
          // Approach: snap to the initial state instantly at composition frame
          // 0 (covers any bleed period before the screen's natural start),
          // then at frame 1 schedule the transition to the screen mask with
          // staggerFrames=fadeInDur. This makes Fade In directly equal the
          // fade-in animation duration in frames — independent of screen
          // duration. The fade-in is still bounded by `transitionStart` (when
          // the next-screen transition takes over), so very large values get
          // visibly clipped at that boundary instead of silently disappearing.
          if (isFirst && fadeInDur > 0) {
            const initialMask: number[][] | undefined =
              endBehavior === "fill"
                ? undefined // no mask = full grid visible
                : (() => {
                    const gridSize = gridBackground.gridSize ?? 20;
                    const cols = Math.ceil(width / gridSize) + 2 * (gridBackground.overflow ?? 15);
                    const rows = Math.ceil(height / gridSize) + 2 * (gridBackground.overflow ?? 15);
                    return Array.from({ length: rows }, () => Array(cols).fill(1) as number[]);
                  })();

            // Hold initial state from composition frame 0 through the bleed.
            // staggerFrames=0 → engine applies it instantly on first apply.
            snapshots.push({
              fromFrame: 0,
              toFrame: 1,
              rects: [],
              rawMask: initialMask,
              staggerFrames: 0,
            });

            screenFrom = 1;
            postIntroStaggerFrames = fadeInDur;
          }

          // Last screen: end with transition to no mask (fill) or keep mask (fadeOut)
          if (isLast) {
            if (endBehavior === "fill") {
              const outroStart = Math.max(screenFrom, Math.floor(to - fadeOutDur * (1 - transitionOverlap)));
              // Normal portion
              if (outroStart > screenFrom) {
                snapshots.push({
                  fromFrame: screenFrom,
                  toFrame: outroStart,
                  rects: [],
                  rawMask: screens[i].exclusionMask,
                  staggerFrames: postIntroStaggerFrames,
                });
              }
              // Outro: transition to no mask. Stagger sized to the snapshot
              // window so all cells finish revealing by the last frame in export.
              snapshots.push({
                fromFrame: outroStart,
                toFrame: to,
                rects: [],
                rawMask: undefined, // no mask = full grid
                staggerFrames: to - outroStart,
              });
            } else {
              // fadeOut: transition to fully excluded mask so cells disappear via stagger
              const outroStart = Math.max(screenFrom, Math.floor(to - fadeOutDur * (1 - transitionOverlap)));
              if (outroStart > screenFrom) {
                snapshots.push({
                  fromFrame: screenFrom,
                  toFrame: outroStart,
                  rects: [],
                  rawMask: screens[i].exclusionMask,
                  staggerFrames: postIntroStaggerFrames,
                });
              }
              // Build a fully-excluded mask (all 1s) to dissolve everything away.
              // Stagger sized to the snapshot window so all cells finish hiding
              // by the last frame in export.
              const gridSize = gridBackground.gridSize ?? 20;
              const cols = Math.ceil(width / gridSize) + 2 * (gridBackground.overflow ?? 15);
              const rows = Math.ceil(height / gridSize) + 2 * (gridBackground.overflow ?? 15);
              const fullMask = Array.from({ length: rows }, () => Array(cols).fill(1) as number[]);
              snapshots.push({
                fromFrame: outroStart,
                toFrame: to,
                rects: [],
                rawMask: fullMask,
                staggerFrames: to - outroStart,
              });
            }
          } else {
            // Middle screens (and first screen after intro): normal + transition to next.
            // Per-screen overrides on screen i control the transition LEAVING screen i.
            const nextMask = screens[i + 1].exclusionMask;
            const screenTransitionDuration = screens[i].maskTransitionDuration ?? transitionDuration;
            const screenTransitionOffset = screens[i].maskTransitionOffset ?? 0;
            const unionHold = gridBackground.maskUnionHoldFrames ?? 1;
            const unionMask = unionMasks(screens[i].exclusionMask, nextMask);
            const useUnion = unionHold > 0 && unionMask !== undefined;

            // When the union step is active, the total transition span is
            // (D + H + D) — phase 1 stagger, hold, phase 3 stagger. We
            // compute transitionStart against that larger span so phase 1
            // can finish BEFORE the next screen's content arrives. Without
            // this, overlap=50% kept transitionStart at to-D/2, and phase 1
            // was only ~half complete at the screen boundary — defeating
            // the whole point of the union hold.
            const span = useUnion
              ? 2 * screenTransitionDuration + unionHold
              : screenTransitionDuration;
            const basePos = Math.floor(to - span * (1 - transitionOverlap));
            const transitionStart = Math.max(screenFrom, basePos + screenTransitionOffset);

            if (transitionStart > screenFrom) {
              snapshots.push({
                fromFrame: screenFrom,
                toFrame: transitionStart,
                rects: [],
                rawMask: screens[i].exclusionMask,
                staggerFrames: postIntroStaggerFrames,
              });
            }

            if (useUnion) {
              // Three-phase transition:
              //   1. A → A ∪ B   (D-frame stagger)
              //   2. hold A ∪ B  (unionHold frames — implicit; same snapshot)
              //   3. A ∪ B → B   (D-frame stagger)
              //
              // Phase 3 may extend past `to` (the next screen's start). That
              // is intentional: the applyMaskForFrame lookup picks the first
              // matching snapshot, and these (pushed first) win against the
              // next screen's "rawMask=B, no-stagger" entry. The end state
              // is identical, so there's no discontinuity at the boundary.
              const unionEnd = transitionStart + screenTransitionDuration + unionHold;
              const phase3End = unionEnd + screenTransitionDuration;
              snapshots.push({
                fromFrame: transitionStart,
                toFrame: unionEnd,
                rects: [],
                rawMask: unionMask,
                staggerFrames: screenTransitionDuration,
              });
              snapshots.push({
                fromFrame: unionEnd,
                toFrame: phase3End,
                rects: [],
                rawMask: nextMask,
                staggerFrames: screenTransitionDuration,
              });
            } else {
              snapshots.push({
                fromFrame: transitionStart,
                toFrame: to,
                rects: [],
                rawMask: nextMask,
                staggerFrames: screenTransitionDuration,
              });
            }
          }
        } else {
          snapshots.push({
            fromFrame: from,
            toFrame: to,
            rects: [],
            rawMask: screens[i].exclusionMask,
          });
        }
      }
      return snapshots;
    }

    // Auto mode: compute from content elements
    return computeExclusionTimeline(
      screens,
      screenGap,
      width,
      height,
      gridBackground.exclusionAnticipation ?? 10,
    );
  }, [screens, screenGap, width, height, gridBackground?.enabled, gridBackground?.contentExclusionEnabled, gridBackground?.exclusionMode, gridBackground?.exclusionAnticipation, gridBackground?.maskTransitionDuration, gridBackground?.maskTransitionOverlap, gridBackground?.maskUnionHoldFrames, gridBackground?.gridEndBehavior]);

  return (
    <AbsoluteFill style={{ backgroundColor: "#000000" }}>
      {screens.map((screen, i) => {
        const bleed = screenBleed[i];
        return (
          <Sequence
            key={screen.id}
            from={screenStarts[i] - bleed}
            durationInFrames={screen.durationInFrames + bleed}
          >
            <TitleCard
              textBoxes={screen.textBoxes}
              images={screen.images ?? []}
              pngSequences={screen.pngSequences ?? []}
              svgs={screen.svgs ?? []}
              scripts={screen.scripts ?? []}
              modules={screen.modules ?? []}
              durationInFrames={screen.durationInFrames}
              textAnimationDuration={textAnimationDuration}
              textScramble={textScramble}
              textScrambleDuration={textScrambleDuration}
              textScrambleSymbolPct={textScrambleSymbolPct}
              textScrambleStep={textScrambleStep}
              revealConfig={revealConfig}
              contentOrder={screen.contentOrder}
              bleedFrames={bleed}
              editorMode={editorMode}
            />
          </Sequence>
        );
      })}
      {gridBackground?.enabled && (
        <GridFadeWrapper gridBackground={gridBackground} totalDuration={totalDuration} transitionDuration={gridBackground.maskTransitionDuration ?? 15}>
          <GridBackground gridBackground={gridBackground} exclusionTimeline={exclusionTimeline} posterizeFrames={posterizeFrames} />
        </GridFadeWrapper>
      )}
    </AbsoluteFill>
  );
};

const GridFadeWrapper: React.FC<{
  gridBackground: GridBackgroundConfig;
  totalDuration: number;
  transitionDuration: number;
  children: React.ReactNode;
}> = ({ children }) => {
  // Fade in/out is now handled by the exclusion mask system (stagger dissolve)
  return <>{children}</>;
};
