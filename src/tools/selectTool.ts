import { produce } from 'immer'
import { resizeSide, setPose, turnItems } from '../commands/furniture'
import type { Side } from '../commands/furniture'
import { deleteItems, moveItems } from '../commands/items'
import { isEditable } from '../commands/layers'
import { moveNode, moveNodes, moveWallParallel, nodesOfWalls } from '../commands/move'
import { clampOffset } from '../commands/openings'
import { setLabelOffset } from '../commands/rooms'
import { planDrawing } from '../derive/drawing'
import { wallFaces, wallReach, wallSnap } from '../furniture/place'
import { footprint, pieceOutline } from '../furniture/symbol'
import { separatorLines, wallGeometry } from '../derive/plan'
import { onFloor } from '../geometry/rooms'
import { pointInPolygon, pointInRect, rectFromPoints, segmentTouchesRect } from '../geometry/segment'
import type { Rect } from '../geometry/segment'
import { snapPoint } from '../geometry/snap'
import type { SnapResult } from '../geometry/snap'
import { add, dist, dot, norm, perpLeft, rotate, scale, sub } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import type { Furniture, Id, Project } from '../model/types'
import { snapActive, useEditor } from '../store/editor'
import { furnitureStackAt, gridStepFor, itemAt } from './common'
import type { Tool, ToolPointer } from './types'
import { CUSTOM } from '../furniture/custom'

/**
 * The Select tool (M1a step 5, D-025; extended in M1b). A press, in order of priority:
 *  - on a corner handle of a selected wall: drag that corner (it snaps and joins like drawing);
 *  - on a side handle of a selected piece of furniture: drag that side (width or depth; the opposite
 *    side stays put);
 *  - on a door or window: select it and slide it along its wall;
 *  - on a room label: select the room and drag the label (D-037; a finger drags it too);
 *  - on a column, piece of furniture, dimension, note or wall: select it (Shift: add or remove) and drag
 *    — one wall slides sideways keeping its angles (D-023), one piece of furniture snaps flush against
 *    walls (D-040), anything else moves; a selection of several moves together. Tapping the one selected
 *    piece again picks the next piece under that spot, and a selected piece hidden under another is
 *    the one a press there grabs (D-052);
 *  - on empty paper (or inside a room) with a mouse or Pencil: a selection box — rightwards it selects
 *    what lies inside, leftwards what it touches. A tap there selects the room under it.
 *    A finger on empty paper moves the view; a finger tap selects the room or clears the selection.
 * Delete removes the selection, arrow keys nudge it (10 mm, Shift 100 mm), Q and E turn furniture and
 * columns 15° (Shift 90°, D-046), Esc clears it. In the Furniture tool (D-043) only furniture is picked.
 */

const HANDLE_PX = { mouse: 10, pen: 12, touch: 22 }
const DRAG_PX = 4
const SNAP_PX = 12
const STEP = 10

type Press =
  | { kind: 'box'; from: Vec2; at: Vec2; moved: boolean; shift: boolean; zoom: number }
  | { kind: 'items'; from: Vec2; at: Vec2; moved: boolean; ids: Id[]; base: Project; wasSelected: boolean; hit: Id; shift: boolean; stack: Id[] }
  | { kind: 'opening'; from: Vec2; at: Vec2; moved: boolean; id: Id; base: Project }
  | { kind: 'label'; from: Vec2; at: Vec2; moved: boolean; id: Id; base: Project; last: Vec2 }
  | { kind: 'node'; from: Vec2; at: Vec2; moved: boolean; node: Id; anchor: Vec2 | null; base: Project }
  | { kind: 'side'; from: Vec2; at: Vec2; moved: boolean; id: Id; side: Side; base: Project }

let press: Press | null = null

/** The wall under a point (kept for callers that only care about walls). */
export function wallAt(e: Pick<ToolPointer, 'plan' | 'zoom'>, project = useEditor.getState().project): Id | null {
  const hit = itemAt(project, e.plan, e.zoom, { rooms: false })
  return hit?.kind === 'wall' ? hit.id : null
}

/** In the Furniture tool only furniture is picked (D-043). */
const only = () => (useEditor.getState().tool === 'furniture' ? ('furniture' as const) : undefined)

/** Furniture side handles sit this far (screen px) outside the middle of each side. */
export const SIDE_HANDLE_PX = 12

/** Where the side handles of a piece are, in plan mm at this zoom: left, right, front, back. */
export function sideHandles(f: Furniture, zoom: number): { side: Side; at: Vec2 }[] {
  const [fl, fr, br, bl] = footprint(f) as [Vec2, Vec2, Vec2, Vec2]
  const c = { x: f.x, y: f.y }
  const out = (q: Vec2) => add(q, scale(norm(sub(q, c)), SIDE_HANDLE_PX / zoom))
  const mid = (a: Vec2, b: Vec2) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
  return [
    { side: 'left', at: out(mid(fl, bl)) },
    { side: 'right', at: out(mid(fr, br)) },
    { side: 'front', at: out(mid(fl, fr)) },
    { side: 'back', at: out(mid(bl, br)) },
  ]
}

/** The one selected piece of furniture whose sides can be dragged, if exactly one is selected. */
export function resizable(p: Project, selection: readonly Id[]): Furniture | null {
  if (selection.length !== 1 || !isEditable(p, 'furniture')) return null
  const f = p.furniture[selection[0]!]
  // A custom piece's size comes from its outline (edited in M2 round 2b, D-058).
  return f && f.type !== CUSTOM ? f : null
}

/**
 * A side handle of the selected piece under the pointer. Never on the piece itself: there a press
 * moves it (a finger's reach would otherwise cover all of a small piece, like a computer tower).
 */
function sideAt(e: ToolPointer): { id: Id; side: Side } | null {
  const { project, selection } = useEditor.getState()
  const f = resizable(project, selection)
  if (!f || pointInPolygon(e.plan, footprint(f))) return null
  const reach = HANDLE_PX[e.type] / e.zoom
  let best: { side: Side; d: number } | null = null
  for (const h of sideHandles(f, e.zoom)) {
    const d = dist(e.plan, h.at)
    if (d <= reach && (!best || d < best.d)) best = { side: h.side, d }
  }
  return best ? { id: f.id, side: best.side } : null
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

/** Selects everything on the layers that can be changed (shown and unlocked, D-032); in the Furniture tool, all the furniture. */
export function selectAll() {
  const s = useEditor.getState()
  const p = s.project
  if (s.tool === 'furniture') return s.select(isEditable(p, 'furniture') ? Object.keys(p.furniture) : [])
  s.select([
    ...(isEditable(p, 'walls') ? [...Object.keys(p.walls), ...Object.keys(p.columns)] : []),
    ...(isEditable(p, 'furniture') ? Object.keys(p.furniture) : []),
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
  // One piece of furniture: flush against a wall it comes near and is square to; it keeps its angle (D-050).
  const piece = p.ids.length === 1 ? p.base.furniture[p.ids[0]!] : undefined
  if (piece) {
    const step = { x: roundStep(delta.x), y: roundStep(delta.y) }
    let pose = { x: piece.x + step.x, y: piece.y + step.y, rotation: piece.rotation }
    const snapped = snapOn() ? wallSnap(wallFaces(p.base), piece, add(piece, delta), wallReach(e.zoom), piece.rotation) : null
    if (snapped) pose = snapped
    if (pose.x === piece.x && pose.y === piece.y && pose.rotation === piece.rotation) return null
    return (d) => setPose(d, piece.id, pose)
  }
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

/**
 * What a box selects: rightwards, things inside it; leftwards, things it touches. Not on hidden or
 * locked layers; in the Furniture tool, only furniture.
 */
function inBox(p: Project, r: Rect, touching: boolean, furnitureOnly = false): Id[] {
  const seg = (a: Vec2, b: Vec2) => (touching ? segmentTouchesRect(a, b, r) : pointInRect(a, r) && pointInRect(b, r))
  const poly = (pts: Vec2[]) =>
    touching ? pts.some((q, i) => segmentTouchesRect(q, pts[(i + 1) % pts.length]!, r)) : pts.every((q) => pointInRect(q, r))
  const out: Id[] = []
  if (isEditable(p, 'furniture')) for (const f of Object.values(p.furniture)) if (poly(pieceOutline(f))) out.push(f.id)
  if (furnitureOnly) return out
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
  if (s.tool === 'furniture') {
    if (!shift) s.select([])
    return
  }
  const hit = itemAt(s.project, e.plan, e.zoom, { rooms: true })
  if (hit?.kind === 'room') s.select(shift ? [...new Set([...s.selection, hit.id])] : [hit.id])
  else if (!shift) s.select([])
}

/** Drag one side of a piece: its width or depth, the opposite side staying put. */
function sideMove(p: Press & { kind: 'side' }, e: ToolPointer): ((d: Project) => void) | null {
  const f = p.base.furniture[p.id]
  if (!f) return null
  const across = p.side === 'left' || p.side === 'right'
  const local = { left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, front: { x: 0, y: -1 }, back: { x: 0, y: 1 } }[p.side]
  const dir = rotate(local, f.rotation)
  const grow = dot(sub(e.plan, p.from), dir)
  const size = roundStep((across ? f.width : f.depth) + grow)
  if (size === (across ? f.width : f.depth)) return null
  const { id, side } = p
  return (d) => resizeSide(d, id, side, size)
}

/** Is there furniture or a column in the selection to turn? */
export function turnable(p: Project, ids: readonly Id[]): boolean {
  return ids.some((id) => p.furniture[id] || p.columns[id])
}

/** Turn the selected furniture and columns (D-046): counter-clockwise for positive degrees. */
export function turnSelection(deg: number) {
  const s = useEditor.getState()
  const ids = s.selection.filter((id) => s.project.furniture[id] || s.project.columns[id])
  if (ids.length === 0) return
  s.commit('Turn', (d) => turnItems(d, ids, deg))
}

export const selectTool: Tool = {
  down(e) {
    const s = useEditor.getState()
    if (e.type === 'pen') s.notePen()
    const side = sideAt(e)
    if (side) {
      press = { kind: 'side', from: e.plan, at: e.screen, moved: false, id: side.id, side: side.side, base: s.project }
      return true
    }
    const handle = only() ? null : handleAt(e)
    if (handle) {
      press = { kind: 'node', from: e.plan, at: e.screen, moved: false, node: handle.node, anchor: handle.anchor, base: s.project }
      return true
    }
    let hit = itemAt(s.project, e.plan, e.zoom, { rooms: false, only: only() })
    // A selected piece hidden under another (a tower under a desk) is the one a press there grabs (D-052).
    let stack: Id[] = []
    if (hit?.kind === 'furniture') {
      stack = furnitureStackAt(s.project, e.plan, e.zoom)
      const chosen = stack.find((id) => s.selection.includes(id))
      if (chosen) hit = { kind: 'furniture', id: chosen }
    }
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
      press = { kind: 'items', from: e.plan, at: e.screen, moved: false, ids, base: s.project, wasSelected, hit: hit.id, shift: e.shift, stack }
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
    } else if (press.kind === 'side') {
      const recipe = sideMove(press, e)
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
      if (!p.moved) return selectRoomAt(e, p.shift)
      const found = inBox(s.project, rectFromPoints(p.from, e.plan), e.plan.x < p.from.x, only() === 'furniture')
      s.select(p.shift ? [...new Set([...s.selection, ...found])] : found)
    } else if (p.kind === 'items') {
      if (!p.moved) {
        // A Shift-click on an already selected item takes it out of the selection.
        if (p.shift && p.wasSelected) s.select(s.selection.filter((id) => id !== p.hit))
        // Tapping the one selected piece again picks the next piece under that spot (D-052).
        else if (!p.shift && p.wasSelected && p.ids.length === 1 && p.stack.length > 1) {
          const k = p.stack.indexOf(p.hit)
          s.select([p.stack[(k + 1) % p.stack.length]!])
        }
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
    } else if (p.kind === 'side') {
      const recipe = p.moved ? sideMove(p, e) : null
      if (recipe) s.commit(p.side === 'left' || p.side === 'right' ? 'Change width' : 'Change depth', recipe)
      else s.setPreview(null)
    } else {
      if (!p.moved) return
      const target = cornerTarget(e, p.base, p.node, p.anchor)
      s.commit('Move corner', (d) => moveNode(d, p.node, target.p))
    }
  },

  hover(e) {
    const s = useEditor.getState()
    const side = sideAt(e)
    if (side) return s.setHover({ kind: 'handle', id: `${side.id}:${side.side}` })
    const handle = only() ? null : handleAt(e)
    if (handle) return s.setHover({ kind: 'handle', id: handle.node })
    const hit = itemAt(s.project, e.plan, e.zoom, { rooms: false, only: only() })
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
    if ((e.code === 'KeyQ' || e.code === 'KeyE') && turnable(s.project, s.selection)) {
      turnSelection((e.code === 'KeyQ' ? 1 : -1) * (e.shiftKey ? 90 : 15))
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
