import type { Id, Wall, WallNode } from '../../model/types'
import { lineIntersection } from '../segment'
import { add, dist, dot, norm, perpLeft, scale, sub } from '../vec'
import type { Vec2 } from '../vec'

/**
 * Wall outlines with clean joins.
 *
 * At every node the walls that meet there are sorted by direction (counter-clockwise). Between two
 * neighbours, the left face of one and the right face of the next cross at one point: the corner
 * they share. That rule handles L-corners, T-junctions, crosses and different thicknesses alike.
 * Each wall's outline also passes through the node itself, so the walls' outlines tile the junction
 * without a gap. Special cases:
 *  - a free end gets a square end;
 *  - two walls in a straight line (faces parallel) get square ends, which leaves a step if their
 *    thicknesses differ;
 *  - a very sharp angle would put the mitre point far away: it is cut off (bevel) instead;
 *  - a mitre point beyond the far end of a short wall falls back to a square end.
 */

/** A mitre may reach at most this many half-thicknesses from the node before it is bevelled. */
const MITRE_LIMIT = 6

export interface WallGeometry {
  id: Id
  a: Vec2
  b: Vec2
  /** Unit direction from a to b. */
  dir: Vec2
  length: number
  thickness: number
  /** Outline, counter-clockwise, in plan mm. */
  polygon: Vec2[]
}

interface WallEnd {
  wall: Wall
  /** Direction from this node along the wall, unit. */
  out: Vec2
  angle: number
  half: number
  length: number
  /** Corner on the wall's left / right side at this node (left = counter-clockwise of `out`). */
  left: Vec2
  right: Vec2
}

export function computeWallGeometry(
  nodes: Readonly<Record<Id, WallNode>>,
  walls: Readonly<Record<Id, Wall>>,
): Map<Id, WallGeometry> {
  const ends = new Map<Id, WallEnd[]>() // node id → wall ends meeting there
  const pos = (id: Id): Vec2 | undefined => nodes[id]

  // Room dividers (separators) have no body: they take no part in corners.
  const solid = Object.values(walls).filter((w) => w.kind !== 'separator')
  for (const wall of solid) {
    const a = pos(wall.a)
    const b = pos(wall.b)
    if (!a || !b) continue
    const length = dist(a, b)
    if (length === 0) continue
    const d = norm(sub(b, a))
    const half = wall.thickness / 2
    const push = (nodeId: Id, out: Vec2) => {
      const list = ends.get(nodeId) ?? []
      list.push({ wall, out, angle: Math.atan2(out.y, out.x), half, length, left: a, right: a })
      ends.set(nodeId, list)
    }
    push(wall.a, d)
    push(wall.b, scale(d, -1))
  }

  for (const [nodeId, list] of ends) {
    const n = pos(nodeId)!
    list.sort((p, q) => p.angle - q.angle)
    if (list.length === 1) {
      const e = list[0]!
      e.left = add(n, scale(perpLeft(e.out), e.half))
      e.right = add(n, scale(perpLeft(e.out), -e.half))
      continue
    }
    for (let i = 0; i < list.length; i++) {
      const e = list[i]!
      const next = list[(i + 1) % list.length]!
      // The sector between e (counter-clockwise side) and next is bounded by e's left face and next's right face.
      const eLeft = add(n, scale(perpLeft(e.out), e.half))
      const nextRight = add(n, scale(perpLeft(next.out), -next.half))
      const corner = lineIntersection(eLeft, e.out, nextRight, next.out)
      const reach = Math.max(e.half, next.half) * MITRE_LIMIT
      const usable =
        corner !== null &&
        dist(corner, n) <= reach &&
        dot(sub(corner, n), e.out) < e.length * 0.95 &&
        dot(sub(corner, n), next.out) < next.length * 0.95
      e.left = usable ? corner : eLeft
      next.right = usable ? corner : nextRight
    }
  }

  const out = new Map<Id, WallGeometry>()
  for (const wall of solid) {
    const a = pos(wall.a)
    const b = pos(wall.b)
    const atA = ends.get(wall.a)?.find((e) => e.wall === wall && e.out.x * (b!.x - a!.x) + e.out.y * (b!.y - a!.y) > 0)
    const atB = ends.get(wall.b)?.find((e) => e.wall === wall && e.out.x * (a!.x - b!.x) + e.out.y * (a!.y - b!.y) > 0)
    if (!a || !b || !atA || !atB) continue
    // Counter-clockwise: right side at a → (b's left = same side) → around b → left side at a → around a.
    const polygon: Vec2[] = [atA.right, atB.left]
    if ((ends.get(wall.b)?.length ?? 0) > 1) polygon.push(b)
    polygon.push(atB.right, atA.left)
    if ((ends.get(wall.a)?.length ?? 0) > 1) polygon.push(a)
    out.set(wall.id, {
      id: wall.id,
      a,
      b,
      dir: norm(sub(b, a)),
      length: dist(a, b),
      thickness: wall.thickness,
      polygon,
    })
  }
  return out
}

/** SVG path data for a polygon. */
export function polygonPath(poly: readonly Vec2[]): string {
  if (poly.length === 0) return ''
  return `M${poly.map((p) => `${round2(p.x)} ${round2(p.y)}`).join('L')}Z`
}

const round2 = (v: number) => Math.round(v * 100) / 100
