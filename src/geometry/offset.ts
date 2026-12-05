import { lineIntersection } from './segment'
import { add, norm, scale, sub } from './vec'
import type { Vec2 } from './vec'

/**
 * Offsets a path sideways by `d`: positive moves it to the right of the walking direction, negative
 * to the left (plan axes, y up). Corners move to where the offset sides meet; an open path's ends move
 * straight sideways. Used to turn a line drawn along a wall's inside face into the wall's centre line.
 */
export function offsetPath(points: readonly Vec2[], closed: boolean, d: number): Vec2[] {
  const n = points.length
  if (n < 2 || d === 0) return points.slice()
  const segs = closed ? n : n - 1
  const dirs: Vec2[] = []
  const rights: Vec2[] = []
  for (let i = 0; i < segs; i++) {
    const dir = norm(sub(points[(i + 1) % n]!, points[i]!))
    dirs.push(dir)
    rights.push({ x: dir.y, y: -dir.x })
  }
  const out: Vec2[] = []
  for (let i = 0; i < n; i++) {
    const p = points[i]!
    const before = closed ? (i - 1 + segs) % segs : i - 1
    const after = closed ? i % segs : i
    if (before < 0) {
      out.push(add(p, scale(rights[0]!, d)))
    } else if (after >= segs) {
      out.push(add(p, scale(rights[segs - 1]!, d)))
    } else {
      const p1 = add(p, scale(rights[before]!, d))
      const p2 = add(p, scale(rights[after]!, d))
      out.push(lineIntersection(p1, dirs[before]!, p2, dirs[after]!) ?? p2)
    }
  }
  return out
}
