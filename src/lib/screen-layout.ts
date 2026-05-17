import type { Screen } from "@/types";

export interface ScreenLayout {
  /** Frame index where each screen's natural content starts. */
  screenStarts: number[];
  /** Frames each screen's Sequence pre-mounts before its natural start, to give
   *  negative-offset animations (text animationDelay, image/svg revealInDelay)
   *  room to play out from the beginning instead of being clipped. */
  screenBleeds: number[];
  /** Total content duration (last screen end), excluding any endPadding. */
  contentDuration: number;
}

/** How many frames a screen needs to pre-mount to accommodate its negative offsets. */
function computeScreenBleed(screen: Screen): number {
  let minOffset = 0;
  for (const tb of screen.textBoxes) {
    if ((tb.animationDelay ?? 0) < minOffset) minOffset = tb.animationDelay!;
  }
  for (const img of screen.images ?? []) {
    if ((img.revealInDelay ?? 0) < minOffset) minOffset = img.revealInDelay!;
  }
  for (const svg of screen.svgs ?? []) {
    if ((svg.revealInDelay ?? 0) < minOffset) minOffset = svg.revealInDelay!;
  }
  return Math.abs(Math.min(0, minOffset));
}

/**
 * Compute starts and bleeds for every screen, including screen 0. The first
 * screen's bleed is honored by shifting every screen's start forward by that
 * amount — its Sequence then mounts at composition frame 0 with the bleed
 * baked in as pre-roll.
 */
export function computeScreenLayout(screens: Screen[], screenGap: number): ScreenLayout {
  if (screens.length === 0) {
    return { screenStarts: [], screenBleeds: [], contentDuration: 0 };
  }

  const screenBleeds = screens.map(computeScreenBleed);

  const screenStarts: number[] = [];
  let currentStart = screenBleeds[0]; // shift everything to give screen 0 room to bleed
  for (let i = 0; i < screens.length; i++) {
    screenStarts.push(currentStart);
    if (i < screens.length - 1) {
      currentStart += screens[i].durationInFrames + screenGap;
    }
  }
  const contentDuration = currentStart + screens[screens.length - 1].durationInFrames;

  return { screenStarts, screenBleeds, contentDuration };
}

/** Total composition duration including endPadding. */
export function computeTotalDuration(
  screens: Screen[],
  screenGap: number,
  endPadding: number = 0,
): number {
  if (screens.length === 0) return 1;
  const { contentDuration } = computeScreenLayout(screens, screenGap);
  return Math.max(1, contentDuration + endPadding);
}
