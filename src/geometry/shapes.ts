import { add, dist, dot, scale, sub } from './vec'
import type { Vec2 } from './vec'

/**
 * Cleaning up a freehand stroke into a shape (D-020, for notes now and furniture sketches in M2):
 * a straight line, a rectangle, a circle or ellipse, or a polyline with straight segments.
 */
export type Recognized =
  | { kind: 'line'; points: Vec2[]; closed: false }
  | { kind: 'rectangle' | 'ellipse' | 'polygon'; points: Vec2[]; closed: true }
  | { kind: 'polyline'; points: Vec2[]; closed: false }

export function pathLength(pts: readonly Vec2[]): number {
  let s = 0
  for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1]!, pts[i]!)
  return s
}

/** Ramer–Douglas–Peucker simplification. */
export function simplifyPath(pts: readonly Vec2[], eps: number): Vec2[] {
  if (pts.length < 3) return pts.slice()
  const a = pts[0]!
  const b = pts[pts.length - 1]!
  let worst = -1
  let worstD = 0
  for (let i = 1; i < pts.length - 1; i++) {
    const d = distToLine(pts[i]!, a, b)
    if (d > worstD) {
      worstD = d
      worst = i
    }
  }
  if (worstD <= eps) return [a, b]
  const left = simplifyPath(pts.slice(0, worst + 1), eps)
  const right = simplifyPath(pts.slice(worst), eps)
  return [...left.slice(0, -1), ...right]
}

function distToLine(p: Vec2, a: Vec2, b: Vec2): number {
  const l = dist(a, b)
  if (l === 0) return dist(p, a)
  return Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / l
}

export function recognize(pts: readonly Vec2[]): Recognized {
  const first = pts[0]!
  const last = pts[pts.length - 1]!
  const len = pathLength(pts)
  if (pts.length < 3 || len === 0) return { kind: 'line', points: [first, last], closed: false }
  const chord = dist(first, last)
  const maxDev = Math.max(...pts.map((p) => distToLine(p, first, last)))
  if (chord > 0.85 * len && maxDev < 0.08 * chord) return { kind: 'line', points: [first, last], closed: false }

  const closed = chord < 0.2 * len
  if (!closed) return { kind: 'polyline', points: simplifyPath(pts, 0.06 * len), closed: false }

  // Principal axes of the stroke.
  const c = scale(pts.reduce((s, p) => add(s, p), { x: 0, y: 0 }), 1 / pts.length)
  let sxx = 0
  let syy = 0
  let sxy = 0
  for (const p of pts) {
    const d = sub(p, c)
    sxx += d.x * d.x
    syy += d.y * d.y
    sxy += d.x * d.y
  }
  let angle = 0.5 * Math.atan2(2 * sxy, sxx - syy)
  // Near-square to the page: keep it square to the page.
  const snapped = Math.round(angle / (Math.PI / 2)) * (Math.PI / 2)
  if (Math.abs(angle - snapped) < (10 * Math.PI) / 180) angle = snapped
  const u = { x: Math.cos(angle), y: Math.sin(angle) }
  const v = { x: -u.y, y: u.x }
  const us = pts.map((p) => dot(sub(p, c), u))
  const vs = pts.map((p) => dot(sub(p, c), v))
  const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)]
  const cu = (u0 + u1) / 2
  const cv = (v0 + v1) / 2
  const ra = (u1 - u0) / 2
  const rb = (v1 - v0) / 2
  const centre = add(c, add(scale(u, cu), scale(v, cv)))
  const at = (pu: number, pv: number) => add(centre, add(scale(u, pu), scale(v, pv)))

  // How round is it? Normalised radius of every point.
  const radii = pts.map((_, i) => Math.hypot((us[i]! - cu) / (ra || 1), (vs[i]! - cv) / (rb || 1)))
  const mean = radii.reduce((s, r) => s + r, 0) / radii.length
  const spread = Math.sqrt(radii.reduce((s, r) => s + (r - mean) ** 2, 0) / radii.length)

  const corners = simplifyPath([...pts, first], 0.08 * Math.max(ra, rb) * 2)
  const cornerCount = corners.length - 1
  if (cornerCount === 4 && spread > 0.08) {
    return { kind: 'rectangle', points: [at(-ra, -rb), at(ra, -rb), at(ra, rb), at(-ra, rb)], closed: true }
  }
  if (spread < 0.14) {
    const out: Vec2[] = []
    for (let i = 0; i < 48; i++) {
      const t = (i / 48) * Math.PI * 2
      out.push(at(Math.cos(t) * ra, Math.sin(t) * rb))
    }
    return { kind: 'ellipse', points: out, closed: true }
  }
  return { kind: 'polygon', points: corners.slice(0, -1), closed: true }
}

/** Light smoothing for a freehand stroke kept as drawn (Snap off). */
export function smooth(pts: readonly Vec2[]): Vec2[] {
  if (pts.length < 3) return pts.slice()
  const out: Vec2[] = [pts[0]!]
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1]!
    const b = pts[i]!
    const c = pts[i + 1]!
    out.push({ x: (a.x + 2 * b.x + c.x) / 4, y: (a.y + 2 * b.y + c.y) / 4 })
  }
  out.push(pts[pts.length - 1]!)
  return out
}
