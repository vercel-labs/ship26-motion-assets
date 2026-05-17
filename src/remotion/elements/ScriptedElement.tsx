import React, { useMemo } from "react";
import { useCurrentFrame, useVideoConfig, staticFile } from "remotion";
import type { ScriptCommand, ScriptElement } from "@/lib/script-commands";

interface ScriptedElementProps {
  element: ScriptElement;
}

interface ResolvedFrame {
  type: "seq";
  src: string;
  pixelated?: boolean;
}

/**
 * Build a flat lookup: for each composition frame, what should render?
 * This handles sequential playback, delays, and looping.
 */
function buildFrameMap(
  commands: ScriptCommand[],
  compositionFps: number,
  maxFrames: number,
): (ResolvedFrame | null)[] {
  // First pass: build one cycle of frames (everything before "loop")
  const cycle: (ResolvedFrame | null)[] = [];
  let hasLoop = false;
  let loopCount = 0;

  for (const cmd of commands) {
    if (cmd.action === "playSeq") {
      const seqFps = cmd.fps ?? 24;
      const speed = cmd.speed ?? 1;
      const totalCompFrames = Math.ceil((cmd.frameCount / (seqFps * speed)) * compositionFps);

      for (let f = 0; f < totalCompFrames; f++) {
        const seqFrame = Math.min(
          Math.floor(f * (seqFps * speed) / compositionFps),
          cmd.frameCount - 1,
        );
        const actualSeqFrame = cmd.reverse ? (cmd.frameCount - 1 - seqFrame) : seqFrame;
        const frameNumber = cmd.startFrame + actualSeqFrame;
        cycle.push({
          type: "seq",
          src: staticFile(`${cmd.folder}/${cmd.filePrefix}${frameNumber}.png`),
          pixelated: cmd.pixelated,
        });
      }
    } else if (cmd.action === "delay") {
      const lastFrame = cycle.length > 0 ? cycle[cycle.length - 1] : null;
      for (let f = 0; f < cmd.frames; f++) {
        cycle.push(cmd.holdLast ? lastFrame : null);
      }
    } else if (cmd.action === "loop") {
      hasLoop = true;
      loopCount = cmd.count ?? 0; // 0 = infinite
    }
  }

  if (cycle.length === 0) return new Array(maxFrames).fill(null);

  // Second pass: expand to maxFrames using loop behavior
  const result: (ResolvedFrame | null)[] = [];
  if (!hasLoop) {
    // No loop: play once, then hold last frame or blank
    const lastCmd = commands[commands.length - 1];
    const holdLast = lastCmd && "holdLast" in lastCmd && lastCmd.holdLast;
    const lastFrame = cycle[cycle.length - 1];
    for (let f = 0; f < maxFrames; f++) {
      if (f < cycle.length) {
        result.push(cycle[f]);
      } else {
        result.push(holdLast ? lastFrame : null);
      }
    }
  } else {
    // Loop: repeat the cycle
    let loops = 0;
    for (let f = 0; f < maxFrames; f++) {
      const cycleIdx = f % cycle.length;
      if (f > 0 && cycleIdx === 0) loops++;
      if (loopCount > 0 && loops >= loopCount) {
        // Exceeded loop count — hold last or blank
        result.push(cycle[cycle.length - 1]);
      } else {
        result.push(cycle[cycleIdx]);
      }
    }
  }

  return result;
}

export const ScriptedElement: React.FC<ScriptedElementProps> = ({ element }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const frameMap = useMemo(
    () => buildFrameMap(element.commands, fps, durationInFrames),
    [element.commands, fps, durationInFrames],
  );

  const resolved = frameMap[frame] ?? null;

  if (!resolved) {
    return null;
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={resolved.src}
      alt=""
      style={{
        width: "100%",
        height: "100%",
        objectFit: "contain",
        imageRendering: resolved.pixelated ? "pixelated" : "auto",
      }}
    />
  );
};
