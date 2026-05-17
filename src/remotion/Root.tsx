import React from "react";
import { Composition } from "remotion";
import type { z } from "zod";
import { SocialPromo } from "./compositions/SocialPromo";
import { socialPromoSchema } from "./compositions/schemas";
import { VIDEO_FORMATS, DEFAULT_FPS } from "@/lib/formats";
import { DEFAULT_SCREENS, DEFAULT_STYLE, DEFAULT_DEV_CONFIG } from "@/types";
import { computeTotalDuration } from "@/lib/screen-layout";

function calcDuration(props: z.infer<typeof socialPromoSchema>): number {
  return computeTotalDuration(props.screens, props.screenGap ?? 0, props.endPadding ?? 0);
}

export const RemotionRoot: React.FC = () => {
  const defaultProps = {
    screens: DEFAULT_SCREENS,
    ...DEFAULT_STYLE,
    textAnimationDuration: DEFAULT_DEV_CONFIG.textAnimationDuration,
    textScramble: DEFAULT_DEV_CONFIG.textScramble,
    textScrambleDuration: DEFAULT_DEV_CONFIG.textScrambleDuration,
    textScrambleSymbolPct: DEFAULT_DEV_CONFIG.textScrambleSymbolPct,
    textScrambleStep: DEFAULT_DEV_CONFIG.textScrambleStep,
    posterizeFrames: DEFAULT_DEV_CONFIG.posterizeFrames,
    endPadding: DEFAULT_DEV_CONFIG.endPadding,
    screenGap: DEFAULT_DEV_CONFIG.screenGap,
    revealConfig: DEFAULT_DEV_CONFIG.reveal,
    gridBackground: DEFAULT_DEV_CONFIG.gridBackground,
  };

  return (
    <>
      {(
        Object.entries(VIDEO_FORMATS) as [
          keyof typeof VIDEO_FORMATS,
          (typeof VIDEO_FORMATS)[keyof typeof VIDEO_FORMATS],
        ][]
      ).map(([key, format]) => (
        <Composition
          key={key}
          id={`SocialPromo-${key}`}
          component={SocialPromo}
          durationInFrames={calcDuration(defaultProps)}
          fps={DEFAULT_FPS}
          width={format.width}
          height={format.height}
          schema={socialPromoSchema}
          defaultProps={defaultProps}
          calculateMetadata={({ props }) => ({
            durationInFrames: calcDuration(props),
          })}
        />
      ))}
    </>
  );
};
