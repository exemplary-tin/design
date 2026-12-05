import { lineIntersection } from '../geometry/segment'
import { add, cross, dist, norm, perpLeft, scale, sub } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import type { Id, Project } from '../model/types'

/**
 * Moving walls and corners (M1a step 5). Like changing a length (D-023), moves keep angles where they
 * can: a wall dragged sideways keeps its direction, and its ends slide along the walls they join.
 */

/**
 * Slides a wall sideways by `offset` mm (positive: to the wall's left, looking from a to b). Each end
 * joined to exactly one other, non-parallel wall slides along that wall, so its angle is kept; other
 * ends (free, or at a junction of several walls) move straight across.
 */
export function moveWallParallel(p: Project, wallId: Id, offset: number): void {
  const w = p.walls[wallId]
  if (!w || offset === 0) return
  const a = p.nodes[w.a]!
  const b = p.nodes[w.b]!
  if (dist(a, b) === 0) return
  const dir = norm(sub(b, a))
  const shift = scale(perpLeft(dir), offset)
  const lineAt = add(a, shift) // a point on the moved line
  const target = (nodeId: Id): Vec2 => {
    const node = p.nodes[nodeId]!
    const joined = Object.values(p.walls).filter((v) => v.id !== w.id && (v.a === nodeId || v.b === nodeId))
    if (joined.length === 1) {
      const v = joined[0]!
      const far = p.nodes[v.a === nodeId ? v.b : v.a]!
      const along = norm(sub(node, far))
      if (Math.abs(cross(along, dir)) > 1e-6) {
        const hit = lineIntersection(far, along, lineAt, dir)
        if (hit) return hit
      }
    }
    return add(node, shift)
  }
  const ta = target(w.a)
  const tb = target(w.b)
  a.x = Math.round(ta.x)
  a.y = Math.round(ta.y)
  b.x = Math.round(tb.x)
  b.y = Math.round(tb.y)
}

/** Moves corners by the same amount (moving a group of selected walls). */
export function moveNodes(p: Project, nodeIds: Iterable<Id>, delta: Vec2): void {
  for (const id of new Set(nodeIds)) {
    const n = p.nodes[id]
    if (!n) continue
    n.x = Math.round(n.x + delta.x)
    n.y = Math.round(n.y + delta.y)
  }
}

/** Puts one corner at a new place; the walls joined there follow. */
export function moveNode(p: Project, nodeId: Id, to: Vec2): void {
  const n = p.nodes[nodeId]
  if (!n) return
  n.x = Math.round(to.x)
  n.y = Math.round(to.y)
}

/** The corners of the given walls. */
export function nodesOfWalls(p: Project, wallIds: Iterable<Id>): Id[] {
  const out = new Set<Id>()
  for (const id of wallIds) {
    const w = p.walls[id]
    if (w) {
      out.add(w.a)
      out.add(w.b)
    }
  }
  return [...out]
}
