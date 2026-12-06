import { addColumn, addDimension, addNote, moveItems, updateUnderlay } from '../commands/items'
import { addOpening, clampOffset } from '../commands/openings'
import { wallGeometry } from '../derive/plan'
import { gridLevel } from '../geometry/grid'
import { lockedDirection, snapPoint } from '../geometry/snap'
import { recognize, smooth } from '../geometry/shapes'
import { dist, dot, norm, perpLeft, sub } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import { produce } from 'immer'
import { snapActive, useEditor } from '../store/editor'
import { drawSnapTargets, wallNear } from './common'
import type { Tool, ToolPointer } from './types'

/** Tools that place one thing at a time: doors and windows, columns, dimensions, notes, and the plan image tools. */

const noop = () => {}
const snapOn = () => snapActive(useEditor.getState())

function pointSnap(e: ToolPointer, from: Vec2 | null = null) {
  const s = useEditor.getState()
  const centre = drawSnapTargets(s.project, 'centre')
  const faces = drawSnapTargets(s.project, 'inside')
  return snapPoint({
    raw: e.plan,
    from,
    start: null,
    nodes: [...centre.nodes, ...faces.nodes],
    walls: faces.walls,
    snapOn: snapOn(),
    tol: 12 / e.zoom,
    gridStep: gridLevel(e.zoom).minor,
  })
}

// ── Doors and windows ────────────────────────────────────────────────────────────────────────

/** Where the opening would go: on the nearest wall, centred on the pointer, opening towards it. */
function openingAt(e: ToolPointer) {
  const s = useEditor.getState()
  const near = wallNear(s.project, e.plan, 30 / e.zoom)
  if (!near) return null
  const g = wallGeometry(s.project).get(near.id)!
  let along = near.along
  if (snapOn()) {
    along = Math.round(along / 10) * 10
    if (Math.abs(along - g.length / 2) <= 12 / e.zoom) along = g.length / 2 // the middle of the wall
  }
  const offset = clampOffset(s.project, near.id, along, s.opening.width)
  return { kind: 'opening' as const, wallId: near.id, offset, side: (near.across >= 0 ? 1 : -1) as 1 | -1, hinge: 'a' as const }
}

export const openingTool: Tool = {
  down(e) {
    if (e.type === 'pen') useEditor.getState().notePen()
    useEditor.getState().setGhost(openingAt(e))
    return true
  },
  move(e) {
    useEditor.getState().setGhost(openingAt(e))
  },
  up(e) {
    const s = useEditor.getState()
    const g = openingAt(e)
    if (!g) return
    const o = s.opening
    s.commit(`Add ${o.kind === 'window' ? 'window' : o.kind === 'opening' ? 'opening' : 'door'}`, (p) =>
      void addOpening(p, { wallId: g.wallId, kind: o.kind, offset: g.offset, width: o.width, height: o.height, sill: o.sill, side: g.side, hinge: g.hinge }),
    )
    s.setGhost(e.type === 'touch' ? null : g)
  },
  hover(e) {
    useEditor.getState().setGhost(openingAt(e))
  },
  cancel() {
    useEditor.getState().setGhost(null)
  },
  leave() {
    useEditor.getState().setGhost(null)
  },
  key() {
    return false
  },
}

// ── Columns ──────────────────────────────────────────────────────────────────────────────────

export const columnTool: Tool = {
  down(e) {
    if (e.type === 'pen') useEditor.getState().notePen()
    useEditor.getState().setGhost({ kind: 'column', at: pointSnap(e).p })
    return true
  },
  move(e) {
    useEditor.getState().setGhost({ kind: 'column', at: pointSnap(e).p })
  },
  up(e) {
    const s = useEditor.getState()
    const at = pointSnap(e).p
    s.commit('Add column', (p) => void addColumn(p, { x: at.x, y: at.y, width: s.column.width, depth: s.column.round ? s.column.width : s.column.depth, round: s.column.round, rotation: 0 }))
    s.setGhost(e.type === 'touch' ? null : { kind: 'column', at })
  },
  hover(e) {
    useEditor.getState().setGhost({ kind: 'column', at: pointSnap(e).p })
  },
  cancel: () => useEditor.getState().setGhost(null),
  leave: () => useEditor.getState().setGhost(null),
  key: () => false,
}

// ── Dimensions: tap the start, tap the end, then tap where the line goes ─────────────────────

function dimensionUpdate(e: ToolPointer) {
  const g = useEditor.getState().ghost
  if (g?.kind !== 'dimension') return null
  if (!g.b) {
    const b = pointSnap(e, g.a).p
    return { ...g, cursor: b }
  }
  const n = perpLeft(norm(sub(g.b, g.a)))
  const raw = dot(sub(e.plan, g.a), n)
  return { ...g, offset: snapOn() ? Math.round(raw / 10) * 10 : Math.round(raw), cursor: e.plan }
}

export const dimensionTool: Tool = {
  down(e) {
    if (e.type === 'pen') useEditor.getState().notePen()
    return true
  },
  move(e) {
    const g = dimensionUpdate(e)
    if (g) useEditor.getState().setGhost(g)
  },
  up(e) {
    const s = useEditor.getState()
    const g = s.ghost
    if (g?.kind !== 'dimension') {
      const a = pointSnap(e).p
      s.setGhost({ kind: 'dimension', a, b: null, offset: 0, cursor: a })
      return
    }
    if (!g.b) {
      const b = pointSnap(e, g.a).p
      if (dist(b, g.a) < 1) return
      s.setGhost({ ...g, b, offset: Math.round(400), cursor: e.plan })
      return
    }
    const done = dimensionUpdate(e)!
    s.commit('Add dimension', (p) => void addDimension(p, { a: g.a, b: g.b!, offset: done.offset }))
    s.setGhost(null)
  },
  hover(e) {
    const g = dimensionUpdate(e)
    if (g) useEditor.getState().setGhost(g)
  },
  cancel: noop,
  leave: noop,
  key(e) {
    if (e.key === 'Escape' && useEditor.getState().ghost) {
      useEditor.getState().setGhost(null)
      return true
    }
    return false
  },
}

// ── Notes (D-018): pen strokes (cleaned into shapes with Snap on, D-020), arrows, text ───────

let stroke: Vec2[] | null = null

export const noteTool: Tool = {
  down(e) {
    const s = useEditor.getState()
    if (e.type === 'pen') s.notePen()
    if (s.note.mode === 'text') {
      s.setGhost({ kind: 'text', at: e.plan })
      return true
    }
    stroke = [e.plan]
    s.setGhost({ kind: 'stroke', points: stroke })
    return true
  },
  move(e) {
    if (!stroke) return
    const s = useEditor.getState()
    if (s.note.mode === 'arrow') stroke = [stroke[0]!, e.plan]
    else if (dist(e.plan, stroke[stroke.length - 1]!) >= 2 / e.zoom) stroke = [...stroke, e.plan]
    s.setGhost({ kind: 'stroke', points: stroke })
  },
  up(e) {
    const s = useEditor.getState()
    if (s.note.mode === 'text') return // the text box is open now
    const pts = stroke
    stroke = null
    s.setGhost(null)
    if (!pts || pts.length < 2 || dist(pts[0]!, pts[pts.length - 1]!) * e.zoom < 4 && pts.length < 4) return
    const color = s.note.color
    if (s.note.mode === 'arrow') {
      let end = pts[pts.length - 1]!
      if (snapOn()) {
        const d = lockedDirection(pts[0]!, end)
        if (d) end = { x: pts[0]!.x + d.x * dist(pts[0]!, end), y: pts[0]!.y + d.y * dist(pts[0]!, end) }
      }
      s.commit('Add arrow', (p) => void addNote(p, { kind: 'arrow', points: [pts[0]!, end], color }))
      return
    }
    const shape = snapOn() ? recognize(pts) : { points: smooth(pts), closed: false }
    s.commit('Add note', (p) => void addNote(p, { kind: 'stroke', points: shape.points, closed: shape.closed, color }))
  },
  hover: noop,
  cancel() {
    stroke = null
    useEditor.getState().setGhost(null)
  },
  leave: noop,
  key(e) {
    if (e.key === 'Escape' && useEditor.getState().ghost) {
      useEditor.getState().setGhost(null)
      return true
    }
    return false
  },
}

/** Finish a text note typed into the box on the plan. */
export function placeTextNote(text: string) {
  const s = useEditor.getState()
  const g = s.ghost
  if (g?.kind !== 'text') return
  s.setGhost(null)
  const t = text.trim()
  if (t) s.commit('Add note', (p) => void addNote(p, { kind: 'text', points: [g.at], text: t, color: s.note.color }))
}

// ── Plan image: set scale (two points, then the real length) and move ────────────────────────

export const calibrateTool: Tool = {
  down: () => true,
  move(e) {
    const g = useEditor.getState().ghost
    if (g?.kind === 'calibrate') useEditor.getState().setGhost({ ...g, cursor: e.plan })
  },
  up(e) {
    const s = useEditor.getState()
    const g = s.ghost
    if (g?.kind !== 'calibrate' || !g.a) {
      s.setGhost({ kind: 'calibrate', a: e.plan, cursor: e.plan })
      return
    }
    if (dist(g.a, e.plan) * e.zoom < 10) return
    s.setCalibration({ a: g.a, b: e.plan })
    s.setGhost({ ...g, cursor: e.plan })
  },
  hover(e) {
    const g = useEditor.getState().ghost
    useEditor.getState().setGhost(g?.kind === 'calibrate' ? { ...g, cursor: e.plan } : { kind: 'calibrate', a: null, cursor: e.plan })
  },
  cancel: noop,
  leave: noop,
  key(e) {
    if (e.key === 'Escape') {
      useEditor.getState().setTool('select')
      return true
    }
    return false
  },
}

let drag: { from: Vec2 } | null = null

export const moveImageTool: Tool = {
  down(e) {
    if (!useEditor.getState().project.underlay) return false
    drag = { from: e.plan }
    return true
  },
  move(e) {
    const s = useEditor.getState()
    if (!drag || !s.project.underlay) return
    const u = s.project.underlay
    const d = sub(e.plan, drag.from)
    s.setPreview(produce(s.project, (p) => updateUnderlay(p, { x: u.x + d.x, y: u.y + d.y })))
  },
  up(e) {
    const s = useEditor.getState()
    if (!drag || !s.project.underlay) return
    const d = sub(e.plan, drag.from)
    drag = null
    const u = s.project.underlay
    if (Math.hypot(d.x, d.y) * e.zoom < 1) return s.setPreview(null)
    s.commit('Move plan image', (p) => updateUnderlay(p, { x: Math.round(u.x + d.x), y: Math.round(u.y + d.y) }))
  },
  hover: noop,
  cancel() {
    drag = null
    useEditor.getState().setPreview(null)
  },
  leave: noop,
  key(e) {
    if (e.key === 'Escape') {
      useEditor.getState().setTool('select')
      return true
    }
    return false
  },
}

export { moveItems }
