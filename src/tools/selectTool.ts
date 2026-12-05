import { deleteWalls } from '../commands/walls'
import { wallGeometry } from '../derive/plan'
import { closestOnSegment } from '../geometry/segment'
import type { Id } from '../model/types'
import { useEditor } from '../store/editor'
import type { Tool, ToolPointer } from './types'

/** Select tool, first version: tap a wall to select it (its properties open); Delete removes it. */

const HIT_PX = 8

export function wallAt(e: ToolPointer): Id | null {
  let best: { id: Id; d: number } | null = null
  for (const g of wallGeometry(useEditor.getState().project).values()) {
    const c = closestOnSegment(e.plan, g.a, g.b)
    const reach = Math.max(g.thickness / 2, HIT_PX / e.zoom)
    if (c.dist <= reach && (!best || c.dist < best.d)) best = { id: g.id, d: c.dist }
  }
  return best?.id ?? null
}

export function deleteSelection() {
  const s = useEditor.getState()
  if (s.selection.length === 0) return
  const ids = s.selection
  s.commit(ids.length === 1 ? 'Delete wall' : 'Delete walls', (p) => deleteWalls(p, ids))
}

export const selectTool: Tool = {
  down(e) {
    const s = useEditor.getState()
    if (e.type === 'pen') s.notePen()
    const hit = wallAt(e)
    s.select(hit ? [hit] : [])
    return hit !== null // a press on empty paper pans
  },
  move() {},
  up() {},
  hover() {},
  cancel() {},
  leave() {},
  key(e) {
    const s = useEditor.getState()
    if ((e.key === 'Delete' || e.key === 'Backspace') && s.selection.length > 0) {
      deleteSelection()
      return true
    }
    if (e.key === 'Escape' && s.selection.length > 0) {
      s.select([])
      return true
    }
    return false
  },
}
