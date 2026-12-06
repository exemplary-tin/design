import { addWallPath } from '../commands/walls'
import { gridLevel } from '../geometry/grid'
import { parseLength, snapPoint } from '../geometry/snap'
import type { SnapResult } from '../geometry/snap'
import { add, dist, norm, scale, sub } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import { snapActive, useEditor } from '../store/editor'
import type { WallDraft } from '../store/editor'
import { drawSnapTargets, wallOfRef } from './common'
import type { Tool, ToolPointer } from './types'

/**
 * The wall tool (D-021). Every release places the next corner: a tap places it where you tapped; a
 * drag shows the wall following the pointer and places the corner where you lift. Tapping the first
 * corner closes the room; ending on an existing wall or corner joins it and ends the chain; Done,
 * Enter, Esc or a double-tap end it too. Typing digits sets the length of the wall being drawn.
 */

const SNAP_PX = 12
const DRAG_PX = 6
const DOUBLE_TAP_MS = 350

let press: { startedChain: boolean; at: Vec2; moved: boolean } | null = null
let lastUp: { time: number; at: Vec2 } | null = null
let lastPointer: ToolPointer | null = null

function snapAt(e: ToolPointer, draft: WallDraft | null): SnapResult {
  const s = useEditor.getState()
  const { nodes, walls } = drawSnapTargets(s.project, s.wall.separator ? 'centre' : s.wall.reference)
  // The chain's own middle corners can be joined too (its first corner closes it; its last is `from`).
  draft?.points.slice(1, -1).forEach((p, i) => nodes.push({ id: `chain:${i + 1}`, p }))
  return snapPoint({
    raw: e.plan,
    from: draft?.points.at(-1) ?? null,
    start: draft && draft.points.length >= 3 ? draft.points[0]! : null,
    nodes,
    walls,
    snapOn: snapActive(s),
    tol: SNAP_PX / e.zoom,
    gridStep: gridLevel(e.zoom).minor,
  })
}

/** Where the next corner goes: the snapped pointer, or the typed length along the pointer's direction. */
function nextCorner(e: ToolPointer | null, draft: WallDraft): SnapResult | null {
  const from = draft.points.at(-1)!
  const typed = parseLength(draft.typed)
  const snapped = e ? snapAt(e, draft) : null
  if (!typed) return snapped
  const dir = snapped?.dir ?? (e && dist(e.plan, from) > 1e-6 ? norm(sub(e.plan, from)) : (draft.next?.dir ?? { x: 1, y: 0 }))
  return { p: add(from, scale(dir, typed)), kind: 'length', dir }
}

function update(draft: WallDraft) {
  useEditor.getState().setDraft(draft)
}

function commitChain(points: Vec2[], closed: boolean, endRef?: string) {
  const s = useEditor.getState()
  const startRef = s.draft?.startRef
  s.commit(closed ? 'Draw room' : s.wall.separator ? 'Draw room divider' : 'Draw walls', (p) => {
    addWallPath(p, points, closed, {
      levelId: p.levels[0]!.id,
      ...s.wall,
      joinStart: closed ? null : wallOfRef(p, startRef),
      joinEnd: closed ? null : wallOfRef(p, endRef),
    })
  })
  s.setDraft(null)
}

function placeCorner(c: SnapResult | null) {
  const d = useEditor.getState().draft
  if (!d || !c) return
  const last = d.points.at(-1)!
  if (dist(c.p, last) < 1) {
    update({ ...d, next: null, typed: '' })
    return
  }
  if (c.kind === 'start') {
    commitChain(d.points, true)
    return
  }
  const points = [...d.points, c.p]
  // Ending on an existing wall or corner joins it, and the chain is done.
  if (c.kind === 'node' || c.kind === 'wall') {
    commitChain(points, false, c.ref)
    return
  }
  update({ ...d, points, next: null, typed: '' })
}

/** End the chain, keeping the walls drawn so far. */
export function finishWalls() {
  const d = useEditor.getState().draft
  if (!d) return
  if (d.points.length >= 2) commitChain(d.points, false)
  else useEditor.getState().setDraft(null)
}

/** Remove the last corner (or the whole chain if only its start is left). */
export function removeLastCorner() {
  const d = useEditor.getState().draft
  if (!d) return
  if (d.points.length <= 1) {
    useEditor.getState().setDraft(null)
    return
  }
  const draft = { ...d, points: d.points.slice(0, -1), typed: '' }
  update({ ...draft, next: nextCorner(lastPointer, draft) })
}

/** Set the typed length (from the keyboard or the length field). */
export function setTypedLength(text: string) {
  const d = useEditor.getState().draft
  if (!d) return
  const draft = { ...d, typed: text }
  update({ ...draft, next: nextCorner(lastPointer, draft) })
}

/** Place the corner at the typed length; with nothing typed, end the chain. */
export function confirmTyped() {
  const d = useEditor.getState().draft
  if (!d) return
  if (parseLength(d.typed)) placeCorner(nextCorner(lastPointer, d))
  else finishWalls()
}

function typedChar(e: KeyboardEvent): string | null {
  if (e.shiftKey) return null
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code)
  if (digit) return digit[1]!
  if (e.code === 'Period' || e.code === 'NumpadDecimal') return '.'
  if (e.code === 'KeyM') return 'm'
  return null
}

export const wallTool: Tool = {
  down(e) {
    const s = useEditor.getState()
    if (e.type === 'pen') s.notePen()
    lastPointer = e
    let startedChain = false
    if (!s.draft) {
      const first = snapAt(e, null)
      update({ points: [first.p], next: null, typed: '', startRef: first.kind === 'wall' || first.kind === 'node' ? first.ref : undefined })
      s.setCursorSnap(null)
      startedChain = true
    } else {
      update({ ...s.draft, next: nextCorner(e, s.draft) })
    }
    press = { startedChain, at: e.screen, moved: false }
    return true
  },

  move(e) {
    lastPointer = e
    if (!press) return
    if (dist(e.screen, press.at) > DRAG_PX) press.moved = true
    const d = useEditor.getState().draft
    if (d && (press.moved || !press.startedChain)) update({ ...d, next: nextCorner(e, d) })
  },

  up(e) {
    lastPointer = e
    const p = press
    press = null
    const d = useEditor.getState().draft
    if (!p || !d) return
    const doubleTap = lastUp !== null && e.time - lastUp.time < DOUBLE_TAP_MS && dist(e.screen, lastUp.at) < DRAG_PX * 2
    lastUp = { time: e.time, at: e.screen }
    if (p.startedChain && !p.moved) {
      update({ ...d, next: null }) // a tap that placed the first corner: wait for the next one
      return
    }
    placeCorner(nextCorner(e, d))
    if (doubleTap) finishWalls()
  },

  hover(e) {
    lastPointer = e
    const s = useEditor.getState()
    if (s.draft) update({ ...s.draft, next: nextCorner(e, s.draft) })
    else s.setCursorSnap(snapAt(e, null))
  },

  cancel() {
    if (press?.startedChain) useEditor.getState().setDraft(null)
    else {
      const d = useEditor.getState().draft
      if (d) update({ ...d, next: null })
    }
    press = null
  },

  leave() {
    const s = useEditor.getState()
    s.setCursorSnap(null)
    if (s.draft && !press) update({ ...s.draft, next: null })
  },

  key(e) {
    const d = useEditor.getState().draft
    if (!d) return false
    const ch = typedChar(e)
    if (ch) {
      setTypedLength(d.typed + ch)
      return true
    }
    switch (e.key) {
      case 'Backspace':
        if (d.typed) setTypedLength(d.typed.slice(0, -1))
        else removeLastCorner()
        return true
      case 'Enter':
        confirmTyped()
        return true
      case 'Escape':
        finishWalls()
        return true
      default:
        return false
    }
  },
}
