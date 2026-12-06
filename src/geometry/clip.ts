import { dot, sub } from './vec'
import type { Vec2 } from './vec'

/** Keeps the part of a polygon where lo ≤ (p − origin)·dir ≤ hi (Sutherland–Hodgman, two cuts). */
export function clipToSlab(poly: readonly Vec2[], origin: Vec2, dir: Vec2, lo: number, hi: number): Vec2[] {
  const along = (p: Vec2) => dot(sub(p, origin), dir)
  const cut = (pts: readonly Vec2[], keep: (t: number) => boolean, at: number): Vec2[] => {
    const out: Vec2[] = []
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]!
      const b = pts[(i + 1) % pts.length]!
      const ta = along(a)
      const tb = along(b)
      if (keep(ta)) out.push(a)
      if (keep(ta) !== keep(tb)) {
        const k = (at - ta) / (tb - ta)
        out.push({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k })
      }
    }
    return out
  }
  const first = Number.isFinite(lo) ? cut(poly, (t) => t >= lo, lo) : poly.slice()
  return Number.isFinite(hi) ? cut(first, (t) => t <= hi, hi) : first
}
