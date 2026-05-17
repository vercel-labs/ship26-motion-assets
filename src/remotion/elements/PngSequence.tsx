import React from "react";
import { useCurrentFrame, useVideoConfig, Img, staticFile } from "remotion";
import type { PngSequenceElement } from "@/types";

interface PngSequenceProps {
  element: PngSequenceElement;
}

export const PngSequence: React.FC<PngSequenceProps> = ({ element }) => {
  const frame = useCurrentFrame();
  const { fps: compositionFps } = useVideoConfig();
  // Apply start delay, then scale by FPS ratio and speed
  const delayedFrame = Math.max(0, frame - (element.startDelay ?? 0));
  const scaledFrame = Math.floor(delayedFrame * (element.fps / compositionFps) * (element.speed ?? 1));
  const frameIndex = Math.min(scaledFrame, element.frameCount - 1);
  const frameNumber = element.startFrame + frameIndex;
  const src = staticFile(`${element.folder}/${element.filePrefix}${frameNumber}.png`);

  return (
    <Img
      src={src}
      style={{
        width: "100%",
        height: "100%",
        objectFit: "contain",
        ...(element.pixelated && { imageRendering: "pixelated" }),
      }}
    />
  );
};
