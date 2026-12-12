import { signedArea } from './segment'
import { cross, dot, sub } from './vec'
import type { Vec2 } from './vec'

/** Does the polygon turn the same way at every corner (either winding)? */
export function isConvex(poly: readonly Vec2[]): boolean {
  let sign = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    const c = poly[(i + 2) % poly.length]!
    const turn = cross(sub(b, a), sub(c, b))
    if (Math.abs(turn) < 1e-9) continue
    if (sign === 0) sign = Math.sign(turn)
    else if (Math.sign(turn) !== sign) return false
  }
  return true
}

/** The part of `subject` (any simple polygon) inside the convex polygon `clip` (Sutherland–Hodgman). */
export function clipToConvex(subject: readonly Vec2[], clip: readonly Vec2[]): Vec2[] {
  const turn = Math.sign(signedArea(clip)) || 1
  let out = subject.slice()
  for (let i = 0; i < clip.length && out.length > 0; i++) {
    const a = clip[i]!
    const b = clip[(i + 1) % clip.length]!
    const ab = sub(b, a)
    const side = (p: Vec2) => turn * cross(ab, sub(p, a))
    const pts = out
    out = []
    for (let k = 0; k < pts.length; k++) {
      const p = pts[k]!
      const q = pts[(k + 1) % pts.length]!
      const sp = side(p)
      const sq = side(q)
      if (sp >= 0) out.push(p)
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq)
        out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t })
      }
    }
  }
  return out
}

/**
 * How much two outlines overlap, mm² (0 when they only touch). Exact when either is convex; when
 * neither is, the second one's convex hull stands in for it (an overestimate).
 */
export function overlapArea(a: readonly Vec2[], b: readonly Vec2[]): number {
  if (a.length < 3 || b.length < 3) return 0
  if (isConvex(b)) return Math.abs(signedArea(clipToConvex(a, b)))
  if (isConvex(a)) return Math.abs(signedArea(clipToConvex(b, a)))
  return Math.abs(signedArea(clipToConvex(a, convexHull(b))))
}

/** Convex hull (counter-clockwise), Andrew's monotone chain. */
export function convexHull(points: readonly Vec2[]): Vec2[] {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  if (pts.length < 3) return pts
  const turn = (o: Vec2, a: Vec2, b: Vec2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const lower: Vec2[] = []
  for (const p of pts) {
    while (lower.length >= 2 && turn(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop()
    lower.push(p)
  }
  const upper: Vec2[] = []
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]!
    while (upper.length >= 2 && turn(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop()
    upper.push(p)
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)]
}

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
