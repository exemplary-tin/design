import { moveNode, moveNodes, moveWallParallel, nodesOfWalls } from '../commands/move'
import { deleteWalls } from '../commands/walls'
import { wallGeometry } from '../derive/plan'
import { gridLevel } from '../geometry/grid'
import { closestOnSegment, pointInRect, rectFromPoints, segmentTouchesRect } from '../geometry/segment'
import { snapPoint } from '../geometry/snap'
import type { SnapResult } from '../geometry/snap'
import { dist, dot, perpLeft, sub } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import type { Id, Project } from '../model/types'
import { produce } from 'immer'
import { snapActive, useEditor } from '../store/editor'
import type { Tool, ToolPointer } from './types'

/**
 * The Select tool (M1a step 5, D-025). A press, in order of priority:
 *  - on a corner handle of a selected wall: drag that corner (it snaps and joins like drawing);
 *  - on a wall: select it (Shift: add or remove) and drag — one wall slides sideways keeping its angles
 *    (D-023), several walls move together;
 *  - on empty paper with a mouse or Pencil: a selection box — dragged rightwards it selects walls
 *    inside it, leftwards walls it touches. A finger on empty paper moves the view instead; a finger
 *    tap there clears the selection.
 * Delete removes the selection, arrow keys nudge it (10 mm, Shift 100 mm), Esc clears it.
 */

const HIT_PX = 8
const HANDLE_PX = { mouse: 10, pen: 12, touch: 22 }
const DRAG_PX = 4
const SNAP_PX = 12
const STEP = 10

type Press =
  | { kind: 'box'; from: Vec2; at: Vec2; moved: boolean; shift: boolean }
  | { kind: 'walls'; from: Vec2; at: Vec2; moved: boolean; ids: Id[]; base: Project; wasSelected: boolean; hit: Id; shift: boolean }
  | { kind: 'node'; from: Vec2; at: Vec2; moved: boolean; node: Id; anchor: Vec2 | null; base: Project }

let press: Press | null = null

export function wallAt(e: Pick<ToolPointer, 'plan' | 'zoom'>, project = useEditor.getState().project): Id | null {
  let best: { id: Id; d: number } | null = null
  for (const g of wallGeometry(project).values()) {
    const c = closestOnSegment(e.plan, g.a, g.b)
    const reach = Math.max(g.thickness / 2, HIT_PX / e.zoom)
    if (c.dist <= reach && (!best || c.dist < best.d)) best = { id: g.id, d: c.dist }
  }
  return best?.id ?? null
}

/** A corner handle of a selected wall under the pointer: the node and the wall's other end. */
function handleAt(e: ToolPointer): { node: Id; anchor: Vec2 | null } | null {
  const { project, selection } = useEditor.getState()
  const reach = HANDLE_PX[e.type] / e.zoom
  let best: { node: Id; anchor: Vec2 | null; d: number } | null = null
  for (const id of selection) {
    const w = project.walls[id]
    if (!w) continue
    for (const [end, other] of [
      [w.a, w.b],
      [w.b, w.a],
    ] as const) {
      const n = project.nodes[end]!
      const d = dist(e.plan, n)
      if (d <= reach && (!best || d < best.d)) {
        const o = project.nodes[other]!
        best = { node: end, anchor: { x: o.x, y: o.y }, d }
      }
    }
  }
  return best ? { node: best.node, anchor: best.anchor } : null
}

export function deleteSelection() {
  const s = useEditor.getState()
  if (s.selection.length === 0) return
  const ids = s.selection
  s.commit(ids.length === 1 ? 'Delete wall' : 'Delete walls', (p) => deleteWalls(p, ids))
}

export function selectAll() {
  const s = useEditor.getState()
  s.select(Object.keys(s.project.walls))
}

const snapOn = () => snapActive(useEditor.getState())
const roundStep = (v: number) => (snapOn() ? Math.round(v / STEP) * STEP : Math.round(v))

/** Where a dragged corner lands: snapped like drawing, from the other end of its wall. */
function cornerTarget(e: ToolPointer, base: Project, node: Id, anchor: Vec2 | null): SnapResult {
  const others = Object.values(base.nodes).filter((n) => n.id !== node)
  const walls = [...wallGeometry(base).values()].filter((g) => {
    const w = base.walls[g.id]!
    return w.a !== node && w.b !== node
  })
  return snapPoint({
    raw: e.plan,
    from: anchor,
    start: null,
    nodes: others.map((n) => ({ id: n.id, p: { x: n.x, y: n.y } })),
    walls: walls.map((g) => ({ id: g.id, a: g.a, b: g.b })),
    snapOn: snapOn(),
    tol: SNAP_PX / e.zoom,
    gridStep: gridLevel(e.zoom).minor,
  })
}

/** The change a wall drag makes, as a recipe (used for the live preview and the final commit). */
function wallMove(p: Press & { kind: 'walls' }, e: ToolPointer): ((d: Project) => void) | null {
  const delta = sub(e.plan, p.from)
  if (p.ids.length === 1) {
    const w = p.base.walls[p.ids[0]!]!
    const a = p.base.nodes[w.a]!
    const b = p.base.nodes[w.b]!
    const n = perpLeft({ x: (b.x - a.x) / dist(a, b), y: (b.y - a.y) / dist(a, b) })
    const offset = roundStep(dot(delta, n))
    if (offset === 0) return null
    return (d) => moveWallParallel(d, w.id, offset)
  }
  const step = { x: roundStep(delta.x), y: roundStep(delta.y) }
  if (step.x === 0 && step.y === 0) return null
  const nodes = nodesOfWalls(p.base, p.ids)
  return (d) => moveNodes(d, nodes, step)
}

export const selectTool: Tool = {
  down(e) {
    const s = useEditor.getState()
    if (e.type === 'pen') s.notePen()
    const handle = handleAt(e)
    if (handle) {
      press = { kind: 'node', from: e.plan, at: e.screen, moved: false, node: handle.node, anchor: handle.anchor, base: s.project }
      return true
    }
    const hit = wallAt(e)
    if (hit) {
      const wasSelected = s.selection.includes(hit)
      let ids = s.selection
      if (e.shift) ids = wasSelected ? ids : [...ids, hit]
      else if (!wasSelected) ids = [hit]
      s.select(ids)
      press = { kind: 'walls', from: e.plan, at: e.screen, moved: false, ids, base: s.project, wasSelected, hit, shift: e.shift }
      return true
    }
    if (e.type === 'touch') return false // a finger on empty paper moves the view
    press = { kind: 'box', from: e.plan, at: e.screen, moved: false, shift: e.shift }
    return true
  },

  move(e) {
    if (!press) return
    if (!press.moved && dist(e.screen, press.at) < DRAG_PX) return
    press.moved = true
    const s = useEditor.getState()
    if (press.kind === 'box') {
      // Dragged rightwards: walls inside; leftwards: walls touched.
      s.setBox({ ...rectFromPoints(press.from, e.plan), touching: e.plan.x < press.from.x })
    } else if (press.kind === 'walls') {
      const recipe = wallMove(press, e)
      s.setPreview(recipe ? produce(press.base, recipe) : null)
    } else {
      const target = cornerTarget(e, press.base, press.node, press.anchor)
      const node = press.node
      s.setPreview(produce(press.base, (d) => moveNode(d, node, target.p)))
    }
  },

  up(e) {
    const p = press
    press = null
    if (!p) return
    const s = useEditor.getState()
    if (p.kind === 'box') {
      s.setBox(null)
      if (!p.moved) {
        if (!p.shift) s.select([])
        return
      }
      const r = rectFromPoints(p.from, e.plan)
      const touching = e.plan.x < p.from.x
      const found = [...wallGeometry(s.project).values()]
        .filter((g) => (touching ? segmentTouchesRect(g.a, g.b, r) : pointInRect(g.a, r) && pointInRect(g.b, r)))
        .map((g) => g.id)
      s.select(p.shift ? [...new Set([...s.selection, ...found])] : found)
    } else if (p.kind === 'walls') {
      if (!p.moved) {
        // A Shift-click on an already selected wall takes it out of the selection.
        if (p.shift && p.wasSelected) s.select(s.selection.filter((id) => id !== p.hit))
        s.setPreview(null)
        return
      }
      const recipe = wallMove(p, e)
      if (recipe) s.commit(p.ids.length === 1 ? 'Move wall' : 'Move walls', recipe)
      else s.setPreview(null)
    } else {
      if (!p.moved) return
      const target = cornerTarget(e, p.base, p.node, p.anchor)
      s.commit('Move corner', (d) => moveNode(d, p.node, target.p))
    }
  },

  hover(e) {
    const s = useEditor.getState()
    const handle = handleAt(e)
    if (handle) return s.setHover({ kind: 'handle', id: handle.node })
    const hit = wallAt(e)
    s.setHover(hit ? { kind: 'wall', id: hit } : null)
  },

  cancel() {
    press = null
    const s = useEditor.getState()
    s.setPreview(null)
    s.setBox(null)
  },

  leave() {
    useEditor.getState().setHover(null)
  },

  tap(e) {
    if (!wallAt(e)) useEditor.getState().select([])
  },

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
    const arrows: Record<string, Vec2> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: 1 }, ArrowDown: { x: 0, y: -1 } }
    const dir = arrows[e.key]
    if (dir && s.selection.length > 0) {
      const step = e.shiftKey ? 100 : STEP
      const nodes = nodesOfWalls(s.project, s.selection)
      s.commit('Nudge', (d) => moveNodes(d, nodes, { x: dir.x * step, y: dir.y * step }))
      return true
    }
    return false
  },
}
