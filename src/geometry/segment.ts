import { add, cross, dot, scale, sub } from './vec'
import type { Vec2 } from './vec'

/** Closest point to `p` on segment a–b; `t` is 0 at a and 1 at b. */
export function closestOnSegment(p: Vec2, a: Vec2, b: Vec2): { point: Vec2; t: number; dist: number } {
  const ab = sub(b, a)
  const l2 = dot(ab, ab)
  const t = l2 === 0 ? 0 : Math.min(1, Math.max(0, dot(sub(p, a), ab) / l2))
  const point = add(a, scale(ab, t))
  return { point, t, dist: Math.hypot(p.x - point.x, p.y - point.y) }
}

/** Where the infinite lines p1 + s·d1 and p2 + u·d2 cross, or null when parallel. */
export function lineIntersection(p1: Vec2, d1: Vec2, p2: Vec2, d2: Vec2): Vec2 | null {
  const den = cross(d1, d2)
  if (Math.abs(den) < 1e-12 * (Math.hypot(d1.x, d1.y) * Math.hypot(d2.x, d2.y) || 1)) return null
  const s = cross(sub(p2, p1), d2) / den
  return add(p1, scale(d1, s))
}

/**
 * Where segments a1–a2 and b1–b2 cross: t along a, u along b (both 0–1). Parallel segments,
 * including overlapping ones, return null.
 */
export function segmentIntersection(
  a1: Vec2,
  a2: Vec2,
  b1: Vec2,
  b2: Vec2,
): { point: Vec2; t: number; u: number } | null {
  const da = sub(a2, a1)
  const db = sub(b2, b1)
  const den = cross(da, db)
  if (Math.abs(den) < 1e-9) return null
  const ab = sub(b1, a1)
  const t = cross(ab, db) / den
  const u = cross(ab, da) / den
  if (t < 0 || t > 1 || u < 0 || u > 1) return null
  return { point: add(a1, scale(da, t)), t, u }
}

/** Signed area of a polygon: positive when its points run counter-clockwise (plan axes, y up). */
export function signedArea(poly: readonly Vec2[]): number {
  let s = 0
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!
    const q = poly[(i + 1) % poly.length]!
    s += p.x * q.y - q.x * p.y
  }
  return s / 2
}

/** Is p inside the polygon (even-odd rule)? */
export function pointInPolygon(p: Vec2, poly: readonly Vec2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!
    const b = poly[j]!
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

export interface Rect {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export function rectFromPoints(a: Vec2, b: Vec2): Rect {
  return { minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) }
}

export function pointInRect(p: Vec2, r: Rect): boolean {
  return p.x >= r.minX && p.x <= r.maxX && p.y >= r.minY && p.y <= r.maxY
}

/** Does segment a–b touch rectangle r (an end inside, or crossing an edge)? */
export function segmentTouchesRect(a: Vec2, b: Vec2, r: Rect): boolean {
  if (pointInRect(a, r) || pointInRect(b, r)) return true
  const c = [
    { x: r.minX, y: r.minY },
    { x: r.maxX, y: r.minY },
    { x: r.maxX, y: r.maxY },
    { x: r.minX, y: r.maxY },
  ]
  for (let i = 0; i < 4; i++) if (segmentIntersection(a, b, c[i]!, c[(i + 1) % 4]!)) return true
  return false
}
