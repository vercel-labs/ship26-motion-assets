export type EasingFn = (t: number) => number

/**
 * Create a cubic-bezier easing function from 4 control values.
 * Uses Newton-Raphson iteration to invert x(t) → t, then evaluates y(t).
 * Same algorithm as CSS cubic-bezier().
 */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): EasingFn {
  // Coefficients for x(t) = at³ + bt² + ct
  const ax = 3 * x1 - 3 * x2 + 1
  const bx = 3 * x2 - 6 * x1
  const cx = 3 * x1

  const ay = 3 * y1 - 3 * y2 + 1
  const by = 3 * y2 - 6 * y1
  const cy = 3 * y1

  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t
  const sampleDx = (t: number) => (3 * ax * t + 2 * bx) * t + cx

  // Newton-Raphson to find t for a given x
  const solve = (x: number): number => {
    let t = x
    for (let i = 0; i < 8; i++) {
      const err = sampleX(t) - x
      if (Math.abs(err) < 1e-6) return t
      const d = sampleDx(t)
      if (Math.abs(d) < 1e-6) break
      t -= err / d
    }
    // Fallback: bisection
    let lo = 0, hi = 1
    t = x
    for (let i = 0; i < 20; i++) {
      const v = sampleX(t)
      if (Math.abs(v - x) < 1e-6) return t
      if (v < x) lo = t; else hi = t
      t = (lo + hi) / 2
    }
    return t
  }

  return (x: number) => {
    if (x <= 0) return 0
    if (x >= 1) return 1
    return sampleY(solve(x))
  }
}
