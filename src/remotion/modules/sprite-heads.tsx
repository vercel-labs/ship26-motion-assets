import React, { useMemo } from "react";
import { useCurrentFrame, useVideoConfig, staticFile } from "remotion";
import type { ModuleDefinition } from "@/lib/module-registry";

// ── Blink logic (ported from sprite-heads/src/blink.ts) ──

function mulberry32(seed: number) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CLOSE_MS = 80;
const HOLD_MS = 40;
const OPEN_MS = 60;
const SINGLE_DURATION = CLOSE_MS + HOLD_MS + OPEN_MS;
const DOUBLE_GAP_MS = 120;
const DOUBLE_DURATION = SINGLE_DURATION + DOUBLE_GAP_MS + SINGLE_DURATION;

const CLOSE_STEPS = [1, 0.6, 0.25, 0];
const OPEN_STEPS = [0, 0.35, 0.7, 1];

interface BlinkEvent { startMs: number; isDouble: boolean }

function generateBlinkSchedule(headId: number, loopMs: number): BlinkEvent[] {
  const rng = mulberry32(headId * 104729 + 7919);
  const gapRng = mulberry32(headId * 56099 + 104729);
  const jitter = ((headId * 277 + 53) % 17) / 17;
  const events: BlinkEvent[] = [];
  let t = rng() * loopMs;
  const minGap = loopMs * 0.35;
  const gapRange = loopMs * 0.5;
  const firstBlink: BlinkEvent = { startMs: t, isDouble: rng() < 0.2 };
  events.push(firstBlink);
  const firstDuration = firstBlink.isDouble ? DOUBLE_DURATION : SINGLE_DURATION;
  t += firstDuration + minGap + (gapRng() * gapRng()) * gapRange + jitter * 150;
  while (t < loopMs) {
    const isDouble = rng() < 0.2;
    events.push({ startMs: t, isDouble });
    const duration = isDouble ? DOUBLE_DURATION : SINGLE_DURATION;
    t += duration + minGap + (gapRng() * gapRng()) * gapRange + jitter * 150;
  }
  return events;
}

function singleBlinkScale(localMs: number): number | null {
  if (localMs < 0 || localMs >= SINGLE_DURATION) return null;
  if (localMs < CLOSE_MS) {
    const step = Math.floor((localMs / CLOSE_MS) * CLOSE_STEPS.length);
    return CLOSE_STEPS[Math.min(step, CLOSE_STEPS.length - 1)];
  }
  if (localMs < CLOSE_MS + HOLD_MS) return 0;
  const openProgress = (localMs - CLOSE_MS - HOLD_MS) / OPEN_MS;
  const step = Math.floor(openProgress * OPEN_STEPS.length);
  return OPEN_STEPS[Math.min(step, OPEN_STEPS.length - 1)];
}

function checkEvent(event: BlinkEvent, t: number): number | null {
  const rel = t - event.startMs;
  if (rel < 0) return null;
  const first = singleBlinkScale(rel);
  if (first !== null) return first;
  if (!event.isDouble) return null;
  const afterFirst = rel - SINGLE_DURATION;
  if (afterFirst < DOUBLE_GAP_MS) return 1;
  const second = singleBlinkScale(afterFirst - DOUBLE_GAP_MS);
  return second ?? null;
}

function getEyeScaleY(events: BlinkEvent[], timeMs: number, loopMs: number): number {
  const t = ((timeMs % loopMs) + loopMs) % loopMs;
  for (const event of events) {
    const result = checkEvent(event, t);
    if (result !== null) return result;
    const wrapped = checkEvent(event, t + loopMs);
    if (wrapped !== null) return wrapped;
  }
  return 1;
}

// ── Layout ──

interface HeadPos { id: number; x: number; y: number }

function buildTriangle(rows: number, headW: number, headH: number, gap: number): HeadPos[] {
  const heads: HeadPos[] = [];
  let id = 0;
  const maxCols = rows;
  const totalW = maxCols * headW + (maxCols - 1) * gap;
  for (let row = 0; row < rows; row++) {
    const cols = row + 1;
    const rowW = cols * headW + (cols - 1) * gap;
    const offsetX = (totalW - rowW) / 2;
    for (let col = 0; col < cols; col++) {
      heads.push({ id, x: offsetX + col * (headW + gap), y: row * (headH + gap) });
      id++;
    }
  }
  return heads;
}

// ── Sprite rendering dimensions (from Figma percentages) ──

const FACE = { wPct: 0.795, hPct: 0.604, xPct: 0.1025, yPct: 0.333 };
const LEFT_EYE = { wPct: 0.1, hPct: 0.32, xPct: 0.305, yPct: 0.4 };
const RIGHT_EYE = { wPct: 0.1, hPct: 0.32, xPct: 0.6, yPct: 0.4 };

// ── Component ──

interface SpriteHeadsProps {
  rows?: number;
  headSize?: number;
  loopMs?: number;
  pixelated?: boolean;
  seed?: number;
}

const SpriteHeadsComponent: React.FC<SpriteHeadsProps> = ({
  rows = 6,
  headSize = 20,
  loopMs = 3000,
  pixelated = true,
  seed = 42,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const elapsedMs = (frame / fps) * 1000;

  const headW = headSize;
  const headH = Math.round(headSize * 0.9);
  const gap = Math.max(1, Math.round(headSize * 0.1));

  const heads = useMemo(() => buildTriangle(rows, headW, headH, gap), [rows, headW, headH, gap]);
  const schedules = useMemo(
    () => heads.map((h) => generateBlinkSchedule(h.id + seed, loopMs)),
    [heads, seed, loopMs],
  );

  const totalCols = rows;
  const totalW = totalCols * headW + (totalCols - 1) * gap;
  const totalH = rows * headH + (rows - 1) * gap;

  const spriteUrl = staticFile("/img/sprite-head.png");

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <div style={{ position: "relative", width: totalW, height: totalH }}>
        {heads.map((head, i) => {
          const scaleY = getEyeScaleY(schedules[i], elapsedMs, loopMs);
          return (
            <div
              key={head.id}
              style={{
                position: "absolute",
                left: head.x,
                top: head.y,
                width: headW,
                height: headH,
              }}
            >
              {/* Sprite image */}
              <img
                src={spriteUrl}
                alt=""
                style={{
                  width: "100%",
                  height: "100%",
                  imageRendering: pixelated ? "pixelated" : "auto",
                  display: "block",
                }}
              />
              {/* Face overlay (covers original eyes) */}
              <div
                style={{
                  position: "absolute",
                  left: `${FACE.xPct * 100}%`,
                  top: `${FACE.yPct * 100}%`,
                  width: `${FACE.wPct * 100}%`,
                  height: `${FACE.hPct * 100}%`,
                  background: "#000",
                }}
              />
              {/* Left eye */}
              <div
                style={{
                  position: "absolute",
                  left: `${LEFT_EYE.xPct * 100}%`,
                  top: `${LEFT_EYE.yPct * 100}%`,
                  width: `${LEFT_EYE.wPct * 100}%`,
                  height: `${LEFT_EYE.hPct * 100}%`,
                  background: "#e0e0e0",
                  transformOrigin: "center center",
                  transform: `scaleY(${scaleY})`,
                }}
              />
              {/* Right eye */}
              <div
                style={{
                  position: "absolute",
                  left: `${RIGHT_EYE.xPct * 100}%`,
                  top: `${RIGHT_EYE.yPct * 100}%`,
                  width: `${RIGHT_EYE.wPct * 100}%`,
                  height: `${RIGHT_EYE.hPct * 100}%`,
                  background: "#e0e0e0",
                  transformOrigin: "center center",
                  transform: `scaleY(${scaleY})`,
                }}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ── Module definition ──

export const SpriteHeads: ModuleDefinition = {
  id: "sprite-heads",
  name: "Sprite Heads",
  description: "Triangle grid of blinking pixel art heads",
  thumbnail: "/img/sprite-head.png",
  propDefs: [
    { key: "rows", label: "Rows", type: "number", min: 1, max: 20, step: 1, default: 6 },
    { key: "headSize", label: "Head Size", type: "number", min: 4, max: 120, step: 1, default: 20 },
    { key: "loopMs", label: "Loop (ms)", type: "number", min: 500, max: 10000, step: 100, default: 3000 },
    { key: "pixelated", label: "Pixelated", type: "boolean", default: true },
    { key: "seed", label: "Seed", type: "number", min: 0, max: 99999, step: 1, default: 42 },
  ],
  component: SpriteHeadsComponent as React.ComponentType<Record<string, unknown>>,
};
