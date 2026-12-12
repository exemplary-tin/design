import { isEditable } from '../commands/layers'
import { pointInPolygon } from '../geometry/segment'
import type { Vec2 } from '../geometry/vec'
import type { Id, Project } from '../model/types'
import type { ElevationDrawing, Prim } from './elevation'
import type { Box } from './paint'

/**
 * Picking in an elevation (D-081): the pieces of furniture, doors, windows and columns under a point of
 * the drawing, topmost first. Nothing on a hidden or locked layer (D-077), and nothing a wall hides:
 * past a wall face only what is seen through an opening in it counts.
 */
export function elevationStackAt(d: ElevationDrawing, at: Vec2, p: Project): Id[] {
  const pieces = isEditable(p, 'furniture')
  const openings = isEditable(p, 'openings')
  const columns = isEditable(p, 'walls')
  const out: Id[] = []
  const add = (id: Id) => {
    if (!out.includes(id)) out.push(id)
  }
  /** Walks the things drawn from the top down; false once a wall face hides the rest. */
  const visit = (prims: readonly Prim[]): boolean => {
    for (let i = prims.length - 1; i >= 0; i--) {
      const q = prims[i]!
      if (q.kind === 'part') {
        if (pieces && pointInPolygon(at, q.poly)) add(q.piece)
      } else if (q.kind === 'column') {
        if (columns && pointInPolygon(at, q.poly)) add(q.id)
      } else if (q.kind === 'through') {
        if (inBox(at, q.through.clip)) {
          visit(q.through.prims)
          return false
        }
      } else if (inBox(at, q.box)) {
        for (let k = q.openings.length - 1; k >= 0; k--) if (openings && inBox(at, q.openings[k]!.box)) add(q.openings[k]!.id)
        for (const t of q.throughs) if (inBox(at, t.clip)) visit(t.prims)
        return false
      }
    }
    return true
  }
  visit(d.prims)
  return out
}

const inBox = (q: Vec2, b: Box) => q.x >= b.minX && q.x <= b.maxX && q.y >= b.minY && q.y <= b.maxY

/**
 * What a tap picks from the stack under it: the topmost thing, or, when the one thing selected is in the
 * stack, the next one below it (tap again for the piece behind, as in the plan, D-052). Null: nothing there.
 */
export function pickFromStack(stack: readonly Id[], selection: readonly Id[]): Id | null {
  if (stack.length === 0) return null
  if (selection.length === 1) {
    const k = stack.indexOf(selection[0]!)
    if (k >= 0) return stack[(k + 1) % stack.length]!
  }
  return stack[0]!
}
