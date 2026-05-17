import { createNoise2D, createNoise3D } from 'simplex-noise'
import { cubicBezier, type EasingFn } from './easings'
import { type GridConfig } from './types'

// ── Types ─────────────────────────────────────────────────────────────────────

type ShapeKind = 'triangle' | 'square' | 'circle'

interface SquareData {
  row: number  // anchor top-left
  col: number
  size: number // 1, 2, or 4
  symbol?: ShapeKind  // shape for size-1 cells
  symbolSmall?: boolean  // true = smaller symbol variant
  originRow?: number  // birth position for leash
  originCol?: number
}

interface Move {
  id: string
  size: number
  fr: number; fc: number
  tr: number; tc: number
  targetKeys: string[]  // newly occupied cells to claim in `targeted`
}

interface Anim extends Move {
  t0: number
  dur: number
  teleportAt?: number    // timestamp when element vanishes mid-move
  teleportReplay?: TeleportData  // recorded teleport data for deterministic replay
  visualBlink?: boolean  // fade out/in effect without position change
  spawning?: boolean     // slide-in spawn anim (fade in)
  clearSource?: boolean  // false = don't clear fr/fc from grid on completion
}

interface TeleportData {
  destRow: number; destCol: number
  spawnFromRow: number; spawnFromCol: number
  spawnDur: number
}

interface RecordedMove {
  id: string; size: number
  fr: number; fc: number; tr: number; tc: number; dur: number
  teleport?: TeleportData
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function key(r: number, c: number) { return r + ',' + c }

function shuffle<T>(arr: T[], rng: () => number = Math.random): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

function mulberry32(seed: number): () => number {
  let s = seed | 0
  return () => {
    s = s + 0x6D2B79F5 | 0
    let t = Math.imul(s ^ s >>> 15, 1 | s)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}

// ── Engine ────────────────────────────────────────────────────────────────────

export class GridEngine {
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private cfg: GridConfig

  // Pool holds ALL squares after subdivision (before removal).
  // `removed` tracks which IDs are hidden by emptyPct.
  // `squares` = pool − removed  (the active/visible set).
  private pool = new Map<string, SquareData>()
  private removed = new Set<string>()

  private grid: (string | null)[][] = []
  private squares = new Map<string, SquareData>()
  private anims: Anim[] = []
  private busy = new Set<string>()
  private targeted = new Set<string>()

  // Computed grid dimensions
  private cols = 0
  private rows = 0

  // CSS-pixel dimensions (layout, drawing)
  private cssW = 0
  private cssH = 0
  private cellSz = 0
  private offX = 0
  private offY = 0

  private noise2D!: ReturnType<typeof createNoise2D>
  private noise3D!: ReturnType<typeof createNoise3D>
  private easeFn!: EasingFn
  private idCtr = 0
  private rafId: number | null = null
  private lastScheduledAt = -Infinity
  private cursorGrid: { row: number; col: number } | null = null

  // Exclusion mask
  private rawMask: number[][] = []   // painted cells: 0 or 1
  private mask: number[][] = []      // with falloff: 0.0–1.0

  // Logo placement
  private logoPlaceMode = false
  private logoCursor: { row: number; col: number } | null = null
  private onLogoPlaced: ((row: number, col: number) => void) | null = null

  private brushMode = false
  private brushDown = false
  private brushErasing = false
  private maskCanvas: HTMLCanvasElement | null = null
  private maskDirty = false
  private brushCursor: { row: number; col: number } | null = null

  // Loop state
  private loopStartTime = 0
  private loopSnapshots = new Map<string, { row: number; col: number }>()
  private loopPhase: 'normal' | 'recording' | 'forward' | 'reversing' = 'normal'
  private loopProgress = 0
  private loopSeed = 42
  private masterRng!: () => number
  private rng: (() => number) | null = null
  private lastProgressUpdate = 0
  onLoopProgress: ((progress: number) => void) | null = null

  // Record & reverse: batches of moves recorded during forward half
  private loopRecording: RecordedMove[][] = []
  private currentRecordBatch: RecordedMove[] = []
  private loopReplayIndex = 0
  private pendingTeleportRecords = new Map<string, RecordedMove>()

  // Anti-repetition: track each square's previous position to avoid back-and-forth
  private lastFrom = new Map<string, string>()
  // Limit to one teleport per scheduling tick
  private teleportUsedThisTick = false

  // Flicker state
  private flickerCurrents = new Map<string, number>()

  // Pre-allocated map for animation positions (avoids GC per frame)
  private animPositions = new Map<string, { x: number; y: number; opacity: number }>()

  // Content exclusion: staggered hide/show
  private contentHidden = new Set<string>()
  private pendingHides: Array<{ id: string; at: number }> = []
  private pendingShows: Array<{ id: string; at: number }> = []
  private staggerDuration = 300 // ms spread for random stagger transitions

  // Color RGB components parsed from hex
  private colorR = 250
  private colorG = 250
  private colorB = 250

  // Time tracking (set by renderFrame, used instead of performance.now())
  private currentTime = 0

  // Dissolve state
  private dissolveDir: 'out' | 'in' | null = null
  private dissolveT0 = 0
  private dissolveDelays = new Map<string, number>()
  private dissolved = false

  private interactive: boolean

  constructor(canvas: HTMLCanvasElement, cfg: GridConfig, opts?: { interactive?: boolean }) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
    this.cfg = { ...cfg }
    this.interactive = opts?.interactive ?? true
    this.easeFn = cubicBezier(...cfg.easing)
    // Parse hex color to RGB
    const hex = (cfg.color || '#ffffff').replace('#', '')
    this.colorR = parseInt(hex.substring(0, 2), 16) || 250
    this.colorG = parseInt(hex.substring(2, 4), 16) || 250
    this.colorB = parseInt(hex.substring(4, 6), 16) || 250
    this.masterRng = mulberry32(cfg.seed)
    this.noise2D = createNoise2D(this.masterRng)
    this.noise3D = createNoise3D(this.masterRng)
    if (this.interactive) {
      this.canvas.addEventListener('mousemove', this.onMouseMove)
      this.canvas.addEventListener('mouseleave', this.onMouseLeave)
      this.canvas.addEventListener('pointerdown', this.onBrushDown)
      this.canvas.addEventListener('pointermove', this.onBrushMove)
      this.canvas.addEventListener('pointerup', this.onBrushUp)
      this.canvas.addEventListener('contextmenu', (e) => e.preventDefault())
      this.resize()
      this.initGrid()
    }
  }

  // ── Seeded random ────────────────────────────────────────────────────────────

  private random(): number {
    if (this.cfg.loopMode && this.rng) return this.rng()
    return this.masterRng()
  }

  // ── Public API ──────────────────────────────────────────────────────────────


  start(): void {
    if (this.rafId !== null) return
    this.rafId = requestAnimationFrame(this.loop)
  }

  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
  }

  resize(): void {
    const dpr = window.devicePixelRatio || 1
    const panelW = 284
    const vw = window.innerWidth - panelW
    const vh = window.innerHeight
    // Determine target aspect ratio
    const { aspectRatio } = this.cfg
    const ar = aspectRatio === 'landscape' ? 16 / 9
             : aspectRatio === 'portrait'  ? 9 / 16
             : 1
    // Fit within 85% of remaining viewport while maintaining the aspect ratio
    const maxW = vw * 0.85
    const maxH = vh * 0.85
    if (maxW / maxH > ar) {
      // Height-constrained
      this.cssH = Math.floor(maxH)
      this.cssW = Math.floor(maxH * ar)
    } else {
      // Width-constrained
      this.cssW = Math.floor(maxW)
      this.cssH = Math.floor(maxW / ar)
    }
    this.canvas.style.width  = this.cssW + 'px'
    this.canvas.style.height = this.cssH + 'px'
    this.canvas.width  = Math.round(this.cssW * dpr)
    this.canvas.height = Math.round(this.cssH * dpr)
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    this.calcLayout()
  }

  /** Set explicit canvas dimensions (for Remotion / non-interactive use). */
  setSize(width: number, height: number, dpr = 1): void {
    this.cssW = width
    this.cssH = height
    this.canvas.width  = Math.round(width * dpr)
    this.canvas.height = Math.round(height * dpr)
    this.canvas.style.width  = width + 'px'
    this.canvas.style.height = height + 'px'
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    this.calcLayout()
  }

  /** Reset to initial state — all 4×4 squares. */
  resetGrid(): void {
    this.initGrid()
  }

  /** Start or restart the loop from current positions. */
  startLoop(): void {
    this.snapshotPositions()
    this.rng = mulberry32(this.loopSeed)
    this.loopStartTime = -1
    this.loopPhase = 'recording'
    this.loopProgress = 0
    this.loopRecording = []
    this.currentRecordBatch = []
    this.loopReplayIndex = 0
    this.pendingTeleportRecords.clear()
    this.lastScheduledAt = -Infinity
  }

  /** Reset the loop — snap all squares home and restart cycle. */
  resetLoop(): void {
    this.anims = []
    this.busy.clear()
    this.targeted.clear()
    this.forceSnapAll()
    this.rng = mulberry32(this.loopSeed)
    this.loopStartTime = -1
    this.loopPhase = 'recording'
    this.loopProgress = 0
    this.loopRecording = []
    this.currentRecordBatch = []
    this.loopReplayIndex = 0
    this.pendingTeleportRecords.clear()
    this.lastScheduledAt = -Infinity
    this.lastFrom.clear()
    // Keep contentHidden across loop reset — the mask application at frame 0
    // will reconcile any differences instantly, avoiding a visible jump
    this.pendingHides = []
    this.pendingShows = []
    if (this.onLoopProgress) this.onLoopProgress(0)
  }

  /** Stop the loop and revert to normal mode. */
  stopLoop(): void {
    this.loopPhase = 'normal'
    this.loopProgress = 0
    this.loopStartTime = 0
    this.rng = null
    this.loopSnapshots.clear()
    this.loopRecording = []
    this.pendingTeleportRecords.clear()
    if (this.onLoopProgress) this.onLoopProgress(0)
  }


  triggerDissolve(): void {
    const dir = this.dissolved ? 'in' : 'out'
    this.dissolveDir = dir
    this.dissolveT0 = this.currentTime
    this.dissolveDelays.clear()

    const spread = this.cfg.dissolveSpread
    const { charsPerCell } = this.cfg
    for (const [id, sq] of this.squares) {
      const span = sq.size * this.cellSz + (sq.size - 1) * this.gutter
      const drawSz = Math.max(8, span - 2 * this.cfg.borderSize)
      const maxSqSize = 8
      const n = Math.max(2, Math.round(charsPerCell * sq.size / maxSqSize))
      const nCols = n
      const nRows = n

      for (let r = 0; r < nRows; r++) {
        for (let c = 0; c < nCols; c++) {
          const isTop = r === 0, isBot = r === nRows - 1
          const isLeft = c === 0, isRight = c === nCols - 1
          if (!isTop && !isBot && !isLeft && !isRight) continue
          this.dissolveDelays.set(`${id}:${r},${c}`, this.random() * spread)
        }
      }
    }
  }

  isFullyDissolved(): boolean {
    return this.dissolved
  }

  updateConfig(partial: Partial<GridConfig>): void {
    const needsReinit =
      ('aspectRatio' in partial && partial.aspectRatio !== this.cfg.aspectRatio) ||
      ('gridSize' in partial && partial.gridSize !== this.cfg.gridSize) ||
      ('subdiv8to4' in partial && partial.subdiv8to4 !== this.cfg.subdiv8to4) ||
      ('subdiv4to2' in partial && partial.subdiv4to2 !== this.cfg.subdiv4to2) ||
      ('subdiv2to1' in partial && partial.subdiv2to1 !== this.cfg.subdiv2to1) ||
      ('logoRow' in partial) || ('logoCol' in partial) || ('logoSize' in partial)

    const needsRemoval =
      ('emptyPct' in partial && partial.emptyPct !== this.cfg.emptyPct)

    const needsLayout =
      ('gutterPct' in partial && partial.gutterPct !== this.cfg.gutterPct) ||
      ('borderSize' in partial && partial.borderSize !== this.cfg.borderSize) ||
      ('overflow' in partial)

    Object.assign(this.cfg, partial)

    if ('easing' in partial) this.easeFn = cubicBezier(...this.cfg.easing)

    if ('color' in partial) {
      const hex = (this.cfg.color || '#ffffff').replace('#', '')
      this.colorR = parseInt(hex.substring(0, 2), 16) || 250
      this.colorG = parseInt(hex.substring(2, 4), 16) || 250
      this.colorB = parseInt(hex.substring(4, 6), 16) || 250
    }

    if ('exclusionFalloff' in partial) {
      this.computeFalloff()
      this.rebuildMaskCanvas()
      this.rebuildGrid()
    }

    if (needsReinit) {
      this.resize()
      this.initGrid()
    } else {
      if (needsRemoval) this.applyRemoval()
      if (needsLayout) this.calcLayout()
    }

    if (partial.paused === false || 'moveInterval' in partial || 'mouseMode' in partial) {
      this.lastScheduledAt = -Infinity
    }


    if (partial.mouseMode === false) {
      this.cursorGrid = null
    }

    // Loop mode toggling
    if ('loopMode' in partial) {
      if (this.cfg.loopMode) {
        this.startLoop()
      } else {
        this.stopLoop()
      }
    }
  }

  // ── Layout ──────────────────────────────────────────────────────────────────

  private computeGridDims(): void {
    const { aspectRatio, gridSize } = this.cfg
    // Double the internal resolution so base-8 squares have 4 subdivision levels.
    // Round to nearest multiple of 8 so all cells are filled by 8×8 blocks.
    const round8 = (n: number) => Math.max(8, Math.round(n / 8) * 8)
    const g = gridSize * 2
    if (aspectRatio === 'landscape') {
      this.rows = round8(g)
      this.cols = round8(g * 16 / 9)
    } else if (aspectRatio === 'portrait') {
      this.cols = round8(g)
      this.rows = round8(g * 16 / 9)
    } else {
      this.cols = round8(g)
      this.rows = round8(g)
    }
  }

  private gutter = 0

  private calcLayout(): void {
    this.computeGridDims()
    const { cols, rows } = this
    const { gutterPct, overflow } = this.cfg
    // Compute cell size based on a virtual canvas scaled by overflow.
    // Larger virtual canvas = bigger cells = grid extends past real canvas edges.
    const overflowScale = 1 + (overflow ?? 0) / 100
    const shortSide = Math.min(this.cssW, this.cssH) * overflowScale
    const shortCount = Math.min(cols, rows)
    const denom = shortCount + (shortCount - 1) * gutterPct / 100
    this.cellSz = Math.max(4, Math.floor(shortSide / denom))
    this.gutter = Math.round(this.cellSz * gutterPct / 100)
    // Center the grid — with overflow, tw/th > canvas so offX/offY go negative
    const tw = cols * this.cellSz + (cols - 1) * this.gutter
    const th = rows * this.cellSz + (rows - 1) * this.gutter
    this.offX = Math.floor((this.cssW - tw) / 2)
    this.offY = Math.floor((this.cssH - th) / 2)
  }

  private cellPx(r: number, c: number) {
    return {
      x: this.offX + c * (this.cellSz + this.gutter),
      y: this.offY + r * (this.cellSz + this.gutter),
    }
  }

  // ── Grid init ───────────────────────────────────────────────────────────────

  private initGrid(): void {
    const { cols, rows } = this

    this.pool.clear()
    this.removed.clear()
    this.squares.clear()
    this.anims   = []
    this.busy.clear()
    this.targeted.clear()
    this.idCtr = 0
    this.lastScheduledAt = -Infinity

    this.grid = Array.from({ length: rows }, () => new Array<string | null>(cols).fill(null))

    // Init mask if dimensions changed
    if (this.rawMask.length !== rows || (this.rawMask[0] && this.rawMask[0].length !== cols)) {
      this.initMask()
    }

    // Fill with 8×8 squares where they fit
    const S = 8
    for (let r = 0; r <= rows - S; r += S) {
      for (let c = 0; c <= cols - S; c += S) {
        const id = 's' + (this.idCtr++)
        const sq: SquareData = { row: r, col: c, size: S }
        this.pool.set(id, sq)
      }
    }

    // Fill leftover columns with smaller squares
    const usedCols = Math.floor(cols / S) * S
    const usedRows = Math.floor(rows / S) * S
    // Rightmost strip
    if (usedCols < cols) {
      this.fillStrip(0, usedCols, rows, cols)
    }
    // Bottom strip (excluding already-filled right corner)
    if (usedRows < rows) {
      this.fillStrip(usedRows, 0, rows, usedCols)
    }

    // Auto-subdivide: keep subdividing until no more can be done at the given pct
    this.autoSubdivide()

    // Remove squares inside exclusion zones
    this.computeFalloff()
    for (const [id, sq] of this.pool) {
      if (this.isExcluded(sq.row, sq.col, sq.size)) {
        this.pool.delete(id)
      }
    }

    // Remove squares overlapping the logo
    if (this.cfg.logoRow >= 0) {
      const LS = this.getLogoCellSize()
      const lr = this.cfg.logoRow, lc = this.cfg.logoCol
      for (const [id, sq] of this.pool) {
        if (sq.row + sq.size > lr && sq.row < lr + LS && sq.col + sq.size > lc && sq.col < lc + LS) {
          this.pool.delete(id)
        }
      }
    }

    this.applyRemoval()

  }

  private autoSubdivide(): void {
    this.noise2D = createNoise2D()
    const shapes: ShapeKind[] = ['triangle', 'square', 'circle']
    const pick = () => shapes[Math.floor(this.random() * shapes.length)]

    const subdividePass = (fromSize: number, freq: number, pct: number) => {
      if (pct <= 0) return
      const half = fromSize / 2
      const candidates = [...this.pool.entries()].filter(([, sq]) => sq.size === fromSize)
      // Sort by noise value, subdivide the top pct%
      const scored = candidates.map(([id, sq]) => ({
        id, sq,
        n: this.noise2D((sq.col + half) * freq, (sq.row + half) * freq),
      }))
      scored.sort((a, b) => b.n - a.n)
      const count = Math.round(scored.length * pct / 100)
      for (let i = 0; i < count; i++) {
        const { id, sq } = scored[i]
        this.pool.delete(id)
        this.removed.delete(id)
        for (let dr = 0; dr < 2; dr++)
          for (let dc = 0; dc < 2; dc++)
            this.pool.set('s' + (this.idCtr++), { row: sq.row + dr * half, col: sq.col + dc * half, size: half })
      }
    }

    subdividePass(8, 0.06, this.cfg.subdiv8to4)
    subdividePass(4, 0.10, this.cfg.subdiv4to2)
    subdividePass(2, 0.18, this.cfg.subdiv2to1)

    // Assign shapes and origin to all symbol cells (size ≤ 2)
    for (const [, sq] of this.pool) {
      if (sq.size <= 2) {
        if (!sq.symbol) sq.symbol = pick()
        sq.originRow = sq.row
        sq.originCol = sq.col
      }
      if (sq.size === 1) sq.symbolSmall = true
    }

    // Optionally assign shapes to large squares (size 4/8)
    if (this.cfg.squareSymbolPct > 0) {
      for (const [, sq] of this.pool) {
        if (sq.size >= 4 && this.random() * 100 < this.cfg.squareSymbolPct) {
          sq.symbol = pick()
        }
      }
    }

    this.flickerCurrents.clear()
  }

  /** Fill a rectangular region with the largest squares that fit (2 then 1). */
  private fillStrip(r0: number, c0: number, r1: number, c1: number): void {
    const taken = new Set<string>()

    // Try 2×2
    for (let r = r0; r + 1 < r1; r += 2) {
      for (let c = c0; c + 1 < c1; c += 2) {
        const id = 's' + (this.idCtr++)
        this.pool.set(id, { row: r, col: c, size: 2 })
        for (let dr = 0; dr < 2; dr++)
          for (let dc = 0; dc < 2; dc++)
            taken.add(key(r + dr, c + dc))
      }
    }

    // Fill remaining with 1×1
    for (let r = r0; r < r1; r++) {
      for (let c = c0; c < c1; c++) {
        if (taken.has(key(r, c))) continue
        const id = 's' + (this.idCtr++)
        this.pool.set(id, { row: r, col: c, size: 1 })
      }
    }
  }

  // ── Removal (dynamic) ──────────────────────────────────────────────────────

  private applyRemoval(): void {
    // Stop running animations
    this.anims = []
    this.busy.clear()
    this.targeted.clear()

    this.removed.clear()

    const hasPerType = (
      this.cfg.emptyPctBigSquare !== undefined ||
      this.cfg.emptyPctSmallSquare !== undefined ||
      this.cfg.emptyPctBigSymbol !== undefined ||
      this.cfg.emptyPctSmallSymbol !== undefined
    )

    if (hasPerType) {
      // Per-type removal
      const buckets: { big_square: [string, SquareData][]; small_square: [string, SquareData][]; big_symbol: [string, SquareData][]; small_symbol: [string, SquareData][] } = {
        big_square: [], small_square: [], big_symbol: [], small_symbol: [],
      }
      for (const entry of this.pool.entries()) {
        const sq = entry[1]
        const isBig = sq.size >= 4
        const hasSymbol = !!sq.symbol
        if (isBig && !hasSymbol) buckets.big_square.push(entry)
        else if (isBig && hasSymbol) buckets.big_symbol.push(entry)
        else if (!isBig && !hasSymbol) buckets.small_square.push(entry)
        else buckets.small_symbol.push(entry)
      }

      const removeBucket = (bucket: [string, SquareData][], pct: number) => {
        const count = Math.round(bucket.length * pct / 100)
        shuffle(bucket, () => this.random())
        for (let i = 0; i < count && i < bucket.length; i++) {
          this.removed.add(bucket[i][0])
        }
      }

      removeBucket(buckets.big_square, this.cfg.emptyPctBigSquare ?? this.cfg.emptyPct)
      removeBucket(buckets.small_square, this.cfg.emptyPctSmallSquare ?? this.cfg.emptyPct)
      removeBucket(buckets.big_symbol, this.cfg.emptyPctBigSymbol ?? this.cfg.emptyPct)
      removeBucket(buckets.small_symbol, this.cfg.emptyPctSmallSymbol ?? this.cfg.emptyPct)
    } else {
      // Global removal (original behavior)
      const entries = [...this.pool.entries()]
      const removeCount = Math.round(entries.length * this.cfg.emptyPct / 100)
      shuffle(entries, () => this.random())
      for (let i = 0; i < removeCount && i < entries.length; i++) {
        this.removed.add(entries[i][0])
      }
    }

    this.rebuildGrid()
  }

  private rebuildGrid(): void {
    const { cols, rows } = this
    this.grid = Array.from({ length: rows }, () => new Array<string | null>(cols).fill(null))
    this.squares.clear()

    for (const [id, sq] of this.pool) {
      if (this.removed.has(id)) continue
      if (this.isExcluded(sq.row, sq.col, sq.size)) continue
      // Check all cells are free before placing — skip if any overlap
      let free = true
      for (let dr = 0; dr < sq.size && free; dr++)
        for (let dc = 0; dc < sq.size && free; dc++)
          if (this.grid[sq.row + dr]?.[sq.col + dc] !== null) free = false
      if (!free) continue
      this.squares.set(id, sq)
      for (let dr = 0; dr < sq.size; dr++)
        for (let dc = 0; dc < sq.size; dc++)
          this.grid[sq.row + dr][sq.col + dc] = id
    }
  }

  // ── Move logic ──────────────────────────────────────────────────────────────

  private findValidMoves(): Move[] {
    const { cols, rows } = this
    const moves: Move[] = []

    for (const [id, sq] of this.squares) {
      if (this.busy.has(id)) continue
      if (this.contentHidden.has(id)) continue
      const { row: r, col: c, size: S } = sq

      // Skip cells inside exclusion zones (even if not yet hidden due to stagger)
      if (this.isExcluded(r, c, S)) continue

      // Skip symbol cells (size ≤ 2) when any adjacent symbol cell is animating.
      // Without this, siblings from the same subdivision get scheduled in
      // consecutive ticks and animate simultaneously, appearing to move as a block.
      if (S <= 2) {
        let neighborBusy = false
        for (let dr = -1; dr <= 1 && !neighborBusy; dr++) {
          for (let dc = -1; dc <= 1 && !neighborBusy; dc++) {
            if (dr === 0 && dc === 0) continue
            const nr = r + dr, nc = c + dc
            if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue
            const nid = this.grid[nr][nc]
            if (nid && this.busy.has(nid)) {
              const nsq = this.squares.get(nid)
              if (nsq && nsq.size <= 2) neighborBusy = true
            }
          }
        }
        if (neighborBusy) continue
      }

      // Leash: reject moves that would take symbol cells too far from origin
      const leash = this.cfg.symbolLeash
      const hasLeash = S <= 2 && leash > 0 && sq.originRow !== undefined

      const tryMove = (tr: number, tc: number) => {
        // Exclusion zone check
        if (this.isExcluded(tr, tc, S)) return
        // Logo zone check
        if (this.cfg.logoRow >= 0) {
          const LS = this.getLogoCellSize()
          const lr = this.cfg.logoRow, lc = this.cfg.logoCol
          if (tr + S > lr && tr < lr + LS && tc + S > lc && tc < lc + LS) return
        }
        // Leash check
        if (hasLeash) {
          const dist = Math.abs(tr - sq.originRow!) + Math.abs(tc - sq.originCol!)
          if (dist > leash) return
        }
        const keys: string[] = []
        let ok = true
        for (let dr = 0; dr < S && ok; dr++) {
          for (let dc = 0; dc < S && ok; dc++) {
            const nr = tr + dr, nc = tc + dc
            const occupant = this.grid[nr][nc]
            if (occupant !== null && occupant !== id) { ok = false; break }
            if (occupant === null) {
              const k = key(nr, nc)
              if (this.targeted.has(k)) { ok = false; break }
              keys.push(k)
            }
          }
        }
        if (ok) moves.push({ id, size: S, fr: r, fc: c, tr, tc, targetKeys: keys })
      }

      if (r - S >= 0)          tryMove(r - S, c)  // UP
      if (r + 2 * S <= rows)   tryMove(r + S, c)  // DOWN
      if (c - S >= 0)          tryMove(r, c - S)  // LEFT

      if (c + 2 * S <= cols) tryMove(r, c + S)  // RIGHT
    }

    // Filter out back-and-forth per square: if a square just came from position X,
    // don't immediately send it back to X (unless it's the only option for that square).
    if (this.lastFrom.size > 0) {
      const byId = new Map<string, Move[]>()
      for (const m of moves) {
        let arr = byId.get(m.id)
        if (!arr) { arr = []; byId.set(m.id, arr) }
        arr.push(m)
      }
      const result: Move[] = []
      for (const [id, arr] of byId) {
        const prev = this.lastFrom.get(id)
        if (!prev) { result.push(...arr); continue }
        const filtered = arr.filter(m => key(m.tr, m.tc) !== prev)
        result.push(...(filtered.length > 0 ? filtered : arr))
      }
      return result
    }

    return moves
  }

  /** Find a random empty spot and spawn a square with a slide-in */
  private teleportSpawn(id: string, sq: SquareData): void {
    const S = sq.size
    const leash = this.cfg.symbolLeash
    const hasLeash = S <= 2 && leash > 0 && sq.originRow !== undefined
    const candidates: { row: number; col: number }[] = []

    for (let r = 0; r <= this.rows - S; r++) {
      for (let c = 0; c <= this.cols - S; c++) {
        if (this.isExcluded(r, c, S)) continue
        // Logo exclusion
        if (this.cfg.logoRow >= 0) {
          const LS = this.getLogoCellSize()
          const lr = this.cfg.logoRow, lc = this.cfg.logoCol
          if (r + S > lr && r < lr + LS && c + S > lc && c < lc + LS) continue
        }
        if (hasLeash) {
          const dist = Math.abs(r - sq.originRow!) + Math.abs(c - sq.originCol!)
          if (dist > leash) continue
        }
        let free = true
        for (let dr = 0; dr < S && free; dr++)
          for (let dc = 0; dc < S && free; dc++) {
            const cell = this.grid[r + dr][c + dc]
            if (cell !== null) { free = false; break }
            if (this.targeted.has(key(r + dr, c + dc))) { free = false; break }
          }
        if (free) candidates.push({ row: r, col: c })
      }
    }
    if (!candidates.length) return

    const dest = candidates[Math.floor(this.random() * candidates.length)]
    const dirs = [[-S,0],[S,0],[0,-S],[0,S]]
    shuffle(dirs, () => this.random())
    let fromR = dest.row, fromC = dest.col
    for (const [dr, dc] of dirs) {
      const sr = dest.row + dr, sc = dest.col + dc
      if (sr >= 0 && sr + S <= this.rows && sc >= 0 && sc + S <= this.cols) {
        fromR = sr; fromC = sc; break
      }
    }

    sq.row = dest.row; sq.col = dest.col
    const poolSq = this.pool.get(id)
    if (poolSq) { poolSq.row = dest.row; poolSq.col = dest.col }
    for (let dr = 0; dr < S; dr++)
      for (let dc = 0; dc < S; dc++)
        this.grid[dest.row + dr][dest.col + dc] = id

    const targetKeys: string[] = []
    for (let dr = 0; dr < S; dr++)
      for (let dc = 0; dc < S; dc++)
        targetKeys.push(key(dest.row + dr, dest.col + dc))

    const t = Math.min(1, (S - 1) / 7)
    const base = this.cfg.speedSmall + t * (this.cfg.speedLarge - this.cfg.speedSmall)
    const v = this.cfg.speedVariation / 100
    const dur = base * (1 + (this.random() * 2 - 1) * v)

    this.busy.add(id)
    for (const k of targetKeys) this.targeted.add(k)
    this.anims.push({
      id, size: S, fr: fromR, fc: fromC, tr: dest.row, tc: dest.col,
      targetKeys, t0: this.currentTime, dur, spawning: true, clearSource: false,
    })
  }

  /** Deterministic teleport spawn using recorded data (for loop replay). */
  private replayTeleportSpawn(id: string, sq: SquareData, data: TeleportData): void {
    const S = sq.size
    sq.row = data.destRow; sq.col = data.destCol
    const poolSq = this.pool.get(id)
    if (poolSq) { poolSq.row = data.destRow; poolSq.col = data.destCol }
    for (let dr = 0; dr < S; dr++)
      for (let dc = 0; dc < S; dc++)
        this.grid[data.destRow + dr][data.destCol + dc] = id

    const targetKeys: string[] = []
    for (let dr = 0; dr < S; dr++)
      for (let dc = 0; dc < S; dc++)
        targetKeys.push(key(data.destRow + dr, data.destCol + dc))

    this.busy.add(id)
    for (const k of targetKeys) this.targeted.add(k)
    this.anims.push({
      id, size: S,
      fr: data.spawnFromRow, fc: data.spawnFromCol,
      tr: data.destRow, tc: data.destCol,
      targetKeys, t0: this.currentTime, dur: data.spawnDur,
      spawning: true, clearSource: false,
    })
  }

  private startAnim(move: Move): void {
    if (this.busy.has(move.id)) return
    for (const k of move.targetKeys) if (this.targeted.has(k)) return

    // Lerp base speed by size, then apply random variation
    const sq = this.squares.get(move.id)!
    const t = Math.min(1, (sq.size - 1) / 7)  // 0 for size 1, 1 for size 8
    const base = this.cfg.speedSmall + t * (this.cfg.speedLarge - this.cfg.speedSmall)
    const v = this.cfg.speedVariation / 100
    const dur = base * (1 + (this.random() * 2 - 1) * v)
    const now = this.currentTime
    this.busy.add(move.id)
    for (const k of move.targetKeys) this.targeted.add(k)

    // Teleport: allowed in normal mode and during loop recording (max 1 per tick)
    const rollTeleport = !this.teleportUsedThisTick &&
      (!this.cfg.loopMode || this.loopPhase === 'recording') &&
      sq.size <= 2 && this.cfg.teleportChance > 0 &&
      this.random() * 100 < this.cfg.teleportChance

    if (rollTeleport) {
      this.teleportUsedThisTick = true
      this.anims.push({ ...move, t0: now, dur, teleportAt: now + dur * 0.5 })
    } else {
      this.anims.push({ ...move, t0: now, dur })
    }

    // Record the move during loop recording phase
    if (this.loopPhase === 'recording') {
      const rec: RecordedMove = {
        id: move.id, size: move.size,
        fr: move.fr, fc: move.fc, tr: move.tr, tc: move.tc, dur,
      }
      this.currentRecordBatch.push(rec)
      if (rollTeleport) {
        this.pendingTeleportRecords.set(move.id, rec)
      }
    }
  }

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.cfg.mouseMode) return
    const step = this.cellSz + this.gutter
    this.cursorGrid = {
      col: (e.offsetX - this.offX) / step,
      row: (e.offsetY - this.offY) / step,
    }
  }

  private onMouseLeave = (): void => {
    this.cursorGrid = null
  }

  // ── Exclusion brush ────────────────────────────────────────────────────────

  setBrushMode(active: boolean): void { this.brushMode = active }
  setBrushErase(erase: boolean): void { this.brushErasing = erase }

  setLogoPlaceMode(active: boolean): void {
    this.logoPlaceMode = active
    if (!active) this.logoCursor = null
  }

  setOnLogoPlaced(cb: (row: number, col: number) => void): void {
    this.onLogoPlaced = cb
  }

  private getLogoCellSize(): number {
    return this.cfg.logoSize === '2x' ? 16 : 8
  }

  clearMask(): void {
    for (let r = 0; r < this.rows; r++)
      for (let c = 0; c < this.cols; c++) {
        this.rawMask[r][c] = 0
        this.mask[r][c] = 0
      }
    this.applyMaskToGrid()
  }

  private initMask(): void {
    this.rawMask = Array.from({ length: this.rows }, () => new Array(this.cols).fill(0))
    this.mask = Array.from({ length: this.rows }, () => new Array(this.cols).fill(0))
  }

  private pxToGrid(e: PointerEvent): { row: number; col: number } | null {
    const step = this.cellSz + this.gutter
    const col = Math.floor((e.offsetX - this.offX) / step)
    const row = Math.floor((e.offsetY - this.offY) / step)
    if (row < 0 || row >= this.rows || col < 0 || col >= this.cols) return null
    return { row, col }
  }

  private paintBrush(centerRow: number, centerCol: number, value: number): void {
    const r = this.cfg.brushSize
    for (let dr = -r; dr <= r; dr++) {
      for (let dc = -r; dc <= r; dc++) {
        if (dr * dr + dc * dc > r * r) continue
        const nr = centerRow + dr, nc = centerCol + dc
        if (nr >= 0 && nr < this.rows && nc >= 0 && nc < this.cols) {
          this.rawMask[nr][nc] = value
        }
      }
    }
  }

  private computeFalloff(): void {
    const falloff = this.cfg.exclusionFalloff
    if (falloff <= 0) {
      // No falloff — just copy raw
      for (let r = 0; r < this.rows; r++)
        for (let c = 0; c < this.cols; c++)
          this.mask[r][c] = this.rawMask[r][c]
      return
    }

    // BFS distance transform from painted cells
    const dist: number[][] = Array.from({ length: this.rows }, () => new Array(this.cols).fill(Infinity))
    const queue: [number, number][] = []

    for (let r = 0; r < this.rows; r++)
      for (let c = 0; c < this.cols; c++)
        if (this.rawMask[r][c] > 0) { dist[r][c] = 0; queue.push([r, c]) }

    let head = 0
    while (head < queue.length) {
      const [r, c] = queue[head++]
      const d = dist[r][c] + 1
      for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]] as const) {
        const nr = r + dr, nc = c + dc
        if (nr >= 0 && nr < this.rows && nc >= 0 && nc < this.cols && d < dist[nr][nc]) {
          dist[nr][nc] = d
          queue.push([nr, nc])
        }
      }
    }

    for (let r = 0; r < this.rows; r++)
      for (let c = 0; c < this.cols; c++)
        this.mask[r][c] = Math.max(0, 1 - dist[r][c] / falloff)
  }

  /** Returns true if a square of given size is blocked at (row, col) */
  private isExcluded(row: number, col: number, size: number): boolean {
    if (!this.mask.length) return false
    // Check max mask value across all cells the square covers
    let maxV = 0
    for (let dr = 0; dr < size; dr++) {
      for (let dc = 0; dc < size; dc++) {
        const r = Math.min(this.rows - 1, row + dr)
        const c = Math.min(this.cols - 1, col + dc)
        const v = this.mask[r]?.[c] ?? 0
        if (v > maxV) maxV = v
      }
    }
    // Size-dependent threshold: larger = more easily blocked
    const threshold = size >= 8 ? 0.15 : size >= 4 ? 0.35 : size >= 2 ? 0.6 : 0.85
    return maxV > threshold
  }

  // ── Content exclusion API ──────────────────────────────────────────────────

  setStaggerDuration(ms: number): void {
    this.staggerDuration = ms
  }

  getGridLayout(): { rows: number; cols: number; cellSz: number; gutter: number; offX: number; offY: number } {
    return { rows: this.rows, cols: this.cols, cellSz: this.cellSz, gutter: this.gutter, offX: this.offX, offY: this.offY }
  }

  /** Apply a pre-painted mask directly (for manual mask mode). */
  setRawMask(mask: number[][], expansion = 0): void {
    const maskRows = mask.length
    const maskCols = mask[0]?.length ?? 0
    // Resample mask to engine grid resolution (mask and engine may differ)
    for (let r = 0; r < this.rows; r++)
      for (let c = 0; c < this.cols; c++) {
        if (maskRows === 0 || maskCols === 0) {
          this.rawMask[r][c] = 0
        } else {
          const mr = Math.min(maskRows - 1, Math.floor(r * maskRows / this.rows))
          const mc = Math.min(maskCols - 1, Math.floor(c * maskCols / this.cols))
          this.rawMask[r][c] = mask[mr]?.[mc] ?? 0
        }
      }
    // Dilate mask by expansion cells
    if (expansion > 0) {
      const src = this.rawMask.map(row => [...row])
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          if (src[r][c] > 0) continue
          // Check if any painted cell is within expansion distance
          let near = false
          for (let dr = -expansion; dr <= expansion && !near; dr++) {
            for (let dc = -expansion; dc <= expansion && !near; dc++) {
              if (dr * dr + dc * dc > expansion * expansion) continue
              const nr = r + dr, nc = c + dc
              if (nr >= 0 && nr < this.rows && nc >= 0 && nc < this.cols && src[nr][nc] > 0) {
                near = true
              }
            }
          }
          if (near) this.rawMask[r][c] = 1
        }
      }
    }
    this.computeFalloff()
    this.scheduleContentVisibility()
  }

  setContentExclusions(rects: Array<{ xPx: number; yPx: number; widthPx: number; heightPx: number; mask?: boolean[][] }>): void {
    // 1. Clear rawMask
    for (let r = 0; r < this.rows; r++)
      for (let c = 0; c < this.cols; c++)
        this.rawMask[r][c] = 0

    // 2. Paint each rect
    const step = this.cellSz + this.gutter
    const pad = Math.max(0, Math.round(this.cfg.brushSize))
    for (const rect of rects) {
      const startCol = Math.max(0, Math.floor((rect.xPx - this.offX) / step) - pad)
      const startRow = Math.max(0, Math.floor((rect.yPx - this.offY) / step) - pad)
      const endCol = Math.min(this.cols - 1, Math.ceil((rect.xPx + rect.widthPx - this.offX) / step) + pad)
      const endRow = Math.min(this.rows - 1, Math.ceil((rect.yPx + rect.heightPx - this.offY) / step) + pad)

      if (rect.mask) {
        // Brightness mask provided — only paint cells where mask is true
        const maskRows = rect.mask.length
        const maskCols = rect.mask[0]?.length ?? 0
        const gridW = endCol - startCol + 1
        const gridH = endRow - startRow + 1
        for (let r = startRow; r <= endRow; r++) {
          for (let c = startCol; c <= endCol; c++) {
            // Map grid cell to mask cell
            const mr = Math.min(maskRows - 1, Math.floor(((r - startRow) / gridH) * maskRows))
            const mc = Math.min(maskCols - 1, Math.floor(((c - startCol) / gridW) * maskCols))
            if (rect.mask[mr]?.[mc]) {
              this.rawMask[r][c] = 1
            }
          }
        }
      } else {
        // No mask — fill entire rect (bounding box exclusion for text etc.)
        for (let r = startRow; r <= endRow; r++)
          for (let c = startCol; c <= endCol; c++)
            this.rawMask[r][c] = 1
      }
    }

    // 3. Recompute falloff
    this.computeFalloff()

    // 4. Schedule staggered hide/show for cells entering/leaving exclusion
    this.scheduleContentVisibility()
  }

  private scheduleContentVisibility(): void {
    const shouldHide = new Set<string>()
    for (const [id, sq] of this.squares) {
      if (this.isExcluded(sq.row, sq.col, sq.size)) {
        shouldHide.add(id)
      }
    }

    const stagger = this.staggerDuration

    // When stagger is 0, apply instantly WITHOUT consuming random numbers.
    // This preserves the RNG sequence so backward seek replay stays deterministic.
    if (stagger === 0) {
      for (const id of shouldHide) this.contentHidden.add(id)
      for (const id of this.contentHidden) {
        if (!shouldHide.has(id)) this.contentHidden.delete(id)
      }
      this.pendingHides = []
      this.pendingShows = []
      return
    }

    const now = this.currentTime

    // Clear any pending transitions that conflict
    this.pendingHides = this.pendingHides.filter(p => shouldHide.has(p.id))
    this.pendingShows = this.pendingShows.filter(p => !shouldHide.has(p.id))

    // Schedule new hides (cells newly entering exclusion)
    for (const id of shouldHide) {
      if (!this.contentHidden.has(id) && !this.pendingHides.some(p => p.id === id)) {
        this.pendingHides.push({ id, at: now + this.random() * stagger })
      }
    }

    // Schedule new shows (cells leaving exclusion)
    for (const id of this.contentHidden) {
      if (!shouldHide.has(id) && !this.pendingShows.some(p => p.id === id)) {
        this.pendingShows.push({ id, at: now + this.random() * stagger })
      }
    }
  }

  /** Process pending content hide/show transitions. Call each frame. */
  processContentVisibility(now: number): void {
    this.pendingHides = this.pendingHides.filter(({ id, at }) => {
      if (now >= at) {
        this.contentHidden.add(id)
        return false
      }
      return true
    })

    this.pendingShows = this.pendingShows.filter(({ id, at }) => {
      if (now >= at) {
        this.contentHidden.delete(id)
        this.spawnReveal(id, now)
        return false
      }
      return true
    })
  }

  /**
   * When a cell becomes visible via a content-mask reveal, push a short
   * "spawn" animation so it eases into position from a 1-2 cell offset
   * in a random direction (instead of popping in instantly).
   *
   * Reuses the engine's existing Anim/spawning machinery — `clearSource:
   * false` and `targetKeys: []` make this purely visual (no grid-state
   * side effects). Skipped when the cell already has an in-flight anim.
   */
  private spawnReveal(id: string, now: number): void {
    const sq = this.squares.get(id)
    if (!sq) return
    if (this.anims.some(a => a.id === id)) return
    // Axis-aligned direction: up / down / left / right only (no diagonals)
    const dir = Math.floor(this.random() * 4) // 0..3
    const dist = 1 + this.random() // 1.0 to 2.0 cells
    const dr = dir === 0 ? -dist : dir === 1 ? dist : 0  // up / down
    const dc = dir === 2 ? -dist : dir === 3 ? dist : 0  // left / right
    this.anims.push({
      id, size: sq.size,
      fr: sq.row + dr, fc: sq.col + dc, tr: sq.row, tc: sq.col,
      targetKeys: [],
      t0: now, dur: 180, // ms — quick and snappy
      spawning: true,
      clearSource: false,
    })
  }

  private rebuildMaskCanvas(): void {
    if (typeof document === 'undefined') return
    if (!this.maskCanvas) {
      this.maskCanvas = document.createElement('canvas')
    }
    this.maskCanvas.width = this.cssW
    this.maskCanvas.height = this.cssH
    const mctx = this.maskCanvas.getContext('2d')!
    mctx.clearRect(0, 0, this.cssW, this.cssH)
    const step = this.cellSz + this.gutter
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const raw = this.rawMask[r]?.[c] ?? 0
        const v = this.mask[r]?.[c] ?? 0
        // Show raw painted cells even if falloff hasn't been recomputed yet
        if (raw > 0) {
          mctx.fillStyle = 'rgba(255,60,60,0.3)'
        } else if (v > 0.01) {
          mctx.fillStyle = `rgba(255,60,60,${v * 0.18})`
        } else {
          continue
        }
        mctx.fillRect(this.offX + c * step, this.offY + r * step, this.cellSz, this.cellSz)
      }
    }
    this.maskDirty = false
  }

  private applyMaskToGrid(): void {
    this.rebuildMaskCanvas()
    // Re-init grid to apply mask exclusion
    this.initGrid()
  }

  private onBrushDown = (e: PointerEvent): void => {
    if (this.logoPlaceMode) {
      e.preventDefault()
      const g = this.pxToGrid(e)
      if (g) {
        const S = this.getLogoCellSize()
        const row = Math.max(0, Math.min(this.rows - S, Math.floor(g.row / S) * S))
        const col = Math.max(0, Math.min(this.cols - S, Math.floor(g.col / S) * S))
        if (this.onLogoPlaced) this.onLogoPlaced(row, col)
      }
      return
    }
    if (!this.brushMode) return
    e.preventDefault()
    this.brushDown = true
    const g = this.pxToGrid(e)
    if (g) {
      this.paintBrush(g.row, g.col, this.brushErasing ? 0 : 1)
      this.rebuildMaskCanvas()
    }
  }

  private onBrushMove = (e: PointerEvent): void => {
    if (this.logoPlaceMode) {
      const step = this.cellSz + this.gutter
      const rawCol = (e.offsetX - this.offX) / step
      const rawRow = (e.offsetY - this.offY) / step
      const S = this.getLogoCellSize()
      this.logoCursor = {
        row: Math.max(0, Math.min(this.rows - S, Math.floor(rawRow / S) * S)),
        col: Math.max(0, Math.min(this.cols - S, Math.floor(rawCol / S) * S)),
      }
      return
    }
    if (!this.brushMode) {
      this.brushCursor = null
      return
    }
    // Track cursor for preview
    const step = this.cellSz + this.gutter
    this.brushCursor = {
      col: (e.offsetX - this.offX) / step,
      row: (e.offsetY - this.offY) / step,
    }
    if (!this.brushDown) return
    const g = this.pxToGrid(e)
    if (g) {
      this.paintBrush(g.row, g.col, this.brushErasing ? 0 : 1)
      this.rebuildMaskCanvas()
    }
  }

  private onBrushUp = (): void => {
    if (!this.brushDown) return
    this.brushDown = false
    this.computeFalloff()
    this.applyMaskToGrid()
  }

  // ── Loop helpers ─────────────────────────────────────────────────────────────

  private snapshotPositions(): void {
    this.loopSnapshots.clear()
    for (const [id, sq] of this.squares) {
      this.loopSnapshots.set(id, { row: sq.row, col: sq.col })
    }
  }

  /** Force all squares to their snapshot positions and rebuild the grid. */
  private forceSnapAll(): void {
    for (const [id, home] of this.loopSnapshots) {
      const sq = this.squares.get(id)
      if (!sq) continue
      sq.row = home.row; sq.col = home.col
      const poolSq = this.pool.get(id)
      if (poolSq) { poolSq.row = home.row; poolSq.col = home.col }
    }
    // Rebuild grid from scratch to avoid corruption
    this.grid = Array.from({ length: this.rows }, () =>
      new Array<string | null>(this.cols).fill(null))
    for (const [id, sq] of this.squares) {
      for (let dr = 0; dr < sq.size; dr++)
        for (let dc = 0; dc < sq.size; dc++)
          this.grid[sq.row + dr][sq.col + dc] = id
    }
  }

  /** Instantly complete all in-flight animations (update grid, clear anims). */
  private fastCompleteAnims(): void {
    for (const a of this.anims) {
      const S = a.size
      if (a.clearSource !== false) {
        for (let dr = 0; dr < S; dr++)
          for (let dc = 0; dc < S; dc++)
            this.grid[a.fr + dr][a.fc + dc] = null
      }
      // Teleport anim that hasn't fired yet: snap to teleport destination
      let finalR = a.tr, finalC = a.tc
      if (a.teleportAt && a.teleportReplay) {
        finalR = a.teleportReplay.destRow
        finalC = a.teleportReplay.destCol
      }
      for (let dr = 0; dr < S; dr++)
        for (let dc = 0; dc < S; dc++)
          this.grid[finalR + dr][finalC + dc] = a.id
      const sq = this.squares.get(a.id)!
      this.squares.set(a.id, { ...sq, row: finalR, col: finalC })
      const poolSq = this.pool.get(a.id)
      if (poolSq) this.pool.set(a.id, { ...poolSq, row: finalR, col: finalC })
    }
    this.anims = []
    this.busy.clear()
    this.targeted.clear()
  }

  /** Replay the next batch — forward (original) or reversed (swapped from/to). */
  private replayBatch(now: number, reversed: boolean): void {
    const idx = reversed
      ? this.loopRecording.length - 1 - this.loopReplayIndex
      : this.loopReplayIndex
    if (idx < 0 || idx >= this.loopRecording.length) return
    this.loopReplayIndex++

    const batch = this.loopRecording[idx]
    for (const m of batch) {
      if (this.busy.has(m.id)) continue

      // ── Teleport move: special handling for forward & reverse ──
      if (m.teleport) {
        if (reversed) {
          // Reverse teleport: square is at teleport dest, fade out and spawn back at original pos
          const tp = m.teleport
          this.busy.add(m.id)
          this.anims.push({
            id: m.id, size: m.size,
            fr: tp.destRow, fc: tp.destCol,
            tr: tp.destRow, tc: tp.destCol,  // stationary — just fading out
            targetKeys: [], t0: now, dur: tp.spawnDur,
            teleportAt: now + tp.spawnDur * 0.5,
            teleportReplay: {
              destRow: m.fr, destCol: m.fc,         // return to original position
              spawnFromRow: m.tr, spawnFromCol: m.tc, // slide in from move target direction
              spawnDur: m.dur,
            },
          })
        } else {
          // Forward teleport: replay the original move with teleport trigger
          const fr = m.fr, fc = m.fc, tr = m.tr, tc = m.tc
          const targetKeys: string[] = []
          let ok = true
          for (let dr = 0; dr < m.size && ok; dr++)
            for (let dc = 0; dc < m.size && ok; dc++) {
              const nr = tr + dr, nc = tc + dc
              const occupant = this.grid[nr]?.[nc]
              if (occupant !== null && occupant !== m.id) { ok = false; break }
              if (occupant === null) {
                const k = key(nr, nc)
                if (this.targeted.has(k)) { ok = false; break }
                targetKeys.push(k)
              }
            }
          if (!ok) continue

          this.busy.add(m.id)
          for (const k of targetKeys) this.targeted.add(k)
          this.anims.push({
            id: m.id, size: m.size, fr, fc, tr, tc,
            targetKeys, t0: now, dur: m.dur,
            teleportAt: now + m.dur * 0.5,
            teleportReplay: m.teleport,
          })
        }
        continue
      }

      // ── Normal move ──
      const fr = reversed ? m.tr : m.fr
      const fc = reversed ? m.tc : m.fc
      const tr = reversed ? m.fr : m.tr
      const tc = reversed ? m.fc : m.tc

      const targetKeys: string[] = []
      let ok = true
      for (let dr = 0; dr < m.size && ok; dr++)
        for (let dc = 0; dc < m.size && ok; dc++) {
          const nr = tr + dr, nc = tc + dc
          const occupant = this.grid[nr]?.[nc]
          if (occupant !== null && occupant !== m.id) { ok = false; break }
          if (occupant === null) {
            const k = key(nr, nc)
            if (this.targeted.has(k)) { ok = false; break }
            targetKeys.push(k)
          }
        }
      if (!ok) continue

      this.busy.add(m.id)
      for (const k of targetKeys) this.targeted.add(k)
      this.anims.push({
        id: m.id, size: m.size, fr, fc, tr, tc,
        targetKeys, t0: now, dur: m.dur,
      })
    }
  }

  // ── Move scheduling ─────────────────────────────────────────────────────────

  private scheduleMoves(): void {
    if (this.cfg.paused) return
    this.teleportUsedThisTick = false
    const valid = this.findValidMoves()
    if (!valid.length) return

    const rng = () => this.random()
    const cursor = this.cfg.mouseMode ? this.cursorGrid : null
    shuffle(valid, rng)

    const n = 1 + Math.floor(this.random() * Math.min(3, valid.length))

    // Extra dedicated small-symbol moves
    const smallMoves = valid.filter(m => m.size <= 2)
    const extraSmall = Math.min(this.cfg.smallMoveCount, smallMoves.length)

    if (!cursor) {
      for (let i = 0; i < n && i < valid.length; i++) this.startAnim(valid[i])
      let added = 0
      for (const m of smallMoves) {
        if (added >= extraSmall) break
        if (!this.busy.has(m.id)) { this.startAnim(m); added++ }
      }
      return
    }

    const { attractRadius, attractStrength } = this.cfg
    const toward: Move[] = []
    const other:  Move[] = []

    for (const m of valid) {
      const sq   = this.squares.get(m.id)!
      const half = (sq.size - 1) * 0.5
      const oldDist = Math.hypot(sq.row + half - cursor.row, sq.col + half - cursor.col)

      if (oldDist <= attractRadius) {
        const newHalf = (m.size - 1) * 0.5
        const newDist = Math.hypot(m.tr + newHalf - cursor.row, m.tc + newHalf - cursor.col)
        if (newDist < oldDist) { toward.push(m); continue }
      }
      other.push(m)
    }

    shuffle(toward, rng)
    shuffle(other, rng)

    for (let i = 0; i < n; i++) {
      const preferToward = toward.length > 0 &&
        (other.length === 0 || this.random() < attractStrength)
      const src = preferToward ? toward : other
      if (!src.length) break
      this.startAnim(src.shift()!)
    }
  }

  // ── Frame loop ──────────────────────────────────────────────────────────────

  private update(now: number): void {
    // ── Loop phase management ───────────────────────────────────────
    if (this.cfg.loopMode && this.rng && this.loopStartTime >= 0) {
      if (this.loopProgress >= 1.0) {
        // Cycle complete — snap home, replay same recording next cycle
        this.fastCompleteAnims()
        this.forceSnapAll()
        this.loopStartTime = now
        this.loopProgress = 0
        this.loopReplayIndex = 0
        this.lastScheduledAt = -Infinity
        // Reuse recording: forward replay for next cycle's first half
        this.loopPhase = 'forward'
        if (this.onLoopProgress) this.onLoopProgress(0)
        return
      }

      // At 50%: switch to reversing (works for both recording and forward replay)
      if (this.loopProgress >= 0.50 && (this.loopPhase === 'recording' || this.loopPhase === 'forward')) {
        this.fastCompleteAnims()
        this.pendingTeleportRecords.clear()
        this.loopReplayIndex = 0
        this.loopPhase = 'reversing'
        this.lastScheduledAt = -Infinity
      }
    }

    // ── Teleport triggers ───────────────────────────────────────────
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i]
      if (!a.teleportAt || a.spawning || now < a.teleportAt) continue
      const S = a.size
      for (let dr = 0; dr < S; dr++)
        for (let dc = 0; dc < S; dc++)
          this.grid[a.fr + dr][a.fc + dc] = null
      for (const k of a.targetKeys) this.targeted.delete(k)
      this.busy.delete(a.id)
      this.anims.splice(i, 1)
      const sq = this.squares.get(a.id)
      if (sq) {
        const animsBefore = this.anims.length
        if (a.teleportReplay) {
          // Deterministic replay — use recorded spawn data
          this.replayTeleportSpawn(a.id, sq, a.teleportReplay)
        } else {
          this.teleportSpawn(a.id, sq)
          // Capture teleport result for loop recording
          if (this.loopPhase === 'recording') {
            const pendingRec = this.pendingTeleportRecords.get(a.id)
            if (pendingRec) {
              const spawnAnim = this.anims.find(x => x.id === a.id && x.spawning)
              if (spawnAnim) {
                pendingRec.teleport = {
                  destRow: spawnAnim.tr, destCol: spawnAnim.tc,
                  spawnFromRow: spawnAnim.fr, spawnFromCol: spawnAnim.fc,
                  spawnDur: spawnAnim.dur,
                }
              }
              this.pendingTeleportRecords.delete(a.id)
            }
          }
        }
        // If teleport spawn failed (no candidates), restore square to its grid position
        if (this.anims.length === animsBefore) {
          for (let dr = 0; dr < S; dr++)
            for (let dc = 0; dc < S; dc++)
              this.grid[sq.row + dr][sq.col + dc] = a.id
        }
      }
    }

    // ── Animation completion ────────────────────────────────────────
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i]
      if (now - a.t0 < a.dur) continue

      const S = a.size
      if (a.clearSource !== false) {
        for (let dr = 0; dr < S; dr++)
          for (let dc = 0; dc < S; dc++)
            this.grid[a.fr + dr][a.fc + dc] = null
      }
      for (let dr = 0; dr < S; dr++)
        for (let dc = 0; dc < S; dc++)
          this.grid[a.tr + dr][a.tc + dc] = a.id

      const sq = this.squares.get(a.id)!
      this.squares.set(a.id, { ...sq, row: a.tr, col: a.tc })
      const poolSq = this.pool.get(a.id)
      if (poolSq) this.pool.set(a.id, { ...poolSq, row: a.tr, col: a.tc })

      for (const k of a.targetKeys) this.targeted.delete(k)
      this.busy.delete(a.id)
      this.anims.splice(i, 1)
      if (!a.spawning) this.lastFrom.set(a.id, key(a.fr, a.fc))
    }

    // ── Scheduling ──────────────────────────────────────────────────
    const interval = this.cfg.moveInterval
    if (now - this.lastScheduledAt >= interval) {
      if (this.loopPhase === 'reversing') {
        this.replayBatch(now, true)
      } else if (this.loopPhase === 'forward') {
        this.replayBatch(now, false)
      } else if (this.loopPhase === 'recording') {
        this.currentRecordBatch = []
        this.scheduleMoves()
        if (this.currentRecordBatch.length > 0) {
          this.loopRecording.push([...this.currentRecordBatch])
        }
      } else {
        // Normal (non-loop)
        this.scheduleMoves()
      }
      this.lastScheduledAt = now
    }
  }

  private draw(now: number): void {
    const { ctx, cfg } = this
    ctx.clearRect(0, 0, this.cssW, this.cssH)

    const easeFn = this.easeFn

    const ap = this.animPositions
    ap.clear()
    for (const a of this.anims) {
      const t  = Math.min(1, (now - a.t0) / a.dur)
      const et = easeFn(t)
      const f  = this.cellPx(a.fr, a.fc)
      const d  = this.cellPx(a.tr, a.tc)
      let opacity = 1
      if (a.teleportAt) {
        const fadeStart = 0.3
        if (t > fadeStart) opacity = Math.max(0, 1 - (t - fadeStart) / (0.5 - fadeStart))
      }
      if (a.visualBlink) {
        opacity = t < 0.5 ? Math.max(0, 1 - t * 4) : Math.min(1, (t - 0.5) * 4)
      }
      if (a.spawning) {
        opacity = Math.min(1, t * 2)
      }
      ap.set(a.id, { x: f.x + (d.x - f.x) * et, y: f.y + (d.y - f.y) * et, opacity })
    }

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    for (const [id, sq] of this.squares) {
      // Skip cells hidden by content exclusion
      if (this.contentHidden.has(id)) continue

      const animData = ap.get(id)
      const pos = animData ?? { ...this.cellPx(sq.row, sq.col), opacity: 1 }
      const span = sq.size * this.cellSz + (sq.size - 1) * this.gutter
      const drawSz  = Math.max(8, span - 2 * cfg.borderSize)
      const drawOff = cfg.borderSize

      const x = Math.floor(pos.x) + drawOff
      const y = Math.floor(pos.y) + drawOff

      if (pos.opacity < 0.01) continue
      ctx.globalAlpha = pos.opacity
      this.drawSquareText(id, sq, x, y, drawSz, now)
      ctx.globalAlpha = 1
    }

    // Draw exclusion mask overlay when brush mode is active
    if (this.brushMode) {
      if (this.maskCanvas) ctx.drawImage(this.maskCanvas, 0, 0)

      // Brush cursor: show grid cells that will be painted
      if (this.brushCursor) {
        const step = this.cellSz + this.gutter
        const cr = Math.floor(this.brushCursor.row)
        const cc = Math.floor(this.brushCursor.col)
        const br = this.cfg.brushSize
        for (let dr = -br; dr <= br; dr++) {
          for (let dc = -br; dc <= br; dc++) {
            if (dr * dr + dc * dc > br * br) continue
            const nr = cr + dr, nc = cc + dc
            if (nr < 0 || nr >= this.rows || nc < 0 || nc >= this.cols) continue
            ctx.fillStyle = 'rgba(255,60,60,0.15)'
            ctx.fillRect(this.offX + nc * step, this.offY + nr * step, this.cellSz, this.cellSz)
          }
        }
      }
    }

    // Draw logo
    if (this.cfg.logoRow >= 0) {
      const LS = this.getLogoCellSize()
      const step = this.cellSz + this.gutter
      const lx = this.offX + this.cfg.logoCol * step
      const ly = this.offY + this.cfg.logoRow * step
      const lsz = LS * this.cellSz + (LS - 1) * this.gutter

      // Bracket border
      const { charsPerCell } = cfg
      const maxSqSize = 8
      const n = Math.max(2, Math.round(charsPerCell * LS / maxSqSize))
      const refSpan = maxSqSize * this.cellSz + (maxSqSize - 1) * this.gutter
      const refSz = Math.max(8, refSpan - 2 * cfg.borderSize)
      const fontSize = Math.max(4, refSz / Math.max(2, charsPerCell))
      ctx.font = `${cfg.charWeight} ${fontSize}px 'Geist Mono', monospace`
      ctx.fillStyle = 'rgba(250,250,250,1)'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const lstep = n > 1 ? (lsz - fontSize) / (n - 1) : 0
      const loff = fontSize / 2
      ctx.save()
      ctx.beginPath()
      ctx.rect(lx, ly, lsz, lsz)
      ctx.clip()
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          const isTop = r === 0, isBot = r === n - 1
          const isLeft = c === 0, isRight = c === n - 1
          if (!isTop && !isBot && !isLeft && !isRight) continue
          let ch: string
          if (isLeft && isTop) ch = '┌'
          else if (isRight && isTop) ch = '┐'
          else if (isLeft && isBot) ch = '└'
          else if (isRight && isBot) ch = '┘'
          else if (isTop || isBot) ch = '─'
          else ch = '│'
          ctx.fillText(ch, lx + loff + c * lstep, ly + loff + r * lstep)
        }
      }
      ctx.restore()

      // Vercel triangle logo
      const scale = this.cfg.logoScale / 100
      const iconSz = lsz * scale * 0.6
      const cx = lx + lsz / 2, cy = ly + lsz / 2
      const h = iconSz, w = iconSz * (32 / 28)
      ctx.fillStyle = this.cfg.color || '#fff'
      ctx.beginPath()
      ctx.moveTo(cx, cy - h / 2)
      ctx.lineTo(cx + w / 2, cy + h / 2)
      ctx.lineTo(cx - w / 2, cy + h / 2)
      ctx.closePath()
      ctx.fill()
    }

    // Logo placement preview
    if (this.logoPlaceMode && this.logoCursor) {
      const LS = this.getLogoCellSize()
      const step = this.cellSz + this.gutter
      for (let dr = 0; dr < LS; dr++) {
        for (let dc = 0; dc < LS; dc++) {
          const nr = this.logoCursor.row + dr, nc = this.logoCursor.col + dc
          if (nr >= 0 && nr < this.rows && nc >= 0 && nc < this.cols) {
            ctx.fillStyle = 'rgba(255,255,255,0.08)'
            ctx.fillRect(this.offX + nc * step, this.offY + nr * step, this.cellSz, this.cellSz)
          }
        }
      }
    }

    // Check if dissolve animation completed
    if (this.dissolveDir) {
      if (now - this.dissolveT0 >= this.cfg.dissolveSpread) {
        this.dissolved = this.dissolveDir === 'out'
        this.dissolveDir = null
        this.dissolveDelays.clear()
      }
    }
  }

  private getCharOpacity(sqId: string, r: number, c: number, now: number): number {
    const baseAlpha = 1.0

    if (this.dissolved && !this.dissolveDir) return 0
    if (!this.dissolveDir) return baseAlpha

    const delay = this.dissolveDelays.get(`${sqId}:${r},${c}`)
    if (delay === undefined) return this.dissolved ? 0 : baseAlpha

    const elapsed = now - this.dissolveT0
    const triggered = elapsed >= delay

    if (this.dissolveDir === 'out') return triggered ? 0 : baseAlpha
    return triggered ? baseAlpha : 0
  }

  /** Apply softness lerp to a target value for a given symbol. */
  private applySoftness(id: string, target: number): number {
    const softness = this.cfg.flickerSoftness / 100
    if (softness <= 0) {
      this.flickerCurrents.set(id, target)
      return target
    }
    const prev = this.flickerCurrents.get(id) ?? 1
    const lerpSpeed = 0.02 + softness * 0.18
    const val = prev + (target - prev) * lerpSpeed
    this.flickerCurrents.set(id, val)
    return val
  }

  /** Unified flicker alpha for any mode. Returns 1.0 if symbol shouldn't flicker. */
  private getSymbolFlicker(id: string, sq: SquareData, now: number): number {
    if (!this.cfg.flickerEnabled || !sq.symbol) return 1
    const dimVal = this.cfg.flickerOpacity / 100

    if (this.cfg.flickerMode === 'noise') {
      const scale = this.cfg.flickerNoiseScale
      // Wrap time by loop duration so noise pattern loops seamlessly
      const loopMs = this.cfg.loopMode && this.cfg.loopDuration > 0
        ? this.cfg.loopDuration * 1000
        : 0
      const t = loopMs > 0
        ? (now % loopMs) * this.cfg.flickerNoiseSpeed * 0.001
        : now * this.cfg.flickerNoiseSpeed * 0.001
      const val = this.noise3D(sq.col * scale, sq.row * scale, t)
      const n = (val + 1) / 2  // normalize to 0–1
      const target = n < this.cfg.flickerNoiseThreshold / 100 ? dimVal : 1
      return this.applySoftness(id, target)
    }

    // Phase mode
    const rad = this.cfg.flickerPhaseAngle * Math.PI / 180
    const baseOffset = sq.col * Math.cos(rad) * 0.01 + sq.row * Math.sin(rad) * 0.01
    const elapsed = now * 0.001
    const turb = this.cfg.flickerPhaseTurbulence / 100
    const noiseOffset = turb > 0
      ? this.noise3D(sq.col * 0.15, sq.row * 0.15, elapsed * 0.5) * turb * 0.5
      : 0
    const phase = ((elapsed * this.cfg.flickerPhaseSpeed + baseOffset * this.cfg.flickerPhaseSpread + noiseOffset) % 1 + 1) % 1
    const target = phase < this.cfg.flickerDutyCycle / 100 ? 1 : dimVal
    return this.applySoftness(id, target)
  }

  private drawShape(ctx: CanvasRenderingContext2D, shape: ShapeKind, cx: number, cy: number, r: number): void {
    ctx.beginPath()
    if (shape === 'circle') {
      ctx.arc(cx, cy, r, 0, Math.PI * 2)
    } else if (shape === 'square') {
      ctx.rect(cx - r, cy - r, r * 2, r * 2)
    } else {
      // equilateral triangle, optically centered (scaled up 15% to match perceived size)
      r *= 1.15
      const h = r * Math.sqrt(3)
      const oy = r * 0.1
      ctx.moveTo(cx, cy - h / 2 - oy)
      ctx.lineTo(cx - r, cy + h / 2 - oy)
      ctx.lineTo(cx + r, cy + h / 2 - oy)
      ctx.closePath()
    }
    ctx.fill()
  }

  private drawSquareText(sqId: string, sq: SquareData, px: number, py: number, sz: number, now: number): void {
    const ctx = this.ctx
    const { charsPerCell } = this.cfg
    const sqSize = sq.size

    // Symbol cells (size ≤ 2): draw shape instead of brackets
    if (sqSize <= 2) {
      let alpha = this.getCharOpacity(sqId, 0, 0, now)
      alpha *= this.getSymbolFlicker(sqId, sq, now)
      if (alpha < 0.005) return
      ctx.save()
      ctx.beginPath()
      ctx.rect(px, py, sz, sz)
      ctx.clip()
      ctx.fillStyle = `rgba(${this.colorR},${this.colorG},${this.colorB},${alpha})`
      if (sq.symbol) {
        const basePct = sq.symbolSmall ? 12 : 22
        const offset = sq.symbolSmall ? this.cfg.symbolSizeSm : this.cfg.symbolSizeLg
        const r = sz * (basePct + offset) / 100
        this.drawShape(ctx, sq.symbol, px + sz / 2, py + sz / 2, r)
      }
      ctx.restore()
      return
    }

    // Bracket rendering for size 4 and 8
    const maxSqSize = 8
    const n = Math.max(2, Math.round(charsPerCell * sqSize / maxSqSize))

    const refSpan = maxSqSize * this.cellSz + (maxSqSize - 1) * this.gutter
    const refSz = Math.max(8, refSpan - 2 * this.cfg.borderSize)
    const fontSize = Math.max(4, refSz / Math.max(2, charsPerCell))
    ctx.font = `${this.cfg.charWeight} ${fontSize}px 'Geist Mono', monospace`

    const step = n > 1 ? (sz - fontSize) / (n - 1) : 0
    const offset = fontSize / 2

    ctx.save()
    ctx.beginPath()
    ctx.rect(px, py, sz, sz)
    ctx.clip()

    const dashed = false

    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const isTop   = r === 0
        const isBot   = r === n - 1
        const isLeft  = c === 0
        const isRight = c === n - 1
        if (!isTop && !isBot && !isLeft && !isRight) continue

        const alpha = this.getCharOpacity(sqId, r, c, now)
        if (alpha < 0.005) continue

        let ch: string
        if      (isLeft  && isTop) ch = '┌'
        else if (isRight && isTop) ch = '┐'
        else if (isLeft  && isBot) ch = '└'
        else if (isRight && isBot) ch = '┘'
        else if (isTop || isBot)   ch = dashed ? '╌' : '─'
        else                       ch = dashed ? '╎' : '│'

        ctx.fillStyle = `rgba(${this.colorR},${this.colorG},${this.colorB},${alpha})`
        ctx.fillText(ch, px + offset + c * step, py + offset + r * step)
      }
    }

    // Draw centered symbol inside large bracket squares
    if (sq.symbol) {
      const mid = Math.floor(n / 2)
      let symAlpha = this.getCharOpacity(sqId, mid, mid, now)
      symAlpha *= this.getSymbolFlicker(sqId, sq, now)
      if (symAlpha >= 0.005) {
        const radius = sz * this.cfg.squareSymbolSize / 100
        ctx.fillStyle = `rgba(${this.colorR},${this.colorG},${this.colorB},${symAlpha})`
        this.drawShape(ctx, sq.symbol, px + sz / 2, py + sz / 2, radius)
      }
    }

    ctx.restore()
  }

  /** Advance and render a single frame at the given timestamp (ms).
   *  Called internally by the RAF loop, or externally by a Remotion wrapper. */
  renderFrame(timeMs: number): void {
    this.currentTime = timeMs
    // Emit loop progress (throttled ~15fps)
    if (this.cfg.loopMode && this.rng && !this.cfg.paused) {
      if (this.loopStartTime < 0) this.loopStartTime = timeMs
      const elapsed = timeMs - this.loopStartTime
      const duration = this.cfg.loopDuration * 1000
      this.loopProgress = Math.min(1, elapsed / duration)
      if (this.onLoopProgress && timeMs - this.lastProgressUpdate > 66) {
        this.onLoopProgress(this.loopProgress)
        this.lastProgressUpdate = timeMs
      }
    }
    if (!this.cfg.paused) this.update(timeMs)
    this.processContentVisibility(timeMs)
    this.draw(timeMs)
  }

  private loop = (now: number): void => {
    this.renderFrame(now)
    this.rafId = requestAnimationFrame(this.loop)
  }
}
