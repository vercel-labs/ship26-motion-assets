import React, { useMemo } from "react";
import { useCurrentFrame, interpolate, Easing } from "remotion";
import { characterDissolve } from "@/lib/animations";
import type { TextAnimationType } from "@/lib/text-animations";

const SCRAMBLE_LETTERS = "abcdefghijklmnopqrstuvwxyz0123456789";
const SCRAMBLE_SYMBOLS = "▲●■";


function seededShuffleLocal(length: number, seed: number): number[] {
  const indices = Array.from({ length }, (_, i) => i);
  let s = seed;
  const next = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 0x100000000; };
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  return indices;
}

function seededRandom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

interface AnimatedTextProps {
  text: string;
  animationType?: TextAnimationType;
  slideDirection?: "left" | "right" | "up" | "down";
  delay?: number;
  outDelay?: number;
  duration?: number;
  scramble?: boolean;
  scrambleDuration?: number;
  scrambleSymbolPct?: number;
  scrambleStep?: number;
  typewriterCursor?: boolean;
  style?: React.CSSProperties;
  className?: string;
}

export const AnimatedText: React.FC<AnimatedTextProps> = ({
  text,
  animationType = "dissolve",
  slideDirection = "right",
  delay = 5,
  outDelay,
  duration = 15,
  scramble,
  scrambleDuration = 10,
  scrambleSymbolPct = 50,
  scrambleStep = 2,
  typewriterCursor,
  style,
  className,
}) => {
  const frame = useCurrentFrame();

  // All hooks must be called unconditionally (React rules of hooks)
  const scrambleData = useMemo(() => {
    if (!scramble || animationType !== "dissolve") return null;
    const chars = text.split("");
    const nonNewline = chars.filter(c => c !== "\n");
    const len = nonNewline.length;
    if (len === 0) return null;

    const inOrder = seededShuffleLocal(len, 42 + len);
    const outOrder = seededShuffleLocal(len, 137 + len);

    const inRank = new Array<number>(len);
    for (let k = 0; k < len; k++) inRank[inOrder[k]] = k;
    const outRank = new Array<number>(len);
    for (let k = 0; k < len; k++) outRank[outOrder[k]] = k;

    const inRevealFrame = inRank.map(rank => delay + (rank / len) * duration);
    const outHideFrame = outRank.map(rank => (outDelay ?? 0) + (rank / len) * duration);

    const rng = seededRandom(42);
    const symThreshold = scrambleSymbolPct / 100;
    const scrambleChars = nonNewline.map(() =>
      Array.from({ length: scrambleDuration }, () => {
        const useSymbol = rng() < symThreshold;
        const pool = useSymbol ? SCRAMBLE_SYMBOLS : SCRAMBLE_LETTERS;
        return pool[Math.floor(rng() * pool.length)];
      })
    );

    return { inRevealFrame, outHideFrame, scrambleChars };
  }, [text, scramble, scrambleDuration, scrambleSymbolPct, delay, duration, outDelay, animationType]);

  // "none" — render text immediately with no animation
  if (animationType === "none") {
    return (
      <div className={className} style={style}>
        {text.split("").map((char, i) =>
          char === "\n" ? <br key={i} /> : <span key={i}>{char}</span>
        )}
      </div>
    );
  }

  // "word-reveal" — words appear sequentially left-to-right, top-to-bottom.
  // Word breaks: whitespace, plus punctuation `.` and `/` (which stay glued
  // to the word that follows them, so "vercel.com/ship" reveals as
  // "vercel" → "vercel.com" → "vercel.com/ship").
  if (animationType === "word-reveal") {
    const tokens: { type: "word" | "space" | "newline"; value: string }[] = [];
    for (const line of text.split("\n")) {
      if (tokens.length > 0) tokens.push({ type: "newline", value: "\n" });
      const parts = line.split(/(\s+)/);
      for (const part of parts) {
        if (part.length === 0) continue;
        if (/^\s+$/.test(part)) {
          tokens.push({ type: "space", value: part });
          continue;
        }
        for (const sub of part.split(/(?=[./])/)) {
          if (sub.length === 0) continue;
          tokens.push({ type: "word", value: sub });
        }
      }
    }

    const words = tokens.filter((t) => t.type === "word");
    const wordCount = words.length;

    const inProgress = interpolate(frame, [delay, delay + duration], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const wordsVisibleIn = Math.round(inProgress * wordCount);

    let wordsHiddenOut = 0;
    if (outDelay != null) {
      const outProgress = interpolate(frame, [outDelay, outDelay + duration], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });
      wordsHiddenOut = Math.round(outProgress * wordCount);
    }

    let wordIdx = 0;
    return (
      <div className={className} style={style}>
        {tokens.map((token, i) => {
          if (token.type === "newline") return <br key={i} />;
          if (token.type === "space") {
            return <span key={i}>{token.value}</span>;
          }
          const wi = wordIdx++;
          const visible = wi < wordsVisibleIn && wi >= wordsHiddenOut;
          return (
            <span key={i} style={{ visibility: visible ? "visible" : "hidden" }}>
              {token.value}
            </span>
          );
        })}
      </div>
    );
  }

  // "word-slide" — words appear and slide up into position sequentially.
  // Word breaks: whitespace, plus `.` and `/` (kept glued to the next word).
  if (animationType === "word-slide") {
    const tokens: { type: "word" | "space" | "newline"; value: string }[] = [];
    for (const line of text.split("\n")) {
      if (tokens.length > 0) tokens.push({ type: "newline", value: "\n" });
      const parts = line.split(/(\s+)/);
      for (const part of parts) {
        if (part.length === 0) continue;
        if (/^\s+$/.test(part)) {
          tokens.push({ type: "space", value: part });
          continue;
        }
        for (const sub of part.split(/(?=[./])/)) {
          if (sub.length === 0) continue;
          tokens.push({ type: "word", value: sub });
        }
      }
    }

    const words = tokens.filter((t) => t.type === "word");
    const wordCount = words.length;
    // Slide duration scales with the duration prop
    const slideFrames = Math.max(4, Math.floor(duration * 0.5));
    const slidePx = Math.max(20, slideFrames * 1.5); // scale distance with duration
    // Stagger: spread word start times across remaining duration
    const staggerWindow = Math.max(0, duration - slideFrames);

    let wordIdx = 0;
    return (
      <div className={className} style={style}>
        {tokens.map((token, i) => {
          if (token.type === "newline") return <br key={i} />;
          if (token.type === "space") {
            return <span key={i}>{token.value}</span>;
          }
          const wi = wordIdx++;

          // In: stagger each word's appearance, slide duration scales with duration
          const wordInFrame = delay + (wordCount > 1 ? (wi / (wordCount - 1)) * staggerWindow : 0);
          const inVisible = frame >= wordInFrame;

          // Out: stagger each word's disappearance
          let outHidden = false;
          if (outDelay != null) {
            const wordOutFrame = outDelay + (wordCount > 1 ? (wi / (wordCount - 1)) * staggerWindow : 0);
            outHidden = frame >= wordOutFrame + slideFrames;
          }

          const visible = inVisible && !outHidden;

          // Compute slide offset based on direction
          const isX = slideDirection === "left" || slideDirection === "right";
          const sign = (slideDirection === "right" || slideDirection === "down") ? 1 : -1;

          let offset = 0;
          if (inVisible) {
            const elapsed = frame - wordInFrame;
            offset = interpolate(elapsed, [0, slideFrames], [slidePx * sign, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
              easing: Easing.out(Easing.cubic),
            });
          }

          // Out slide (reverses direction)
          if (outDelay != null && !outHidden && inVisible) {
            const wordOutFrame = outDelay + (wordCount > 1 ? (wi / (wordCount - 1)) * staggerWindow : 0);
            if (frame >= wordOutFrame) {
              const elapsed = frame - wordOutFrame;
              offset = interpolate(elapsed, [0, slideFrames], [0, -slidePx * sign], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
                easing: Easing.in(Easing.cubic),
              });
            }
          }

          const transform = isX ? `translateX(${offset}px)` : `translateY(${offset}px)`;

          return (
            <span
              key={i}
              style={{
                visibility: visible ? "visible" : "hidden",
                display: "inline-block",
                transform,
              }}
            >
              {token.value}
            </span>
          );
        })}
      </div>
    );
  }

  // "line-slide" — whole lines slide into position sequentially
  if (animationType === "line-slide") {
    const lines = text.split("\n");
    const lineCount = lines.length;
    const slideFrames = Math.max(4, Math.floor(duration * 0.5));
    const slidePx = Math.max(20, slideFrames * 1.5);
    const staggerWindow = Math.max(0, duration - slideFrames);

    const isX = slideDirection === "left" || slideDirection === "right";
    const sign = (slideDirection === "right" || slideDirection === "down") ? 1 : -1;

    return (
      <div className={className} style={style}>
        {lines.map((line, li) => {
          const lineInFrame = delay + (lineCount > 1 ? (li / (lineCount - 1)) * staggerWindow : 0);
          const inVisible = frame >= lineInFrame;

          let outHidden = false;
          if (outDelay != null) {
            const lineOutFrame = outDelay + (lineCount > 1 ? (li / (lineCount - 1)) * staggerWindow : 0);
            outHidden = frame >= lineOutFrame + slideFrames;
          }

          const visible = inVisible && !outHidden;

          let offset = 0;
          if (inVisible) {
            const elapsed = frame - lineInFrame;
            offset = interpolate(elapsed, [0, slideFrames], [slidePx * sign, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
              easing: Easing.out(Easing.cubic),
            });
          }

          if (outDelay != null && !outHidden && inVisible) {
            const lineOutFrame = outDelay + (lineCount > 1 ? (li / (lineCount - 1)) * staggerWindow : 0);
            if (frame >= lineOutFrame) {
              const elapsed = frame - lineOutFrame;
              offset = interpolate(elapsed, [0, slideFrames], [0, -slidePx * sign], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
                easing: Easing.in(Easing.cubic),
              });
            }
          }

          const transform = isX ? `translateX(${offset}px)` : `translateY(${offset}px)`;

          return (
            <React.Fragment key={li}>
              {li > 0 && <br />}
              <span
                style={{
                  visibility: visible ? "visible" : "hidden",
                  display: "inline-block",
                  transform,
                }}
              >
                {line}
              </span>
            </React.Fragment>
          );
        })}
      </div>
    );
  }

  // "typewriter" — characters appear sequentially left-to-right, top-to-bottom
  if (animationType === "typewriter") {
    const chars = text.split("");
    const printable = chars.filter((c) => c !== "\n");
    const charCount = printable.length;

    const inProgress = interpolate(frame, [delay, delay + duration], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const charsVisibleIn = Math.floor(inProgress * charCount);

    let charsHiddenOut = 0;
    if (outDelay != null) {
      const outProgress = interpolate(frame, [outDelay, outDelay + duration], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });
      charsHiddenOut = Math.floor(outProgress * charCount);
    }

    // Build the visible substring by keeping only printable chars in range
    const visibleStart = charsHiddenOut;
    const visibleEnd = charsVisibleIn;
    const showCursor = typewriterCursor && visibleEnd > 0 && visibleEnd < charCount && Math.floor(frame / 8) % 2 === 0;

    // Map printable index back to original char array positions
    let pi = 0;
    const lines = text.split("\n");
    const renderedLines: string[] = [];
    for (const line of lines) {
      let renderedLine = "";
      for (const char of line) {
        if (pi >= visibleStart && pi < visibleEnd) {
          renderedLine += char;
        }
        pi++;
      }
      renderedLines.push(renderedLine);
    }

    // Trim trailing empty lines so they don't take up space before text reaches them
    while (renderedLines.length > 1 && renderedLines[renderedLines.length - 1] === "") {
      renderedLines.pop();
    }

    // Find last non-empty line for cursor placement
    const lastNonEmptyIdx = renderedLines.length - 1;

    return (
      <div className={className} style={style}>
        {renderedLines.map((line, li) => (
          <React.Fragment key={li}>
            {li > 0 && <br />}
            <span>{line}</span>
            {showCursor && li === lastNonEmptyIdx && line.length > 0 && (
              <span style={{ opacity: 0.8, position: "absolute", pointerEvents: "none" }}>▎</span>
            )}
          </React.Fragment>
        ))}
      </div>
    );
  }

  // "dissolve" — randomized character reveal (default)
  const inVisible = characterDissolve(text, frame, delay, duration, "in", 42);
  const outVisible = outDelay != null
    ? characterDissolve(text, frame, outDelay, duration, "out", 137)
    : null;

  return (
    <div className={className} style={style}>
      {(() => {
        let charIdx = 0;
        return text.split("").map((char, i) => {
          if (char === "\n") return <br key={i} />;
          const ci = charIdx++;
          const showIn = inVisible[i];
          const showOut = outVisible ? outVisible[i] : true;
          const visible = showIn && showOut;

          if (!visible) {
            return <span key={i} style={{ visibility: "hidden" }}>{char}</span>;
          }

          let displayChar = char;
          if (scramble && scrambleData) {
            const revealFrame = scrambleData.inRevealFrame[ci];
            const framesSinceReveal = frame - revealFrame;
            if (framesSinceReveal >= 0 && framesSinceReveal < scrambleDuration * scrambleStep) {
              const idx = Math.min(scrambleDuration - 1, Math.floor(framesSinceReveal / scrambleStep));
              displayChar = scrambleData.scrambleChars[ci]?.[idx] ?? char;
            }

            if (outDelay != null && showOut) {
              const hideFrame = scrambleData.outHideFrame[ci];
              const framesBeforeHide = hideFrame - frame;
              if (framesBeforeHide >= 0 && framesBeforeHide < scrambleDuration * scrambleStep) {
                const idx = scrambleDuration - 1 - Math.min(scrambleDuration - 1, Math.floor(framesBeforeHide / scrambleStep));
                displayChar = scrambleData.scrambleChars[ci]?.[idx] ?? char;
              }
            }
          }

          return <span key={i} style={{ visibility: "visible" }}>{displayChar}</span>;
        });
      })()}
    </div>
  );
};
