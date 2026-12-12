import { newPiece } from '../commands/furniture'
import { cornerTurn } from '../geometry/outline'
import { rotate, sub } from '../geometry/vec'
import type { Furniture, MaterialId, MaterialSlot } from '../model/types'
import { CATALOGUE, entryOf, optionsFor } from './catalogue'
import type { CatalogueEntry } from './catalogue'
import { CUSTOM, CUSTOM_START, customSlots } from './custom'
import type { CustomKind } from './custom'
import { backRotation, frameOutline, offPage, rotationFacing } from './sketch'
import type { CleanSketch, Framed } from './sketch'

/**
 * The card after a sketch (D-035, D-057): catalogue pieces whose kind of outline matches the sketch,
 * best fitting size first, each at the size it would take (within its own limits) and turned along the
 * sketch; or the sketch itself made into a custom piece.
 */

export interface SketchMatch {
  type: string
  label: string
  x: number
  y: number
  rotation: number
  width: number
  depth: number
  options: Record<string, string>
}

/** A sketch further than this from what a piece can be (in either direction, either way across) isn't offered. */
const MAX_STRETCH = 1.5

export function matchCatalogue(sk: CleanSketch, max = 4): SketchMatch[] {
  const base = frameOutline(sk.outline, backRotation(sk))
  const flushBacked = sk.flush.some(Boolean)
  const frames: Framed[] = [base]
  // Not against a wall: the piece may also stand across the sketch (a chair is deeper than it is wide).
  if (!flushBacked && !(sk.kind === 'round' && !sk.axis)) {
    const a = base.rotation + 90
    const b = base.rotation - 90
    frames.push(frameOutline(sk.outline, offPage(a) <= offPage(b) ? a : b))
  }
  const out: { m: SketchMatch; score: number }[] = []
  for (const e of CATALOGUE) {
    const chosen = e.sketch?.[sk.kind]
    if (!chosen) continue
    const tries: { f: Framed; options: Record<string, string> }[] =
      sk.kind === 'l' && e.hand ? lFrames(sk).map(({ f, side }) => ({ f, options: { ...chosen, [e.hand!]: side } })) : frames.map((f) => ({ f, options: chosen }))
    let best: { m: SketchMatch; score: number } | null = null
    for (const { f, options } of tries) {
      const fit = fitTo(e, f)
      if (!fit) continue
      if (!best || fit.score < best.score) best = { m: { ...fit.m, options: optionsFor(e, options) }, score: fit.score }
    }
    if (best) out.push(best)
  }
  return out
    .sort((a, b) => a.score - b.score)
    .slice(0, max)
    .map((x) => x.m)
}

/** The piece at the sketch's size within its limits, its back where the sketch's back was; null if too far off. */
function fitTo(e: CatalogueEntry, f: Framed): { m: SketchMatch; score: number } | null {
  const w = Math.min(e.max.w, Math.max(e.min.w, f.width))
  const d = Math.min(e.max.d, Math.max(e.min.d, f.depth))
  const stretch = Math.max(w / f.width, f.width / w, d / f.depth, f.depth / d)
  if (stretch > MAX_STRETCH) return null
  const ln = Math.log
  const score = 2 * (Math.abs(ln(w / f.width)) + Math.abs(ln(d / f.depth))) + 0.5 * (Math.abs(ln(f.width / e.size.w)) + Math.abs(ln(f.depth / e.size.d)))
  // A depth held within the piece's limits keeps the back where the sketch put it.
  const shift = rotate({ x: 0, y: (f.depth - d) / 2 }, f.rotation)
  return {
    m: { type: e.type, label: e.label, x: f.x + shift.x, y: f.y + shift.y, rotation: f.rotation, width: Math.round(w), depth: Math.round(d), options: {} },
    score,
  }
}

/**
 * An L-desk from an L sketch: its back along one of the two sides at the outer corner (the one against
 * a wall if there is one), its return on the side where that corner is.
 */
function lFrames(sk: CleanSketch): { f: Framed; side: string }[] {
  const o = sk.shape
  const n = o.points.length
  const reflex = o.points.findIndex((_, i) => cornerTurn(o, i) < 0)
  if (n !== 6 || reflex < 0) return []
  const outer = (reflex + 3) % n
  const sides = [(outer - 1 + n) % n, outer]
  const flush = sides.filter((i) => sk.flush[i])
  return (flush.length > 0 ? flush : sides).map((i) => {
    const a = o.points[i]!
    const b = o.points[(i + 1) % n]!
    const d = sub(b, a)
    const rotation = rotationFacing({ x: d.y, y: -d.x })
    const f = frameOutline(sk.outline, rotation)
    const corner = frameOutline(o, rotation)
    return { f, side: corner.shape.points[outer]!.x < corner.width / 2 ? 'left' : 'right' }
  })
}

/** A catalogue piece as the card places it. */
export function matchedPiece(m: SketchMatch): Omit<Furniture, 'id' | 'levelId'> {
  const piece = newPiece(m.type, { x: m.x, y: m.y, rotation: m.rotation })
  return { ...piece, width: m.width, depth: m.depth, options: optionsFor(entryOf(m.type), m.options) }
}

/** The sketch itself as a custom piece of one of the three kinds (D-039, D-057), at its starting height. */
export function customPiece(sk: CleanSketch, kind: CustomKind): Omit<Furniture, 'id' | 'levelId'> {
  const f = frameOutline(sk.outline, backRotation(sk))
  const piece = newPiece(CUSTOM, { x: f.x, y: f.y, rotation: f.rotation })
  const materials: Partial<Record<MaterialSlot, MaterialId>> = {}
  for (const [slot, s] of Object.entries(customSlots(kind)) as [MaterialSlot, { default: MaterialId }][]) materials[slot] = s.default
  return {
    ...piece,
    width: f.width,
    depth: f.depth,
    height: CUSTOM_START[kind].height,
    elevation: CUSTOM_START[kind].lift,
    materials,
    options: { kind },
    shape: f.shape,
  }
}
