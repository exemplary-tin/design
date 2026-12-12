import { isDraft } from 'immer'
import { convexHull } from '../geometry/clip'
import { outlinePolygon } from '../geometry/outline'
import { add, rotate } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import type { Furniture, Id } from '../model/types'
import { buildParts } from './build'
import type { Part, Slot } from './kit'
import { partPoints } from './solid'

/**
 * Furniture in plan (D-044): a true top view of its parts. Each part is drawn as its outline seen from
 * above, filled, lowest top first, so higher parts cover lower ones — across pieces too (a chair tucked
 * under a desk disappears under the top). A piece lifted entirely above the cut plane is dashed.
 */

/** Pieces lifted at least this high are above the plan's cut plane (as windows: drawing.CUT_HEIGHT). */
const CUT_HEIGHT = 1200

/** One part seen from above: its outline and how high its top is. */
export interface PartOutline {
  outline: Vec2[]
  /** Highest point, mm above the piece's bottom (or above the floor, in a PieceSymbol). */
  top: number
  slot: Slot
  role: string
}

export interface PieceSymbol {
  id: Id
  /** Plan outlines, lowest top first. */
  parts: PartOutline[]
  /** The piece's box seen from above, in plan (for selecting, highlighting and handles). */
  footprint: Vec2[]
  /** Where small things can sit on it (the outlines of its parts that reach its top). */
  surface: Vec2[][]
  /** Height of its top above the floor. */
  top: number
  /** Entirely above the cut plane: drawn dashed. */
  dashed: boolean
}

/** A part seen from above, in the piece's frame. */
export function partOutline(p: Part): PartOutline {
  const vs = partPoints(p)
  const top = Math.max(...vs.map((v) => v.z))
  // A prism keeps its own (possibly concave) outline unless it leans.
  const outline = p.shape === 'prism' && !p.tilt ? vs.slice(0, vs.length / 2).map(({ x, y }) => ({ x, y })) : convexHull(vs.map(({ x, y }) => ({ x, y })))
  return { outline, top, slot: p.slot, role: p.role }
}

/** The parts seen from above, in the piece's frame (x from its left, y from its front), lowest top first. */
export function topView(parts: readonly Part[]): PartOutline[] {
  return parts.map(partOutline).sort((a, b) => a.top - b.top)
}

/** From the piece's frame to plan mm. */
export function toPlan(f: Pick<Furniture, 'x' | 'y' | 'rotation' | 'width' | 'depth'>): (q: Vec2) => Vec2 {
  return (q) => add({ x: f.x, y: f.y }, rotate({ x: q.x - f.width / 2, y: q.y - f.depth / 2 }, f.rotation))
}

/** The piece's box seen from above, in plan: front left, front right, back right, back left. */
export function footprint(f: Pick<Furniture, 'x' | 'y' | 'rotation' | 'width' | 'depth'>): Vec2[] {
  const at = toPlan(f)
  return [at({ x: 0, y: 0 }), at({ x: f.width, y: 0 }), at({ x: f.width, y: f.depth }), at({ x: 0, y: f.depth })]
}

/** The piece's own outline in plan: a custom piece's outline, else its box. */
export function pieceOutline(f: Furniture): Vec2[] {
  if (!f.shape) return footprint(f)
  return outlinePolygon(f.shape).map(toPlan(f))
}

const cache = new WeakMap<Furniture, PieceSymbol>()

/** How a piece is drawn in plan, built once per piece object (afresh for one being edited). */
export function pieceSymbol(f: Furniture): PieceSymbol {
  let s = isDraft(f) ? undefined : cache.get(f)
  if (!s) {
    const at = toPlan(f)
    const local = topView(buildParts(f))
    const parts = local.map((o) => ({ ...o, outline: o.outline.map(at), top: o.top + f.elevation }))
    s = {
      id: f.id,
      parts,
      footprint: footprint(f),
      surface: parts.filter((o) => o.top >= f.elevation + f.height - 1).map((o) => o.outline),
      top: f.elevation + f.height,
      dashed: f.elevation >= CUT_HEIGHT,
    }
    if (!isDraft(f)) cache.set(f, s)
  }
  return s
}
