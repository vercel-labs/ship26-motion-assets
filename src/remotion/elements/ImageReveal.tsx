import React, { useEffect, useRef, useState } from "react";
import {
  useCurrentFrame,
  Img,
  staticFile,
  delayRender,
  continueRender,
  interpolate,
  Easing,
} from "remotion";
import type { ImageRevealConfig, RevealEasing } from "@/types";
import { renderRevealFrame, prepareFrozenData, SimplexNoise } from "@/lib/pixel-reveal";
import type { GridLeaf } from "@/lib/pixel-reveal";

const EASING_FNS: Record<RevealEasing, ((t: number) => number) | undefined> = {
  "linear": undefined,
  "ease-in": Easing.in(Easing.cubic),
  "ease-out": Easing.out(Easing.cubic),
  "ease-in-out": Easing.inOut(Easing.cubic),
};

function easingFor(cfg: ImageRevealConfig | undefined): ((t: number) => number) | undefined {
  return EASING_FNS[cfg?.easing ?? "ease-in-out"];
}

interface ImageRevealProps {
  src: string;
  width: number;
  height: number;
  revealIn?: ImageRevealConfig;
  revealOut?: ImageRevealConfig;
  reveal?: ImageRevealConfig; // legacy single-direction
  style?: React.CSSProperties;
}

export const ImageReveal: React.FC<ImageRevealProps> = ({
  src,
  width,
  height,
  revealIn,
  revealOut,
  reveal,
  style,
}) => {
  const frame = useCurrentFrame();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageDataRef = useRef<ImageData | null>(null);
  const tempCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const frozenRef = useRef<{
    frozenLeaves: GridLeaf[];
    seedMap: Map<string, number>;
    cellSeeds: Map<string, number>;
    noise: SimplexNoise;
  } | null>(null);
  const [handle] = useState(() => delayRender("Loading image for pixel reveal"));
  const [loaded, setLoaded] = useState(false);
  // Bumps each time the async image load finishes writing into the refs.
  // Refs alone don't trigger re-renders, so the render effect would otherwise
  // stay frozen on the previous load's data after a width/height change.
  const [loadTick, setLoadTick] = useState(0);

  const resolvedSrc = src.startsWith("http") ? src : staticFile(src);
  const roundedW = Math.round(width);
  const roundedH = Math.round(height);

  // Pick the config to use for frozen data (grid params are shared)
  const gridConfig = revealIn ?? revealOut ?? reveal;

  // Check if any reveal is active
  const hasReveal = revealIn?.enabled || revealOut?.enabled || reveal?.enabled;

  // Load image into ImageData once
  useEffect(() => {
    // Cancel flag — if a newer load starts (e.g. user is dragging the scale
    // slider), don't let the older load's onload overwrite fresher refs.
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      // Replicate objectFit: "contain" — preserve aspect ratio, center in canvas
      const imgAspect = img.naturalWidth / img.naturalHeight;
      const canvasAspect = roundedW / roundedH;
      let drawW: number, drawH: number, drawX: number, drawY: number;
      if (imgAspect > canvasAspect) {
        drawW = roundedW;
        drawH = roundedW / imgAspect;
        drawX = 0;
        drawY = Math.round((roundedH - drawH) / 2);
      } else {
        drawH = roundedH;
        drawW = roundedH * imgAspect;
        drawX = Math.round((roundedW - drawW) / 2);
        drawY = 0;
      }

      const offscreen = document.createElement("canvas");
      offscreen.width = roundedW;
      offscreen.height = roundedH;
      const ctx = offscreen.getContext("2d")!;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, roundedW, roundedH);
      ctx.drawImage(img, drawX, drawY, Math.round(drawW), Math.round(drawH));
      imageDataRef.current = ctx.getImageData(0, 0, roundedW, roundedH);

      const tc = document.createElement("canvas");
      tc.width = roundedW;
      tc.height = roundedH;
      const tctx = tc.getContext("2d")!;
      tctx.fillStyle = "#000";
      tctx.fillRect(0, 0, roundedW, roundedH);
      tctx.drawImage(img, drawX, drawY, Math.round(drawW), Math.round(drawH));
      tempCanvasRef.current = tc;

      if (gridConfig) frozenRef.current = prepareFrozenData(imageDataRef.current, gridConfig);

      setLoaded(true);
      // Force the render effect to re-run with the freshly-written refs.
      // setLoaded(true) is a no-op on subsequent loads (state already true),
      // and refs don't trigger re-renders on their own.
      setLoadTick((t) => t + 1);
      continueRender(handle);
    };
    img.onerror = () => {
      if (cancelled) return;
      continueRender(handle);
    };
    img.src = resolvedSrc;
    return () => {
      cancelled = true;
    };
  }, [resolvedSrc, roundedW, roundedH]);

  // Recompute frozen data when grid params change
  useEffect(() => {
    if (imageDataRef.current && gridConfig) {
      frozenRef.current = prepareFrozenData(imageDataRef.current, gridConfig);
    }
  }, [
    gridConfig?.minBlockSize, gridConfig?.maxBlockSize,
    gridConfig?.sensitivityMin, gridConfig?.sensitivityMax,
    gridConfig?.bgCutoff, gridConfig?.noiseSeed,
    gridConfig?.noiseScale, gridConfig?.noiseStrength,
  ]);

  // Render on every frame
  useEffect(() => {
    if (!loaded || !canvasRef.current || !imageDataRef.current || !tempCanvasRef.current || !frozenRef.current) return;
    if (!hasReveal) return;

    const ctx = canvasRef.current.getContext("2d");
    if (!ctx) return;

    // Legacy single-direction mode
    if (reveal?.enabled && !revealIn && !revealOut) {
      const progress = interpolate(
        frame,
        [reveal.delayInFrames, reveal.delayInFrames + reveal.durationInFrames],
        [0, 1],
        { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: easingFor(reveal) },
      );

      if (progress <= 0) {
        if (reveal.direction === "in") {
          ctx.fillStyle = "#000";
          ctx.fillRect(0, 0, roundedW, roundedH);
        } else {
          ctx.drawImage(tempCanvasRef.current, 0, 0);
        }
        return;
      }
      if (progress >= 1) {
        if (reveal.direction === "in") {
          ctx.drawImage(tempCanvasRef.current, 0, 0);
        } else {
          ctx.fillStyle = "#000";
          ctx.fillRect(0, 0, roundedW, roundedH);
        }
        return;
      }

      renderRevealFrame(ctx, imageDataRef.current, tempCanvasRef.current, reveal, frozenRef.current.frozenLeaves, frozenRef.current.seedMap, frozenRef.current.cellSeeds, frozenRef.current.noise, progress);
      return;
    }

    // Dual IN+OUT mode
    const inEnd = revealIn ? revealIn.delayInFrames + revealIn.durationInFrames : 0;
    const outStart = revealOut ? revealOut.delayInFrames : Infinity;

    // Compute IN progress
    let inProgress = -1;
    if (revealIn?.enabled) {
      inProgress = interpolate(
        frame,
        [revealIn.delayInFrames, revealIn.delayInFrames + revealIn.durationInFrames],
        [0, 1],
        { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: easingFor(revealIn) },
      );
    }

    // Compute OUT progress
    let outProgress = -1;
    if (revealOut?.enabled) {
      outProgress = interpolate(
        frame,
        [revealOut.delayInFrames, revealOut.delayInFrames + revealOut.durationInFrames],
        [0, 1],
        { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: easingFor(revealOut) },
      );
    }

    // Determine what to render
    if (revealIn?.enabled && inProgress >= 0 && inProgress < 1) {
      // IN phase animating
      renderRevealFrame(ctx, imageDataRef.current, tempCanvasRef.current, revealIn, frozenRef.current.frozenLeaves, frozenRef.current.seedMap, frozenRef.current.cellSeeds, frozenRef.current.noise, inProgress);
    } else if (revealOut?.enabled && outProgress > 0 && outProgress <= 1) {
      // OUT phase animating
      renderRevealFrame(ctx, imageDataRef.current, tempCanvasRef.current, revealOut, frozenRef.current.frozenLeaves, frozenRef.current.seedMap, frozenRef.current.cellSeeds, frozenRef.current.noise, outProgress);
    } else if (revealIn?.enabled && inProgress <= 0) {
      // Before IN starts: black
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, roundedW, roundedH);
    } else if (revealOut?.enabled && outProgress >= 1) {
      // After OUT ends: black
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, roundedW, roundedH);
    } else {
      // Between IN end and OUT start: show full image
      ctx.drawImage(tempCanvasRef.current, 0, 0);
    }
  }, [frame, loaded, revealIn, revealOut, reveal, roundedW, roundedH, hasReveal, loadTick]);

  if (!hasReveal) {
    return (
      <div style={{ width, height, overflow: "hidden", ...style }}>
        <Img
          src={resolvedSrc}
          style={{ width: "100%", height: "100%", objectFit: "contain" }}
        />
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      width={roundedW}
      height={roundedH}
      style={{ width: "100%", height: "100%", ...style }}
    />
  );
};
