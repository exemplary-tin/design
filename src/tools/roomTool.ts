import { addWallPath } from '../commands/walls'
import { gridLevel } from '../geometry/grid'
import { snapPoint } from '../geometry/snap'
import { dist } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import { snapActive, useEditor } from '../store/editor'
import { drawSnapTargets } from './common'
import type { Tool, ToolPointer } from './types'

/**
 * Room rectangle (M1b): tap two opposite corners, or drag from one to the other. Type the size
 * ("3400 x 2800", or "3.4 x 2.8m") and Enter to make it exactly that size, towards the pointer. Drawn
 * along the inside faces or centre lines like walls (D-016); a closed rectangle's walls go outside.
 */

const DRAG_PX = 6
let press: { at: Vec2; startedHere: boolean } | null = null
let last: ToolPointer | null = null

function snap(e: ToolPointer) {
  const s = useEditor.getState()
  const { nodes, walls } = drawSnapTargets(s.project, s.wall.reference)
  return snapPoint({ raw: e.plan, from: null, start: null, nodes, walls, snapOn: snapActive(s), tol: 12 / e.zoom, gridStep: gridLevel(e.zoom).minor })
}

/** "3400x2800", "3400 × 2800", "3.4*2.8m" → [3400, 2800] mm. */
export function parseSize(text: string): [number, number] | null {
  const m = /^\s*(\d+(?:\.\d*)?)\s*(m|mm)?\s*[x×*,\s]\s*(\d+(?:\.\d*)?)\s*(m|mm)?\s*$/i.exec(text.replace(/,(?=\d{3})/g, ''))
  if (!m) return null
  const unit = (m[2] ?? m[4] ?? '').toLowerCase()
  const k = unit === 'm' ? 1000 : 1
  const w = Math.round(Number(m[1]) * k)
  const d = Math.round(Number(m[3]) * k)
  return w > 0 && d > 0 ? [w, d] : null
}

function corner(a: Vec2, e: ToolPointer | null, typed: string): Vec2 {
  const size = parseSize(typed)
  const toward = e ? e.plan : { x: a.x + 1, y: a.y + 1 }
  if (size) {
    // Towards the pointer; if it hasn't clearly left the corner (a tap on the iPad), right and up.
    const near = e ? 20 / e.zoom : Infinity
    const sx = toward.x - a.x < -near ? -1 : 1
    const sy = toward.y - a.y < -near ? -1 : 1
    return { x: a.x + sx * size[0], y: a.y + sy * size[1] }
  }
  return e ? snap(e).p : a
}

function commit(a: Vec2, b: Vec2) {
  if (Math.abs(a.x - b.x) < 100 || Math.abs(a.y - b.y) < 100) return
  const s = useEditor.getState()
  const pts = [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }]
  s.commit('Draw room', (p) => void addWallPath(p, pts, true, { levelId: p.levels[0]!.id, ...s.wall, separator: false }))
  s.setGhost(null)
}

export function setRoomSize(text: string) {
  const g = useEditor.getState().ghost
  if (g?.kind !== 'rect') return
  useEditor.getState().setGhost({ ...g, typed: text, b: corner(g.a, last, text) })
}

export function confirmRoomSize() {
  const g = useEditor.getState().ghost
  if (g?.kind === 'rect' && parseSize(g.typed)) commit(g.a, corner(g.a, last, g.typed))
}

export const roomTool: Tool = {
  down(e) {
    const s = useEditor.getState()
    if (e.type === 'pen') s.notePen()
    last = e
    const g = s.ghost
    if (g?.kind === 'rect') {
      press = { at: e.screen, startedHere: false }
      return true
    }
    const a = snap(e).p
    s.setGhost({ kind: 'rect', a, b: a, typed: '' })
    press = { at: e.screen, startedHere: true }
    return true
  },
  move(e) {
    last = e
    const g = useEditor.getState().ghost
    if (g?.kind === 'rect' && press && dist(e.screen, press.at) > DRAG_PX) useEditor.getState().setGhost({ ...g, b: corner(g.a, e, g.typed) })
  },
  up(e) {
    last = e
    const p = press
    press = null
    const g = useEditor.getState().ghost
    if (!p || g?.kind !== 'rect') return
    const moved = dist(e.screen, p.at) > DRAG_PX
    if (p.startedHere && !moved) return // first corner placed: wait for the second
    commit(g.a, corner(g.a, e, g.typed))
  },
  hover(e) {
    last = e
    const g = useEditor.getState().ghost
    if (g?.kind === 'rect') useEditor.getState().setGhost({ ...g, b: corner(g.a, e, g.typed) })
  },
  cancel() {
    press = null
    useEditor.getState().setGhost(null)
  },
  leave() {},
  key(e) {
    const g = useEditor.getState().ghost
    if (g?.kind !== 'rect') return false
    if (e.key === 'Escape') {
      useEditor.getState().setGhost(null)
      return true
    }
    if (e.key === 'Enter') {
      confirmRoomSize()
      return true
    }
    if (e.key === 'Backspace') {
      setRoomSize(g.typed.slice(0, -1))
      return true
    }
    const ch = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1] ?? (e.code === 'Period' || e.code === 'NumpadDecimal' ? '.' : e.code === 'KeyX' || e.code === 'NumpadMultiply' || e.code === 'Space' ? 'x' : e.code === 'KeyM' ? 'm' : null)
    if (ch && !e.shiftKey) {
      setRoomSize(g.typed + ch)
      return true
    }
    return false
  },
}
