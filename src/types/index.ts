import type { TextAnimationType } from "@/lib/text-animations";
import type { ScriptElement } from "@/lib/script-commands";

export type TextJustification = "left" | "center" | "right";

export type TextAnchor =
  | "top-left" | "top-center" | "top-right"
  | "middle-left" | "middle-center" | "middle-right"
  | "bottom-left" | "bottom-center" | "bottom-right";

/**
 * When `anchor` is undefined on a TextBox, behavior falls back to the legacy
 * justification-driven positioning (vertically centered, horizontal anchor
 * matching justification). This helper resolves either case to a concrete
 * anchor so render and editor code can use a single code path.
 */
export function resolveTextAnchor(tb: { anchor?: TextAnchor; justification: TextJustification }): TextAnchor {
  if (tb.anchor) return tb.anchor;
  return `middle-${tb.justification}` as TextAnchor;
}

/** Fraction of width/height to shift by for a CSS translate, given an anchor. */
export function getAnchorOffsetFractions(anchor: TextAnchor): { x: number; y: number } {
  const [v, h] = anchor.split("-") as ["top" | "middle" | "bottom", "left" | "center" | "right"];
  const x = h === "left" ? 0 : h === "right" ? -1 : -0.5;
  const y = v === "top" ? 0 : v === "bottom" ? -1 : -0.5;
  return { x, y };
}

export function getAnchorTranslate(anchor: TextAnchor): string {
  const { x, y } = getAnchorOffsetFractions(anchor);
  return `translate(${x * 100}%, ${y * 100}%)`;
}

export interface TextBox {
  id: string;
  content: string;
  xPercent: number;
  yPercent: number;
  justification: TextJustification;
  /** Which point of the text's bounding box sits at (xPercent, yPercent). Undefined = legacy justification-based placement. */
  anchor?: TextAnchor;
  fontSize: number;
  fontWeight: number;
  fontFamily: string;
  letterSpacing: number;
  lineHeight?: number;
  animationType: TextAnimationType;
  animationDelay: number;
  animationOutDelay?: number;
  animationDuration?: number;
  slideDirection: "left" | "right" | "up" | "down";
  revealInDisabled?: boolean;
  revealOutDisabled?: boolean;
  typewriterCursor?: boolean;
  hidden?: boolean;
}

export type RevealDirection = "in" | "out";
export type RevealWipeMode = "linear" | "random" | "noise";
export type RevealEasing = "linear" | "ease-in" | "ease-out" | "ease-in-out";

export interface ImageRevealConfig {
  enabled: boolean;
  direction: RevealDirection;
  wipeMode: RevealWipeMode;
  minBlockSize: number;
  maxBlockSize: number;
  sensitivityMin: number;
  sensitivityMax: number;
  bgCutoff: number;
  strokeEnabled: boolean;
  strokeColor: string;
  strokeWidthLarge: number;
  strokeWidthSmall: number;
  borderEnabled: boolean;
  borderInset: number;
  noiseScale: number;
  noiseSpeed: number;
  noiseStrength: number;
  noiseSeed: number;
  durationInFrames: number;
  delayInFrames: number;
  softZone: number;
  waveGap: number;
  overlapPercent: number;
  /** Time-domain easing applied to the IN/OUT progress curves. Defaults to "ease-in-out". */
  easing?: RevealEasing;
}

export function createDefaultRevealConfig(): ImageRevealConfig {
  return {
    enabled: false,
    direction: "in",
    wipeMode: "linear",
    minBlockSize: 4,
    maxBlockSize: 96,
    sensitivityMin: 15,
    sensitivityMax: 60,
    bgCutoff: 10,
    strokeEnabled: true,
    strokeColor: "#ffffff",
    strokeWidthLarge: 0.3,
    strokeWidthSmall: 0.05,
    borderEnabled: false,
    borderInset: 1,
    noiseScale: 150,
    noiseSpeed: 20,
    noiseStrength: 100,
    noiseSeed: 42,
    durationInFrames: 45,
    delayInFrames: 0,
    softZone: 100,
    waveGap: 120,
    overlapPercent: 30,
    easing: "ease-in-out",
  };
}

export interface ImageElement {
  id: string;
  src: string;
  xPercent: number;
  yPercent: number;
  scalePercent: number;
  reveal?: ImageRevealConfig;
  revealInDisabled?: boolean;
  revealOutDisabled?: boolean;
  revealInDelay?: number;
  revealOutDelay?: number;
  /** Per-image override for the pixel-reveal duration in frames. Falls back to the global revealConfig.durationInFrames when undefined. Smaller = faster. */
  revealDuration?: number;
  /** Per-image override for the pixel-reveal wipe mode. Falls back to the global revealConfig.wipeMode when undefined. */
  wipeMode?: RevealWipeMode;
  /** Width of the sharp inner ellipse, % of image width. Undefined = no mask. */
  fadeOvalSize?: number;
  /** Height of the sharp inner ellipse, % of image height. Falls back to fadeOvalSize when undefined (circle). */
  fadeOvalSizeY?: number;
  /** Horizontal offset of the oval center, % of image width. 0 = centered, +20 = 20% right. */
  fadeOvalOffsetX?: number;
  /** Vertical offset of the oval center, % of image height. 0 = centered, +20 = 20% down. */
  fadeOvalOffsetY?: number;
  /** Distance from oval edge to fully transparent, % of image dimension. Undefined = no mask. */
  fadeSize?: number;
  /** Show the blue dashed oval guideline in the editor. Defaults to true when undefined. Never renders in MP4 output. */
  fadeOvalGuide?: boolean;
  hidden?: boolean;
}

export interface PngSequenceElement {
  id: string;
  /** Directory path relative to public/, e.g. "/png-seqs/Ship26-reveal-v2" */
  folder: string;
  /** Filename prefix before the frame number, e.g. "Ship 26 DM " */
  filePrefix: string;
  /** First frame number in the sequence, e.g. 3000 */
  startFrame: number;
  /** Total number of frames */
  frameCount: number;
  /** FPS of the source sequence (used to match composition FPS) */
  fps: number;
  /** Playback speed multiplier (0.25 = quarter speed, 1 = normal, 4 = 4x) */
  speed: number;
  /** Delay before playback starts (in composition frames) */
  startDelay: number;
  /** Frames after the screen's natural start at which the sequence becomes visible. Negative = appear earlier during bleed. */
  inOffset?: number;
  /** Frames before the screen's natural end at which the sequence disappears. Negative = stay visible into bleed. */
  outOffset?: number;
  xPercent: number;
  yPercent: number;
  scalePercent: number;
  pixelated?: boolean;
  hidden?: boolean;
}

export interface SvgElement {
  id: string;
  src: string;
  xPercent: number;
  yPercent: number;
  scalePercent: number;
  revealInDisabled?: boolean;
  revealOutDisabled?: boolean;
  /** Staggered SVG reveal: duration in frames for the reveal spread */
  svgRevealDuration?: number;
  svgRevealInDisabled?: boolean;
  svgRevealOutDisabled?: boolean;
  /** Time offset in frames for the SVG reveal IN (negative = start earlier) */
  svgRevealDelay?: number;
  /** Time offset in frames for the SVG reveal OUT */
  svgRevealOutDelay?: number;
  /** Time offset for pixel reveal IN */
  revealInDelay?: number;
  /** Time offset for pixel reveal OUT */
  revealOutDelay?: number;
  /** Per-svg override for the pixel-reveal duration in frames. Falls back to the global revealConfig.durationInFrames when undefined. Smaller = faster. */
  revealDuration?: number;
  hidden?: boolean;
}

export interface ModuleElement {
  id: string;
  moduleId: string;
  props: Record<string, unknown>;
  xPercent: number;
  yPercent: number;
  scalePercent: number;
  hidden?: boolean;
}

export interface Screen {
  id: string;
  name: string;
  textBoxes: TextBox[];
  images: ImageElement[];
  pngSequences: PngSequenceElement[];
  svgs: SvgElement[];
  scripts: ScriptElement[];
  modules: ModuleElement[];
  durationInFrames: number;
  /** Manual exclusion mask at grid-cell resolution. 1 = excluded, 0 = normal */
  exclusionMask?: number[][];
  /** Per-screen offset (in frames) applied to the mask transition AFTER this screen.
   *  Negative = transition starts earlier, positive = starts later. Default 0. */
  maskTransitionOffset?: number;
  /** Per-screen override for the duration (in frames) of the mask transition AFTER this screen.
   *  Falls back to gridBackground.maskTransitionDuration when undefined. */
  maskTransitionDuration?: number;
  /** Element IDs in render order (first = bottom, last = top). Auto-generated if absent. */
  contentOrder: string[];
}

export interface StyleConfig {
  primaryColor: string;
  secondaryColor: string;
  backgroundColor: string;
  textColor: string;
  accentColor: string;
  fontFamily: string;
  patternStyle: "dots" | "grid" | "lines" | "waves" | "none";
  transitionSpeed: number;
}

export function createTextBox(content = "Text", xPercent = 50, yPercent = 50): TextBox {
  return {
    id: crypto.randomUUID(),
    content,
    xPercent,
    yPercent,
    justification: "center",
    fontSize: 88,
    fontWeight: 400,
    fontFamily: "Geist Mono",
    letterSpacing: -0.02,
    animationType: "none",
    animationDelay: 0,
    slideDirection: "left",
  };
}

export function createImageElement(src = "/img/Speaker Image.png"): ImageElement {
  return {
    id: crypto.randomUUID(),
    src,
    xPercent: 50,
    yPercent: 50,
    scalePercent: 30,
  };
}

export function createPngSequenceElement(
  folder = "/png-seqs/Ship26-reveal-v2",
  filePrefix = "Ship 26 DM ",
  startFrame = 3000,
  frameCount = 110,
): PngSequenceElement {
  return {
    id: crypto.randomUUID(),
    folder,
    filePrefix,
    startFrame,
    frameCount,
    fps: 60,
    speed: 1,
    startDelay: 0,
    xPercent: 50,
    yPercent: 50,
    scalePercent: 100,
  };
}

export function createSvgElement(src = "/svg/vercel-logotype.svg"): SvgElement {
  return {
    id: crypto.randomUUID(),
    src,
    xPercent: 50,
    yPercent: 50,
    scalePercent: 38,
  };
}

export function createModuleElement(moduleId: string, defaultProps: Record<string, unknown>): ModuleElement {
  return {
    id: crypto.randomUUID(),
    moduleId,
    props: { ...defaultProps },
    xPercent: 50,
    yPercent: 50,
    scalePercent: 50,
  };
}

export function createScreen(name = "New Screen", content = "Text"): Screen {
  return {
    id: crypto.randomUUID(),
    name,
    textBoxes: [createTextBox(content)],
    images: [],
    pngSequences: [],
    svgs: [],
    scripts: [],
    modules: [],
    durationInFrames: 75,
    contentOrder: [],
  };
}

export const DEFAULT_SCREENS: Screen[] = [
  { id: "1", name: "Intro", textBoxes: [], images: [], pngSequences: [{ id: "1ps", folder: "/png-seqs/Ship26-reveal-v2", filePrefix: "Ship 26 DM ", startFrame: 3000, frameCount: 110, fps: 60, speed: 1, startDelay: 0, xPercent: 50, yPercent: 50, scalePercent: 100 }], svgs: [], scripts: [], modules: [], durationInFrames: 75, contentOrder: [] },
  { id: "2", name: "Tagline", textBoxes: [{ id: "2a", content: "SHIP WHAT\u2019S NEXT\nLEARN TO BUILD, DEPLOY,\nAND SCALE YOUR AGENTS.\nVERCEL.COM/SHIP", xPercent: 8.3, yPercent: 72.6, justification: "left", fontSize: 36, fontWeight: 400, fontFamily: "Geist Mono", letterSpacing: -0.01, animationType: "none", animationDelay: 0, slideDirection: "left" }, { id: "2b", content: "[OK] 17.26\n[OK] OUTERNET\n[OK] LDN\n[OK] W1 3DJ", xPercent: 67.2, yPercent: 72.6, justification: "left", fontSize: 36, fontWeight: 400, fontFamily: "Geist Mono", letterSpacing: -0.01, animationType: "none", animationDelay: 0, slideDirection: "left" }], images: [], pngSequences: [], svgs: [{ id: "2svg", src: "/svg/vercel-ship-logo.svg", xPercent: 24.3, yPercent: 50, scalePercent: 31 }], scripts: [], modules: [], durationInFrames: 75, contentOrder: [] },
  { id: "3", name: "Speaker", textBoxes: [{ id: "3a", content: "GUILLERMO RAUCH\nFOUNDER, VERCEL", xPercent: 8.3, yPercent: 78.3, justification: "left", fontSize: 36, fontWeight: 400, fontFamily: "Geist Mono", letterSpacing: -0.01, animationType: "none", animationDelay: 0, slideDirection: "left" }], images: [{ id: "3img", src: "/img/guillermo-rauch.png", xPercent: 50, yPercent: 45, scalePercent: 78 }], pngSequences: [], svgs: [], scripts: [], modules: [], durationInFrames: 75, contentOrder: [] },
  { id: "4", name: "URL", textBoxes: [{ id: "4a", content: "vercel.com/ship", xPercent: 50, yPercent: 50, justification: "center", fontSize: 88, fontWeight: 400, fontFamily: "Geist Mono", letterSpacing: -0.02, animationType: "none", animationDelay: 0, slideDirection: "left" }], images: [], pngSequences: [], svgs: [], scripts: [], modules: [], durationInFrames: 75, contentOrder: [] },
  { id: "5", name: "Outro", textBoxes: [], images: [], pngSequences: [], svgs: [{ id: "5svg", src: "/svg/vercel-logotype.svg", xPercent: 50, yPercent: 50, scalePercent: 38 }], scripts: [], modules: [], durationInFrames: 75, contentOrder: [] },
];

export type GridEndBehavior = "fill" | "fadeOut";

export interface GeneralConfig {
  gridEnabled: boolean;
  gridSize: number;
  gridColor: string;
  gridSeed: number;
  gridOverflow: number;
  gridLoop: boolean;
  maskTransitionDuration: number;
  maskTransitionOverlap: number;
  /** Frames to hold the union (A ∪ B) of the leaving and incoming exclusion
   *  masks between the two stagger phases. Default 1. Set 0 to disable the
   *  union step and use the legacy single-transition behavior. */
  maskUnionHoldFrames?: number;
  gridEndBehavior: GridEndBehavior;
  gridFadeInDuration?: number;
  gridFadeOutDuration?: number;
}

export const DEFAULT_GENERAL_CONFIG: GeneralConfig = {
  gridEnabled: true,
  gridSize: 20,
  gridColor: "#cccccc",
  gridSeed: 42,
  gridOverflow: 15,
  gridLoop: true,
  maskTransitionDuration: 15,
  maskTransitionOverlap: 50,
  maskUnionHoldFrames: 1,
  gridEndBehavior: "fill",
};

export interface RevealConfig {
  enabled: boolean;
  wipeMode: RevealWipeMode;
  minBlockSize: number;
  maxBlockSize: number;
  sensitivityMin: number;
  sensitivityMax: number;
  bgCutoff: number;
  strokeEnabled: boolean;
  strokeColor: string;
  strokeWidthLarge: number;
  strokeWidthSmall: number;
  borderEnabled: boolean;
  borderInset: number;
  noiseScale: number;
  noiseSpeed: number;
  noiseStrength: number;
  noiseSeed: number;
  durationInFrames: number;
  softZone: number;
  waveGap: number;
  overlapPercent: number;
  /** Time-domain easing applied to the IN/OUT progress curves. Defaults to "ease-in-out". */
  easing?: RevealEasing;
}

export function createDefaultRevealGlobalConfig(): RevealConfig {
  return {
    enabled: false,
    wipeMode: "linear",
    minBlockSize: 4,
    maxBlockSize: 96,
    sensitivityMin: 15,
    sensitivityMax: 60,
    bgCutoff: 10,
    strokeEnabled: true,
    strokeColor: "#ffffff",
    strokeWidthLarge: 0.3,
    strokeWidthSmall: 0.05,
    borderEnabled: false,
    borderInset: 1,
    noiseScale: 150,
    noiseSpeed: 20,
    noiseStrength: 100,
    noiseSeed: 42,
    durationInFrames: 45,
    softZone: 100,
    waveGap: 120,
    overlapPercent: 30,
    easing: "ease-in-out",
  };
}

export type BezierTuple = [number, number, number, number];

export interface ContentExclusionRect {
  xPx: number;
  yPx: number;
  widthPx: number;
  heightPx: number;
  /** Image/SVG source for brightness analysis — if set, rect will be refined with a mask */
  mediaSrc?: string;
  /** Brightness mask at grid-cell resolution — true = has bright content (should exclude) */
  mask?: boolean[][];
}

export interface ExclusionSnapshot {
  fromFrame: number;
  toFrame: number;
  rects: ContentExclusionRect[];
  /** Pre-painted mask for manual mask mode (overrides rects when present) */
  rawMask?: number[][];
  /** Stagger window (in frames) for the mask transition entering this snapshot.
   *  Falls back to maskTransitionDuration when absent. Use this on snapshots
   *  with a short fixed window (e.g. END fade-out) so the stagger fits within. */
  staggerFrames?: number;
}

export interface GridBackgroundConfig {
  enabled: boolean;
  // Layout
  gridSize: number;
  gutterPct: number;
  emptyPct: number;
  emptyPctBigSquare?: number;
  emptyPctSmallSquare?: number;
  emptyPctBigSymbol?: number;
  emptyPctSmallSymbol?: number;
  borderSize: number;
  charsPerCell: number;
  charWeight: number;
  // Subdivision
  subdiv8to4: number;
  subdiv4to2: number;
  subdiv2to1: number;
  // Square Symbols
  squareSymbolPct: number;
  squareSymbolSize: number;
  symbolSizeLg: number;
  symbolSizeSm: number;
  // Speed
  speedLarge: number;
  speedSmall: number;
  speedVariation: number;
  moveInterval: number;
  moveVariation: number;
  smallMoveCount: number;
  teleportChance: number;
  symbolLeash: number;
  // Loop
  loop: boolean;
  // Easing
  easing: number[];
  // Flicker
  flickerEnabled: boolean;
  flickerMode: "noise" | "phase";
  flickerOpacity: number;
  flickerSoftness: number;
  flickerNoiseScale: number;
  flickerNoiseSpeed: number;
  flickerNoiseThreshold: number;
  flickerPhaseSpeed: number;
  flickerPhaseSpread: number;
  flickerPhaseAngle: number;
  flickerPhaseTurbulence: number;
  flickerDutyCycle: number;
  // Logo
  logoSize: "1x" | "2x";
  logoScale: number;
  logoRow: number;
  logoCol: number;
  // Seed
  seed: number;
  // Color
  gridColor?: string;
  // Overflow
  overflow: number;
  // Content exclusion
  contentExclusionEnabled: boolean;
  exclusionMode: "auto" | "mask";
  exclusionFalloff: number;
  exclusionPadding: number;
  exclusionAnticipation: number;
  maskBrushSize: number;
  maskExpansion: number;
  maskTransitionDuration: number;
  maskTransitionOverlap: number;
  /** Frames to hold the union (A ∪ B) of leaving and incoming exclusion masks
   *  between the two stagger phases. Default 1. 0 disables the union step. */
  maskUnionHoldFrames?: number;
  gridEndBehavior: GridEndBehavior;
  gridFadeInDuration?: number;
  gridFadeOutDuration?: number;
}

export function createDefaultGridBackgroundConfig(): GridBackgroundConfig {
  return {
    enabled: false,
    gridSize: 20,
    gutterPct: 5,
    emptyPct: 65,
    borderSize: 0,
    charsPerCell: 8,
    charWeight: 400,
    subdiv8to4: 50,
    subdiv4to2: 45,
    subdiv2to1: 40,
    squareSymbolPct: 50,
    squareSymbolSize: 8,
    symbolSizeLg: 0,
    symbolSizeSm: 12,
    speedLarge: 500,
    speedSmall: 150,
    speedVariation: 40,
    moveInterval: 200,
    moveVariation: 30,
    smallMoveCount: 3,
    teleportChance: 15,
    symbolLeash: 4,
    loop: true,
    easing: [0.25, 0.0, 0.15, 1.0],
    flickerEnabled: false,
    flickerMode: "noise",
    flickerOpacity: 50,
    flickerSoftness: 0,
    flickerNoiseScale: 0.1,
    flickerNoiseSpeed: 1.0,
    flickerNoiseThreshold: 50,
    flickerPhaseSpeed: 1.0,
    flickerPhaseSpread: 1.0,
    flickerPhaseAngle: 135,
    flickerPhaseTurbulence: 0,
    flickerDutyCycle: 55,
    logoSize: "1x",
    logoScale: 50,
    logoRow: -1,
    logoCol: -1,
    seed: 42,
    contentExclusionEnabled: true,
    exclusionMode: "auto",
    exclusionFalloff: 3,
    exclusionPadding: 1,
    exclusionAnticipation: 10,
    maskBrushSize: 3,
    maskExpansion: 0,
    maskTransitionDuration: 15,
    maskTransitionOverlap: 50,
    maskUnionHoldFrames: 1,
    overflow: 15,
    gridEndBehavior: "fill",
  };
}

export interface DevConfig {
  textAnimationDuration: number;
  textScramble: boolean;
  textScrambleDuration: number;
  textScrambleSymbolPct: number;
  textScrambleStep: number;
  posterizeFrames: number;
  endPadding: number;
  screenGap: number;
  reveal: RevealConfig;
  gridBackground: GridBackgroundConfig;
}

export const DEFAULT_DEV_CONFIG: DevConfig = {
  textAnimationDuration: 15,
  textScramble: false,
  textScrambleDuration: 10,
  textScrambleSymbolPct: 50,
  textScrambleStep: 2,
  posterizeFrames: 1,
  endPadding: 0,
  screenGap: 0,
  reveal: createDefaultRevealGlobalConfig(),
  gridBackground: createDefaultGridBackgroundConfig(),
};

export const DEFAULT_STYLE: StyleConfig = {
  primaryColor: "#ffffff",
  secondaryColor: "#a1a1aa",
  backgroundColor: "#09090b",
  textColor: "#fafafa",
  accentColor: "#3b82f6",
  fontFamily: "Inter",
  patternStyle: "grid",
  transitionSpeed: 1,
};
