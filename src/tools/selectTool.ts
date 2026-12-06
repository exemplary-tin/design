import { produce } from 'immer'
import { deleteItems, moveItems } from '../commands/items'
import { isEditable } from '../commands/layers'
import { moveNode, moveNodes, moveWallParallel, nodesOfWalls } from '../commands/move'
import { clampOffset } from '../commands/openings'
import { setLabelOffset } from '../commands/rooms'
import { planDrawing } from '../derive/drawing'
import { separatorLines, wallGeometry } from '../derive/plan'
import { onFloor } from '../geometry/rooms'
import { pointInRect, rectFromPoints, segmentTouchesRect } from '../geometry/segment'
import type { Rect } from '../geometry/segment'
import { snapPoint } from '../geometry/snap'
import type { SnapResult } from '../geometry/snap'
import { add, dist, dot, perpLeft, sub } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import type { Id, Project } from '../model/types'
import { snapActive, useEditor } from '../store/editor'
import { gridStepFor, itemAt } from './common'
import type { Tool, ToolPointer } from './types'

/**
 * The Select tool (M1a step 5, D-025; extended in M1b). A press, in order of priority:
 *  - on a corner handle of a selected wall: drag that corner (it snaps and joins like drawing);
 *  - on a door or window: select it and slide it along its wall;
 *  - on a room label: select the room and drag the label (D-037; a finger drags it too);
 *  - on a column, dimension, note or wall: select it (Shift: add or remove) and drag — one wall slides
 *    sideways keeping its angles (D-023), anything else moves; a selection of several moves together;
 *  - on empty paper (or inside a room) with a mouse or Pencil: a selection box — rightwards it selects
 *    what lies inside, leftwards what it touches. A tap there selects the room under it.
 *    A finger on empty paper moves the view; a finger tap selects the room or clears the selection.
 * Delete removes the selection, arrow keys nudge it (10 mm, Shift 100 mm), Esc clears it.
 */

const HANDLE_PX = { mouse: 10, pen: 12, touch: 22 }
const DRAG_PX = 4
const SNAP_PX = 12
const STEP = 10

type Press =
  | { kind: 'box'; from: Vec2; at: Vec2; moved: boolean; shift: boolean; zoom: number }
  | { kind: 'items'; from: Vec2; at: Vec2; moved: boolean; ids: Id[]; base: Project; wasSelected: boolean; hit: Id; shift: boolean }
  | { kind: 'opening'; from: Vec2; at: Vec2; moved: boolean; id: Id; base: Project }
  | { kind: 'label'; from: Vec2; at: Vec2; moved: boolean; id: Id; base: Project; last: Vec2 }
  | { kind: 'node'; from: Vec2; at: Vec2; moved: boolean; node: Id; anchor: Vec2 | null; base: Project }

let press: Press | null = null

/** The wall under a point (kept for callers that only care about walls). */
export function wallAt(e: Pick<ToolPointer, 'plan' | 'zoom'>, project = useEditor.getState().project): Id | null {
  const hit = itemAt(project, e.plan, e.zoom, { rooms: false })
  return hit?.kind === 'wall' ? hit.id : null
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
  const ids = s.selection.filter((id) => !s.project.rooms[id]) // rooms come from walls: delete their walls instead
  if (ids.length === 0) return
  s.commit(ids.length === 1 ? 'Delete' : `Delete ${ids.length} items`, (p) => deleteItems(p, ids))
}

/** Selects everything on the layers that can be changed (shown and unlocked, D-032). */
export function selectAll() {
  const s = useEditor.getState()
  const p = s.project
  s.select([
    ...(isEditable(p, 'walls') ? [...Object.keys(p.walls), ...Object.keys(p.columns)] : []),
    ...(isEditable(p, 'dimensions') ? Object.keys(p.dimensions) : []),
    ...(isEditable(p, 'notes') ? Object.keys(p.notes) : []),
  ])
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
    gridStep: gridStepFor(base, e.zoom),
  })
}

/** The change dragging a selection makes, as a recipe (used for the live preview and the commit). */
function itemsMove(p: Press & { kind: 'items' }, e: ToolPointer): ((d: Project) => void) | null {
  const delta = sub(e.plan, p.from)
  const walls = p.ids.filter((id) => p.base.walls[id])
  const others = p.ids.filter((id) => !p.base.walls[id] && !p.base.openings[id] && !p.base.rooms[id])
  if (walls.length === 1 && others.length === 0 && p.base.walls[walls[0]!]!.kind !== 'separator') {
    const w = p.base.walls[walls[0]!]!
    const a = p.base.nodes[w.a]!
    const b = p.base.nodes[w.b]!
    const n = perpLeft({ x: (b.x - a.x) / dist(a, b), y: (b.y - a.y) / dist(a, b) })
    const offset = roundStep(dot(delta, n))
    if (offset === 0) return null
    return (d) => moveWallParallel(d, w.id, offset)
  }
  const step = { x: roundStep(delta.x), y: roundStep(delta.y) }
  if (step.x === 0 && step.y === 0) return null
  const nodes = nodesOfWalls(p.base, walls)
  return (d) => {
    moveNodes(d, nodes, step)
    moveItems(d, others, step)
  }
}

/** Slide a door or window along its wall. */
function openingMove(p: Press & { kind: 'opening' }, e: ToolPointer): ((d: Project) => void) | null {
  const o = p.base.openings[p.id]!
  const g = wallGeometry(p.base).get(o.wallId)
  if (!g) return null
  const along = roundStep(dot(sub(e.plan, p.from), g.dir))
  if (along === 0) return null
  const offset = clampOffset(p.base, o.wallId, o.offset + along, o.width)
  return (d) => {
    d.openings[p.id]!.offset = Math.round(offset)
  }
}

/**
 * Where a dragged room label goes, as an offset from its automatic spot. With Snap on it snaps back to
 * the automatic spot or to the middle of the room, else to 10 mm steps. Never off the floor: there it
 * stays where it last was.
 */
function labelOffsetAt(p: Press & { kind: 'label' }, e: ToolPointer): Vec2 {
  const rd = planDrawing(p.base).rooms.find((r) => r.room.id === p.id)
  if (!rd) return p.last
  const auto = rd.shape.label
  let at = add(rd.label, sub(e.plan, p.from))
  if (snapOn()) {
    const xs = rd.shape.net.map((q) => q.x)
    const ys = rd.shape.net.map((q) => q.y)
    const middle = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }
    const target = [auto, middle].find((t) => dist(t, at) <= SNAP_PX / e.zoom && onFloor(t, rd.shape))
    at = target ?? { x: auto.x + roundStep(at.x - auto.x), y: auto.y + roundStep(at.y - auto.y) }
  }
  if (!onFloor(at, rd.shape)) return p.last
  p.last = { x: Math.round(at.x - auto.x), y: Math.round(at.y - auto.y) }
  return p.last
}

/** What a box selects: rightwards, things inside it; leftwards, things it touches. Not on hidden or locked layers. */
function inBox(p: Project, r: Rect, touching: boolean): Id[] {
  const seg = (a: Vec2, b: Vec2) => (touching ? segmentTouchesRect(a, b, r) : pointInRect(a, r) && pointInRect(b, r))
  const poly = (pts: Vec2[]) =>
    touching ? pts.some((q, i) => segmentTouchesRect(q, pts[(i + 1) % pts.length]!, r)) : pts.every((q) => pointInRect(q, r))
  const out: Id[] = []
  if (isEditable(p, 'walls')) {
    for (const g of wallGeometry(p).values()) if (seg(g.a, g.b)) out.push(g.id)
    for (const s of separatorLines(p)) if (seg(s.a, s.b)) out.push(s.id)
    for (const c of planDrawing(p).columns) if (poly(c.outline)) out.push(c.id)
  }
  if (isEditable(p, 'dimensions')) for (const d of Object.values(p.dimensions)) if (seg(d.a, d.b)) out.push(d.id)
  if (isEditable(p, 'notes')) for (const n of Object.values(p.notes)) if (n.points.length && poly(n.points)) out.push(n.id)
  return out
}

function selectRoomAt(e: ToolPointer, shift: boolean) {
  const s = useEditor.getState()
  const hit = itemAt(s.project, e.plan, e.zoom, { rooms: true })
  if (hit?.kind === 'room') s.select(shift ? [...new Set([...s.selection, hit.id])] : [hit.id])
  else if (!shift) s.select([])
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
    const hit = itemAt(s.project, e.plan, e.zoom, { rooms: false })
    if (hit?.kind === 'label') {
      s.select([hit.id])
      const offset = s.project.rooms[hit.id]?.labelOffset ?? { x: 0, y: 0 }
      press = { kind: 'label', from: e.plan, at: e.screen, moved: false, id: hit.id, base: s.project, last: offset }
      return true
    }
    if (hit?.kind === 'opening') {
      if (!e.shift) s.select([hit.id])
      press = { kind: 'opening', from: e.plan, at: e.screen, moved: false, id: hit.id, base: s.project }
      return true
    }
    if (hit) {
      const wasSelected = s.selection.includes(hit.id)
      let ids = s.selection.filter((id) => !s.project.rooms[id])
      if (e.shift) ids = wasSelected ? ids : [...ids, hit.id]
      else if (!wasSelected) ids = [hit.id]
      s.select(ids)
      press = { kind: 'items', from: e.plan, at: e.screen, moved: false, ids, base: s.project, wasSelected, hit: hit.id, shift: e.shift }
      return true
    }
    if (e.type === 'touch') return false // a finger on empty paper moves the view (a tap selects the room: see tap)
    press = { kind: 'box', from: e.plan, at: e.screen, moved: false, shift: e.shift, zoom: e.zoom }
    return true
  },

  move(e) {
    if (!press) return
    if (!press.moved && dist(e.screen, press.at) < DRAG_PX) return
    press.moved = true
    const s = useEditor.getState()
    if (press.kind === 'box') {
      s.setBox({ ...rectFromPoints(press.from, e.plan), touching: e.plan.x < press.from.x })
    } else if (press.kind === 'items') {
      const recipe = itemsMove(press, e)
      s.setPreview(recipe ? produce(press.base, recipe) : null)
    } else if (press.kind === 'opening') {
      const recipe = openingMove(press, e)
      s.setPreview(recipe ? produce(press.base, recipe) : null)
    } else if (press.kind === 'label') {
      const offset = labelOffsetAt(press, e)
      const id = press.id
      s.setPreview(produce(press.base, (d) => setLabelOffset(d, id, offset)))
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
      if (!p.moved) return selectRoomAt(e, p.shift)
      const found = inBox(s.project, rectFromPoints(p.from, e.plan), e.plan.x < p.from.x)
      s.select(p.shift ? [...new Set([...s.selection, ...found])] : found)
    } else if (p.kind === 'items') {
      if (!p.moved) {
        // A Shift-click on an already selected item takes it out of the selection.
        if (p.shift && p.wasSelected) s.select(s.selection.filter((id) => id !== p.hit))
        s.setPreview(null)
        return
      }
      const recipe = itemsMove(p, e)
      if (recipe) s.commit(p.ids.length === 1 ? 'Move' : `Move ${p.ids.length} items`, recipe)
      else s.setPreview(null)
    } else if (p.kind === 'opening') {
      const recipe = p.moved ? openingMove(p, e) : null
      if (recipe) s.commit('Move door or window', recipe)
      else s.setPreview(null)
    } else if (p.kind === 'label') {
      if (!p.moved) return s.setPreview(null)
      const offset = labelOffsetAt(p, e)
      s.commit('Move room label', (d) => setLabelOffset(d, p.id, offset))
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
    const hit = itemAt(s.project, e.plan, e.zoom, { rooms: false })
    s.setHover(hit ? { kind: hit.kind === 'wall' ? 'wall' : 'item', id: hit.id } : null)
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
    selectRoomAt(e, false)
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
      const walls = s.selection.filter((id) => s.project.walls[id])
      const others = s.selection.filter((id) => !s.project.walls[id])
      const nodes = nodesOfWalls(s.project, walls)
      s.commit('Nudge', (d) => {
        moveNodes(d, nodes, { x: dir.x * step, y: dir.y * step })
        moveItems(d, others, { x: dir.x * step, y: dir.y * step })
      })
      return true
    }
    return false
  },
}
