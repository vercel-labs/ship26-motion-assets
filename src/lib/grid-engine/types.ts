export type BezierTuple = [number, number, number, number]

export type AspectRatio = 'landscape' | 'square' | 'portrait'

export interface GridConfig {
  aspectRatio: AspectRatio
  gridSize: number
  gutterPct: number      // gutter as % of cell size (0–50)
  emptyPct: number       // % of squares randomly removed (0–90)
  emptyPctBigSquare: number    // % of big squares (size 4/8, no symbol) removed
  emptyPctSmallSquare: number  // % of small squares (size 1/2, no symbol) removed
  emptyPctBigSymbol: number    // % of big symbols (size 4/8, has symbol) removed
  emptyPctSmallSymbol: number  // % of small symbols (size 1/2) removed
  subdiv8to4: number     // % of 8×8 squares to subdivide into 4×4 (0–100)
  subdiv4to2: number     // % of 4×4 squares to subdivide into 2×2 (0–100)
  subdiv2to1: number     // % of 2×2 squares to subdivide into 1×1 (0–100)
  borderSize: number     // px inset on each side of the square
  speedLarge: number     // ms per move for largest squares
  speedSmall: number     // ms per move for smallest symbols
  speedVariation: number // % random variation on speed (0–100)
  moveInterval: number
  moveVariation: number  // % random variation on move interval (0–100)
  smallMoveCount: number // extra small-symbol moves per tick (0–10)
  symbolLeash: number    // max distance symbols can stray from origin (0=unlimited)
  easing: BezierTuple    // cubic-bezier control points [x1, y1, x2, y2]
  paused: boolean
  mouseMode: boolean
  attractRadius: number
  attractStrength: number
  dissolveSpread: number
  charsPerCell: number   // characters along one edge of a 1×1 cell (3–24)
  charWeight: number     // font weight for ASCII characters (100–900)
  symbolSizeLg: number   // offset for large symbol size (-20 to +20)
  symbolSizeSm: number   // offset for small symbol size (-20 to +20)
  exclusionFalloff: number // cells of transition distance (0–20)
  brushSize: number        // brush radius in grid cells (1–6)
  teleportChance: number   // % chance a symbol teleports mid-move (0–100)
  logoSize: '1x' | '2x'   // logo square: 1x = 8 cells, 2x = 16 cells
  logoScale: number        // logo icon scale % (20–80)
  logoRow: number          // logo grid position row (-1 = not placed)
  logoCol: number          // logo grid position col
  squareSymbolPct: number  // % of size 4/8 squares that get a centered symbol (0–100)
  squareSymbolSize: number // symbol size as % of drawn square area (5–50)
  flickerEnabled: boolean  // master toggle for symbol flicker effect
  flickerMode: 'noise' | 'phase'
  flickerOpacity: number   // shared — dimmed opacity % (0–100)
  flickerSoftness: number  // shared — fade softness % (0=hard cut, 100=smooth)
  // Noise mode
  flickerNoiseScale: number   // spatial scale (0.01–1.0)
  flickerNoiseSpeed: number   // Z-axis animation speed (0.1–5.0)
  flickerNoiseThreshold: number // threshold for on/off (0–100%)
  // Phase mode
  flickerPhaseSpeed: number   // cycles per second (0.1–3.0)
  flickerPhaseSpread: number  // spatial phase variation (0–100)
  flickerPhaseAngle: number   // wave direction in degrees (0–360)
  flickerPhaseTurbulence: number // noise distortion on wave edge (0–100)
  flickerDutyCycle: number    // on-fraction of cycle (0–100%)
  loopMode: boolean        // seamless loop mode
  loopDuration: number     // loop cycle length in seconds
  seed: number             // master RNG seed for deterministic output
  color: string            // grid element color (hex, e.g. '#cccccc')
  overflow: number         // % the grid extends past each canvas edge (0–50)
}

export const DEFAULT_CONFIG: GridConfig = {
  aspectRatio: 'landscape',
  gridSize: 20,
  gutterPct: 5,
  emptyPct: 65,
  emptyPctBigSquare: 65,
  emptyPctSmallSquare: 65,
  emptyPctBigSymbol: 65,
  emptyPctSmallSymbol: 65,
  subdiv8to4: 50,
  subdiv4to2: 45,
  subdiv2to1: 40,
  borderSize: 0,
  speedLarge: 500,
  speedSmall: 150,
  speedVariation: 40,
  moveInterval: 200,
  moveVariation: 30,
  smallMoveCount: 3,
  symbolLeash: 4,
  easing: [0.25, 0.0, 0.15, 1.0],
  paused: true,
  mouseMode: false,
  attractRadius: 5,
  attractStrength: 0.8,
  dissolveSpread: 2000,
  charsPerCell: 8,
  charWeight: 400,
  symbolSizeLg: 0,
  symbolSizeSm: 12,
  exclusionFalloff: 0,
  brushSize: 2,
  teleportChance: 15,
  logoSize: '1x',
  logoScale: 50,
  logoRow: -1,
  logoCol: -1,
  squareSymbolPct: 50,
  squareSymbolSize: 8,
  flickerEnabled: false,
  flickerMode: 'noise',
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
  loopMode: false,
  loopDuration: 10,
  seed: 42,
  color: '#ffffff',
  overflow: 0,
}

/** Convert milliseconds to frames at the given FPS. */
export function msToFrames(ms: number, fps: number): number {
  return Math.round(ms / 1000 * fps)
}

/** Convert frames to milliseconds at the given FPS. */
export function framesToMs(frames: number, fps: number): number {
  return frames / fps * 1000
}
