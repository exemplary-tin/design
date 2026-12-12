import { addFurniture, duplicateFurniture, newPiece } from '../commands/furniture'
import { entryOf } from '../furniture/catalogue'
import { CUSTOM_KINDS } from '../furniture/custom'
import type { CustomKind } from '../furniture/custom'
import { customPiece, matchCatalogue, matchedPiece } from '../furniture/match'
import type { SketchMatch } from '../furniture/match'
import { normalizeAngle, supportAt, wallFaces, wallReach, wallSnap } from '../furniture/place'
import { MIN_STROKE_PX, cleanSketch } from '../furniture/sketch'
import { pathLength } from '../geometry/shapes'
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
 *
 * With the Sketch tile picked (D-054), the Pencil or the mouse draws a piece's outline instead and a
 * finger moves the view; when the stroke ends, a card offers what to make of it (D-057).
 */

const snapOn = () => snapActive(useEditor.getState())
const step = (v: number) => (snapOn() ? Math.round(v / 10) * 10 : Math.round(v))

/** Where the plan was last pointed at (and the zoom then), to redraw the piece after Q or E. */
let lastAt: Vec2 | null = null
let lastZoom = 1
let placing = false
/** The sketch stroke being drawn, plan mm. */
let stroke: Vec2[] | null = null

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

/** The stroke is done: tidy it and offer what it could be (or say why nothing came of it). */
function finishSketch(points: Vec2[], zoom: number) {
  const s = useEditor.getState()
  s.setGhost(null)
  const clean = cleanSketch(points, { zoom, snap: snapOn(), faces: wallFaces(s.project) })
  if (!clean) {
    s.setSketch(null)
    if (pathLength(points) * zoom >= 2 * MIN_STROKE_PX) s.notify({ kind: 'info', text: 'Draw right round the piece, in one stroke, to sketch it.' })
    return
  }
  s.setSketch({ clean, matches: matchCatalogue(clean) })
}

/** Make the sketch into a catalogue piece or a custom piece (D-057): one undo step, the new piece selected. */
export function placeSketch(choice: { match: SketchMatch } | { kind: CustomKind }) {
  const s = useEditor.getState()
  const card = s.sketch
  if (!card) return
  const piece = 'match' in choice ? matchedPiece(choice.match) : customPiece(card.clean, choice.kind)
  const label = 'match' in choice ? choice.match.label : CUSTOM_KINDS.find((k) => k.id === choice.kind)!.label
  let id = ''
  s.commit(`Add ${label.toLowerCase()}`, (p) => {
    id = addFurniture(p, piece)
  })
  s.setSketch(null)
  if (id) s.select([id])
}

export const furnitureTool: Tool = {
  down(e: ToolPointer) {
    const s = useEditor.getState()
    if (s.sketching && !s.hand) {
      // A finger moves the view; the Pencil or the mouse sketches (D-054). A new stroke replaces the card.
      if (e.type === 'touch') return false
      if (e.type === 'pen') s.notePen()
      stroke = [e.plan]
      s.setSketch(null)
      s.setGhost({ kind: 'sketch', points: stroke })
      return true
    }
    if (!s.hand) return selectTool.down(e)
    if (e.type === 'pen') s.notePen()
    placing = true
    show(e.plan, e.zoom)
    return true
  },
  move(e) {
    if (stroke) {
      stroke = [...stroke, e.plan]
      useEditor.getState().setGhost({ kind: 'sketch', points: stroke })
    } else if (placing) show(e.plan, e.zoom)
    else selectTool.move(e)
  },
  up(e) {
    if (stroke) {
      const points = [...stroke, e.plan]
      stroke = null
      finishSketch(points, e.zoom)
      return
    }
    if (!placing) return selectTool.up(e)
    placing = false
    place(e.plan, e.zoom)
  },
  hover(e) {
    const s = useEditor.getState()
    if (s.hand) show(e.plan, e.zoom)
    else if (!s.sketching) selectTool.hover(e)
  },
  cancel() {
    stroke = null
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
    if (useEditor.getState().sketching) return
    selectTool.tap?.(e)
  },
  key(e) {
    const s = useEditor.getState()
    if (s.sketching && !s.hand && e.key === 'Escape') {
      // Esc closes the card first, then puts the sketch pencil down.
      if (s.sketch) s.setSketch(null)
      else s.setSketching(false)
      return true
    }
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
