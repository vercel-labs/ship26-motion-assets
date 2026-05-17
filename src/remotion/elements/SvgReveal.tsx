import React, { useEffect, useState } from "react";
import { useCurrentFrame, useVideoConfig, interpolate, staticFile, delayRender, continueRender } from "remotion";

interface SvgRevealProps {
  src: string;
  duration: number;
  seed: number;
  inDelay: number;
  outDelay?: number;
  outDuration?: number;
  inDisabled?: boolean;
  outDisabled?: boolean;
}

interface SvgShape {
  tag: string;
  attrs: Record<string, string>;
  d?: string;
}

function seededShuffle(length: number, seed: number): number[] {
  const indices = Array.from({ length }, (_, i) => i);
  let s = seed;
  const next = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  return indices;
}

/** Parse SVG string into individual shape elements (one per top-level element) */
function parseSvgShapes(svgText: string): { viewBox: string; shapes: SvgShape[] } {
  const shapes: SvgShape[] = [];

  const vbMatch = svgText.match(/viewBox="([^"]+)"/);
  const viewBox = vbMatch?.[1] ?? "0 0 100 100";

  // Match top-level path and rect elements — keep compound paths intact (preserves holes in D, P, etc.)
  const elemRegex = /<(path|rect|circle|ellipse|polygon|line)\s+([^>]*)\/?>/g;
  let match;
  while ((match = elemRegex.exec(svgText)) !== null) {
    const tag = match[1];
    const attrStr = match[2];
    const attrs: Record<string, string> = {};
    const attrRegex = /([\w-]+)="([^"]+)"/g;
    let attrMatch;
    while ((attrMatch = attrRegex.exec(attrStr)) !== null) {
      attrs[attrMatch[1]] = attrMatch[2];
    }
    shapes.push({ tag, attrs, d: attrs.d });
  }

  return { viewBox, shapes };
}

export const SvgReveal: React.FC<SvgRevealProps> = ({
  src,
  duration,
  seed,
  inDelay,
  outDelay,
  outDuration,
  inDisabled,
  outDisabled,
}) => {
  const frame = useCurrentFrame();
  const [svgData, setSvgData] = useState<{ viewBox: string; shapes: SvgShape[] } | null>(null);
  const [handle] = useState(() => delayRender("Loading SVG for reveal"));

  useEffect(() => {
    const url = src.startsWith("http") ? src : staticFile(src);
    fetch(url)
      .then((res) => res.text())
      .then((text) => {
        setSvgData(parseSvgShapes(text));
        continueRender(handle);
      })
      .catch(() => continueRender(handle));
  }, [src, handle]);

  if (!svgData) return null;

  const { viewBox, shapes } = svgData;
  const count = shapes.length;
  const order = seededShuffle(count, seed);

  // Compute in-reveal visibility per shape
  let inRevealed = count; // default: all visible if in disabled
  if (!inDisabled) {
    const inProgress = interpolate(frame, [inDelay, inDelay + duration], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    inRevealed = Math.round(inProgress * count);
  }

  // Compute out-dissolve visibility per shape
  let outDissolved = 0;
  if (!outDisabled && outDelay != null) {
    const od = outDuration ?? duration;
    const outProgress = interpolate(frame, [outDelay, outDelay + od], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    outDissolved = Math.round(outProgress * count);
  }

  // Build visibility: start hidden, reveal in order, then dissolve out
  const visible = new Array<boolean>(count).fill(false);
  for (let i = 0; i < inRevealed; i++) {
    visible[order[i]] = true;
  }
  if (outDissolved > 0) {
    const outOrder = seededShuffle(count, seed + 137);
    for (let i = 0; i < outDissolved; i++) {
      visible[outOrder[i]] = false;
    }
  }

  return (
    <svg
      viewBox={viewBox}
      style={{ width: "100%", height: "100%", overflow: "visible" }}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      {shapes.map((shape, i) => {
        const opacity = visible[i] ? 1 : 0;
        if (shape.tag === "path") {
          return (
            <path
              key={i}
              d={shape.attrs.d}
              fill={shape.attrs.fill}
              stroke={shape.attrs.stroke}
              strokeWidth={shape.attrs["stroke-width"]}
              opacity={opacity}
            />
          );
        }
        if (shape.tag === "rect") {
          return (
            <rect
              key={i}
              x={shape.attrs.x}
              y={shape.attrs.y}
              width={shape.attrs.width}
              height={shape.attrs.height}
              rx={shape.attrs.rx}
              fill={shape.attrs.fill}
              stroke={shape.attrs.stroke}
              strokeWidth={shape.attrs["stroke-width"]}
              opacity={opacity}
            />
          );
        }
        return null;
      })}
    </svg>
  );
};
