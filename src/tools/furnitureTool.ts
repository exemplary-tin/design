import { addFurniture, duplicateFurniture, newPiece } from '../commands/furniture'
import { entryOf } from '../furniture/catalogue'
import { normalizeAngle, supportAt, wallFaces, wallReach, wallSnap } from '../furniture/place'
import type { Vec2 } from '../geometry/vec'
import type { Furniture } from '../model/types'
import { snapActive, useEditor } from '../store/editor'
import { selectTool } from './selectTool'
import type { Tool, ToolPointer } from './types'

/**
 * The Furniture tool (D-043). Pick a piece in the catalogue, then tap the plan: it is placed there
 * (flush against a wall it comes near, D-040; on a desk if it is small) and selected; one piece per
 * pick. Q and E turn it before it goes down. With nothing picked, the tool works like Select but picks
 * only furniture, so walls can't be moved by accident.
 */

const snapOn = () => snapActive(useEditor.getState())
const step = (v: number) => (snapOn() ? Math.round(v / 10) * 10 : Math.round(v))

/** Where the plan was last pointed at (and the zoom then), to redraw the piece after Q or E. */
let lastAt: Vec2 | null = null
let lastZoom = 1
let placing = false

/** The picked piece as it would be placed with its centre near `at`, seen at `zoom`. */
export function pieceAt(at: Vec2, zoom: number): Furniture | null {
  const s = useEditor.getState()
  const hand = s.hand
  if (!hand) return null
  const piece: Furniture = { ...newPiece(hand.type, { x: step(at.x), y: step(at.y), rotation: hand.rotation }), id: 'ghost', levelId: s.project.levels[0]!.id }
  const snapped = snapOn() ? wallSnap(wallFaces(s.project), piece, at, wallReach(zoom)) : null
  if (snapped) Object.assign(piece, { x: Math.round(snapped.x), y: Math.round(snapped.y), rotation: snapped.rotation })
  if (entryOf(hand.type).small) {
    const under = supportAt(s.project, piece, new Set())
    if (under) Object.assign(piece, { on: under.id, elevation: under.elevation + under.height })
  }
  return piece
}

function show(at: Vec2, zoom: number) {
  lastAt = at
  lastZoom = zoom
  const piece = pieceAt(at, zoom)
  useEditor.getState().setGhost(piece ? { kind: 'furniture', piece } : null)
}

/** Turn the picked piece (D-046); counter-clockwise for positive degrees. */
export function turnHand(deg: number) {
  const s = useEditor.getState()
  if (!s.hand) return
  s.setHand({ ...s.hand, rotation: normalizeAngle(s.hand.rotation + deg) })
  if (lastAt) show(lastAt, lastZoom)
}

/** Put the picked piece down at `at`: one undo step; the new piece is selected and the hand is empty. */
function place(at: Vec2, zoom: number) {
  const s = useEditor.getState()
  const piece = pieceAt(at, zoom)
  if (!piece) return
  const { id: _ghost, levelId: _level, ...props } = piece
  let id = ''
  s.commit(`Add ${entryOf(piece.type).label.toLowerCase()}`, (p) => {
    id = addFurniture(p, props)
  })
  s.setHand(null)
  if (id) s.select([id])
}

export const furnitureTool: Tool = {
  down(e: ToolPointer) {
    const s = useEditor.getState()
    if (!s.hand) return selectTool.down(e)
    if (e.type === 'pen') s.notePen()
    placing = true
    show(e.plan, e.zoom)
    return true
  },
  move(e) {
    if (placing) show(e.plan, e.zoom)
    else selectTool.move(e)
  },
  up(e) {
    if (!placing) return selectTool.up(e)
    placing = false
    place(e.plan, e.zoom)
  },
  hover(e) {
    if (useEditor.getState().hand) show(e.plan, e.zoom)
    else selectTool.hover(e)
  },
  cancel() {
    placing = false
    useEditor.getState().setGhost(null)
    selectTool.cancel()
  },
  leave() {
    lastAt = null
    useEditor.getState().setGhost(null)
    selectTool.leave()
  },
  tap(e) {
    selectTool.tap?.(e)
  },
  key(e) {
    const s = useEditor.getState()
    if (!s.hand) return selectTool.key(e)
    if (e.code === 'KeyQ' || e.code === 'KeyE') {
      turnHand((e.code === 'KeyQ' ? 1 : -1) * (e.shiftKey ? 90 : 15))
      return true
    }
    if (e.key === 'Escape') {
      s.setHand(null)
      return true
    }
    return false
  },
}

/** Copy the selected furniture beside itself (D-046); the copies are selected. */
export function duplicateSelection() {
  const s = useEditor.getState()
  const ids = s.selection.filter((id) => s.project.furniture[id])
  if (ids.length === 0) return
  let copies: string[] = []
  s.commit(ids.length === 1 ? 'Duplicate' : `Duplicate ${ids.length} pieces`, (p) => {
    copies = duplicateFurniture(p, ids)
  })
  s.select(copies)
}
