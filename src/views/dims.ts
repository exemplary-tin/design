import { dot, norm, sub } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import type { Id, Project } from '../model/types'
import type { ElevationDrawing, PartPrim, Prim, SurfacePrim } from './elevation'
import type { Box } from './paint'

/**
 * The dimensions on an elevation (D-079, D-100 to D-102), in view space (x along, y up). Below the floor
 * line, a chain from corner to corner through the edges of each door and window, and under it the
 * room's inside width; left of the drawing, one chain up through every height on the wall (floor, sills,
 * heads, the tops of lower walls, the ceiling). With furniture heights on, each piece also gets its top
 * measured from the floor beside its right edge (its left one when it stands against the right wall), and
 * a hung piece its underside too.
 *
 * Only the room itself is dimensioned: nothing seen past a divider or through a doorway, and only the
 * doors and windows on faces seen square on (one on an angled face looks narrower here, D-100).
 */

/** One row of dimensions: each pair of consecutive points is one dimension. */
export interface DimRow {
  kind: 'chain' | 'overall' | 'height' | 'piece'
  points: Vec2[]
  /** Which way the row stands off from what it measures (a unit vector in view space). */
  side: Vec2
  /** How far it stands off, screen pixels. */
  offsetPx: number
  /** The piece a furniture height belongs to. */
  piece?: Id
}

/** Points closer than this (mm) count as one. */
const SAME = 1
/** Rows below the floor and left of the wall, screen pixels from the drawing. */
export const ROW_PX = 24
/** Furniture heights, screen pixels from the piece's right edge: the underside first, the top beyond it. */
const PIECE_PX = 10
const PIECE_STEP = 16
/** A piece's edge this close to the room's right corner (mm) counts as against the wall. */
const AGAINST = 150
/** Furniture heights closer than this across the drawing (mm) would fall on one another. */
const CROWD = 200

const down = { x: 0, y: -1 }
const left = { x: -1, y: 0 }
const right = { x: 1, y: 0 }

/** Sorted, with any value within 1 mm of one already kept left out. */
function distinct(values: readonly number[]): number[] {
  const out: number[] = []
  for (const v of [...values].sort((a, b) => a - b)) if (out.length === 0 || v - out.at(-1)! > SAME) out.push(v)
  return out
}

/** Is a surface's face seen square on (its plan run across the look)? */
export function squareOn(q: SurfacePrim, d: ElevationDrawing): boolean {
  const [a, b] = q.ring
  if (!a || !b) return false
  return Math.abs(dot(norm(sub(b, a)), d.frame.n)) < 1e-3
}

/** The room's own wall faces (not those of a room seen beyond). */
export const surfacesOf = (d: ElevationDrawing): SurfacePrim[] => d.prims.filter((q): q is SurfacePrim => q.kind === 'surface')

/** The room's own furniture parts, by piece. */
export function piecesOf(prims: readonly Prim[]): Map<Id, PartPrim[]> {
  const out = new Map<Id, PartPrim[]>()
  for (const q of prims) if (q.kind === 'part') out.set(q.piece, [...(out.get(q.piece) ?? []), q])
  return out
}

/** The box around a list of boxes. */
export function unionBox(boxes: readonly Box[]): Box {
  return {
    minX: Math.min(...boxes.map((b) => b.minX)),
    minY: Math.min(...boxes.map((b) => b.minY)),
    maxX: Math.max(...boxes.map((b) => b.maxX)),
    maxY: Math.max(...boxes.map((b) => b.maxY)),
  }
}

/** The dimension rows of an elevation; `heights`: furniture heights too (D-080). */
export function elevationDims(d: ElevationDrawing, p: Project, heights: boolean): DimRow[] {
  const rows: DimRow[] = []
  const { minX, maxX } = d.inside
  const own = surfacesOf(d)
  const openings = own.filter((q) => squareOn(q, d)).flatMap((q) => q.openings)

  // Across: corner, the edges of each door and window, corner; the whole width below it.
  const xs = distinct([minX, maxX, ...openings.flatMap((o) => [o.box.minX, o.box.maxX]).filter((x) => x > minX + SAME && x < maxX - SAME)])
  const across = (values: number[]) => values.map((x) => ({ x, y: 0 }))
  if (xs.length > 2) rows.push({ kind: 'chain', points: across(xs), side: down, offsetPx: ROW_PX })
  rows.push({ kind: 'overall', points: across([minX, maxX]), side: down, offsetPx: xs.length > 2 ? 2 * ROW_PX : ROW_PX })

  // Up: the floor, each sill and head, the top of a wall lower than the ceiling (D-101), the ceiling.
  const lower = own.map((q) => q.box.maxY).filter((y) => y < d.ceiling - SAME)
  const ys = distinct([0, d.ceiling, ...lower, ...openings.flatMap((o) => [o.box.minY, o.box.maxY])].filter((y) => y >= 0 && y <= d.ceiling + SAME))
  rows.push({ kind: 'height', points: ys.map((y) => ({ x: d.bounds.minX, y })), side: left, offsetPx: ROW_PX })

  if (!heights) return rows
  // Furniture heights (D-102): beside each piece's right edge, from the floor; a piece against the right
  // wall has them beside its left edge (not over the cut wall). Lines that would fall on one another
  // stand further out.
  const taken: { x: number; side: number; slot: number }[] = []
  const pieces = [...piecesOf(d.prims)].map(([id, parts]) => ({ id, parts, box: unionBox(parts.map((q) => q.box)) })).sort((a, b) => a.box.maxX - b.box.maxX)
  for (const { id, box } of pieces) {
    const f = p.furniture[id]
    if (!f) continue
    const flip = box.maxX > maxX - AGAINST && box.minX > minX + AGAINST
    const x = flip ? box.minX : box.maxX
    const side = flip ? left : right
    // Its top and (hung) underside as Properties gives them, Lift + Height and Lift: a tilted back may
    // stop a hair below. The underside first, nearer, then the top.
    const top = f.elevation + f.height
    const ys = f.elevation > 0 && !f.on ? [f.elevation, top] : [top]
    let slot = 0
    for (const y of ys) {
      while (taken.some((t) => t.side === side.x && t.slot === slot && Math.abs(t.x - x) < CROWD)) slot++
      taken.push({ x, side: side.x, slot })
      rows.push({
        kind: 'piece',
        piece: id,
        points: [
          { x, y: 0 },
          { x, y },
        ],
        side,
        offsetPx: PIECE_PX + slot * PIECE_STEP,
      })
      slot++
    }
  }
  return rows
}

/** How much room the rows need beyond the drawing, screen pixels (for fitting it in the pane). */
export function dimsMargin(heights: boolean): { left: number; bottom: number; right: number } {
  // A row's text stands 9 px beyond its line and is about 12 px tall.
  return { left: ROW_PX + 18, bottom: 2 * ROW_PX + 18, right: heights ? PIECE_PX + PIECE_STEP + 18 : 0 }
}
