import { dot, norm, perpLeft, sub } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'

/**
 * Which is drawn first in an elevation or section: what is farther away, so nearer things cover it
 * (D-076). Everything is a convex solid standing on the plan (a furniture part, a column, a wall face),
 * so for two things that overlap in the drawing:
 *  1. if one lies wholly beyond the other along the look, the farther goes first;
 *  2. else, if a vertical plane runs between them (their plan outlines don't overlap), the one on the
 *     viewer's side of it is in front;
 *  3. else they interpenetrate (a rug under the legs, a chair tucked under the desk top): the lower top
 *     goes first, then the farther.
 * The pairs are then sorted topologically; among things free to go next the farthest goes first, and a
 * cycle is broken at its farthest member.
 */

export interface Box {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export interface Orderable {
  /** Its outline's box in the drawing (x along, y up). */
  box: Box
  /** Its outline in plan, convex (two points for a wall face). */
  ring: readonly Vec2[]
  /** How high its top is (wall faces count as 0: what stands in front of a wall is drawn over it). */
  top: number
  /** Its nearest and farthest extent along the look. */
  far0: number
  far1: number
}

/** Things this close (mm) count as touching, not overlapping. */
const EPS = 1

export const boxesOverlap = (a: Box, b: Box): boolean => a.minX < b.maxX - EPS && b.minX < a.maxX - EPS && a.minY < b.maxY - EPS && b.minY < a.maxY - EPS

/**
 * Is there a line between two convex plan outlines that isn't parallel to the look? Then −1 when `a`
 * lies beyond it (draw `a` first), 1 when `b` does; 0 when they overlap.
 */
export function separate(a: readonly Vec2[], b: readonly Vec2[], n: Vec2): -1 | 0 | 1 {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const e = sub(poly[(i + 1) % poly.length]!, poly[i]!)
      if (Math.hypot(e.x, e.y) < 1e-6) continue
      const axis = norm(perpLeft(e))
      const d = dot(axis, n)
      if (Math.abs(d) < 1e-6) continue // a line along the look: side by side, not one behind the other
      const [a0, a1] = extent(a, axis)
      const [b0, b1] = extent(b, axis)
      if (a1 <= b0 + EPS) return d > 0 ? 1 : -1 // a on the low side of the line: farther when the look runs downwards
      if (b1 <= a0 + EPS) return d > 0 ? -1 : 1
    }
  }
  return 0
}

function extent(poly: readonly Vec2[], axis: Vec2): [number, number] {
  let lo = Infinity
  let hi = -Infinity
  for (const q of poly) {
    const v = dot(q, axis)
    if (v < lo) lo = v
    if (v > hi) hi = v
  }
  return [lo, hi]
}

/** −1: draw `a` first; 1: draw `b` first. */
export function drawOrder(a: Orderable, b: Orderable, n: Vec2): -1 | 1 {
  if (a.far1 <= b.far0 + EPS && !(b.far1 <= a.far0 + EPS)) return 1
  if (b.far1 <= a.far0 + EPS && !(a.far1 <= b.far0 + EPS)) return -1
  const s = separate(a.ring, b.ring, n)
  if (s !== 0) return s
  if (Math.abs(a.top - b.top) > 0.5) return a.top < b.top ? -1 : 1
  return a.far0 + a.far1 >= b.far0 + b.far1 ? -1 : 1
}

/** The things in the order they are drawn, farthest first (see above). */
export function paintOrder<T extends Orderable>(prims: readonly T[], n: Vec2): T[] {
  const k = prims.length
  const after: number[][] = prims.map(() => [])
  const waiting = new Array<number>(k).fill(0)
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      if (!boxesOverlap(prims[i]!.box, prims[j]!.box)) continue
      if (drawOrder(prims[i]!, prims[j]!, n) < 0) {
        after[i]!.push(j)
        waiting[j]!++
      } else {
        after[j]!.push(i)
        waiting[i]!++
      }
    }
  }
  const centre = prims.map((q) => q.far0 + q.far1)
  const done = new Array<boolean>(k).fill(false)
  const out: T[] = []
  for (let step = 0; step < k; step++) {
    let pick = -1
    for (let i = 0; i < k; i++) if (!done[i] && waiting[i] === 0 && (pick < 0 || centre[i]! > centre[pick]!)) pick = i
    // A cycle (three pieces each partly in front of the next): break it at the farthest.
    if (pick < 0) for (let i = 0; i < k; i++) if (!done[i] && (pick < 0 || centre[i]! > centre[pick]!)) pick = i
    done[pick] = true
    out.push(prims[pick]!)
    for (const j of after[pick]!) waiting[j]!--
  }
  return out
}
