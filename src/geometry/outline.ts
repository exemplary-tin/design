import type { Outline } from '../model/types'
import { signedArea } from './segment'
import { add, cross, dist, norm, perpLeft, scale, sub } from './vec'
import type { Vec2 } from './vec'

/**
 * Outlines made of straight sides and circular arcs (a sketched piece, D-038). Corners run
 * counter-clockwise (y up); side i goes from corner i to the next; its bulge is how far the middle of
 * the side bows out to the right of its direction — outwards — in mm (0: straight).
 */

export interface ArcSide {
  centre: Vec2
  radius: number
  /** Angle of the start, radians. */
  start: number
  /** Signed sweep, radians: positive counter-clockwise. */
  sweep: number
}

/** The circle a bowed side lies on, or null for a straight side. */
export function arcOf(a: Vec2, b: Vec2, bulge: number): ArcSide | null {
  const c = dist(a, b)
  if (Math.abs(bulge) < 1e-6 || c < 1e-9) return null
  const u = scale(sub(b, a), 1 / c)
  const right = { x: u.y, y: -u.x }
  const mid = scale(add(a, b), 0.5)
  const s = bulge
  const radius = (s * s + (c / 2) ** 2) / (2 * Math.abs(s))
  const centre = add(mid, scale(right, s - Math.sign(s) * radius))
  const start = Math.atan2(a.y - centre.y, a.x - centre.x)
  const sweep = Math.sign(s) * 4 * Math.atan((2 * Math.abs(s)) / c)
  return { centre, radius, start, sweep }
}

/** The bulge of a side from a to b on a circle of this radius, bowing the way `sign` says (the shorter arc). */
export function bulgeForRadius(a: Vec2, b: Vec2, radius: number, sign: number): number {
  const h = dist(a, b) / 2
  const r = Math.max(radius, h)
  return Math.sign(sign || 1) * (r - Math.sqrt(Math.max(0, r * r - h * h)))
}

/** Points along a side, from a (included) to b (left out): just a for a straight side. */
export function sidePoints(a: Vec2, b: Vec2, bulge: number, stepDeg = 6): Vec2[] {
  const arc = arcOf(a, b, bulge)
  if (!arc) return [a]
  const n = Math.max(2, Math.ceil(Math.abs(arc.sweep) / ((stepDeg * Math.PI) / 180)))
  const out: Vec2[] = [a]
  for (let i = 1; i < n; i++) {
    const t = arc.start + (arc.sweep * i) / n
    out.push({ x: arc.centre.x + Math.cos(t) * arc.radius, y: arc.centre.y + Math.sin(t) * arc.radius })
  }
  return out
}

/** The outline as a polygon (arcs as short straight pieces). */
export function outlinePolygon(o: Outline, stepDeg = 6): Vec2[] {
  return o.points.flatMap((a, i) => sidePoints(a, o.points[(i + 1) % o.points.length]!, o.bulge[i] ?? 0, stepDeg))
}

/** The direction a side leaves its start in and arrives at its end in. */
export function sideTangents(a: Vec2, b: Vec2, bulge: number): { start: Vec2; end: Vec2 } {
  const arc = arcOf(a, b, bulge)
  if (!arc) {
    const d = norm(sub(b, a))
    return { start: d, end: d }
  }
  const turn = Math.sign(arc.sweep)
  const tangentAt = (p: Vec2) => scale(norm(perpLeft(sub(p, arc.centre))), turn)
  return { start: tangentAt(a), end: tangentAt(b) }
}

export function outlineBounds(o: Outline): { minX: number; minY: number; maxX: number; maxY: number } {
  const pts = outlinePolygon(o, 2)
  const xs = pts.map((q) => q.x)
  const ys = pts.map((q) => q.y)
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) }
}

/** The outline moved and turned: every corner through `f` (a rigid motion keeps the bulges). */
export function mapOutline(o: Outline, f: (q: Vec2) => Vec2): Outline {
  return { points: o.points.map(f), bulge: [...o.bulge] }
}

/** The outline running counter-clockwise (reversed if it ran the other way; bulges follow their sides). */
export function counterClockwise(o: Outline): Outline {
  if (signedArea(outlinePolygon(o, 10)) >= 0) return o
  const n = o.points.length
  const points = [...o.points].reverse()
  // Side i of the reversed outline is side n - 2 - i of the original run backwards: the same arc bows
  // to the other hand of its new direction.
  const bulge = points.map((_, i) => -(o.bulge[(2 * n - 2 - i) % n] ?? 0))
  return { points, bulge }
}

/** A rectangle w × d from the origin, as an outline. */
export function rectOutline(w: number, d: number): Outline {
  return {
    points: [
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: d },
      { x: 0, y: d },
    ],
    bulge: [0, 0, 0, 0],
  }
}

/** The length of each side (along the arc for a bowed one). */
export function sideLength(a: Vec2, b: Vec2, bulge: number): number {
  const arc = arcOf(a, b, bulge)
  return arc ? Math.abs(arc.sweep) * arc.radius : dist(a, b)
}

/** How far the outline turns at corner `i`, degrees: positive left (a convex corner of a counter-clockwise outline). */
export function cornerTurn(o: Outline, i: number): number {
  const n = o.points.length
  const prev = (i - 1 + n) % n
  const inDir = sideTangents(o.points[prev]!, o.points[i]!, o.bulge[prev] ?? 0).end
  const outDir = sideTangents(o.points[i]!, o.points[(i + 1) % n]!, o.bulge[i] ?? 0).start
  return (Math.atan2(cross(inDir, outDir), inDir.x * outDir.x + inDir.y * outDir.y) * 180) / Math.PI
}
