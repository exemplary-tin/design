import { moveFurniture, syncFurniture, updateFurniture, withChildren } from '../commands/furniture'
import { isEditable } from '../commands/layers'
import { clampOffset, updateOpening } from '../commands/openings'
import { dist, dot, norm, scale, sub } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import type { Id, Project } from '../model/types'
import { piecesOf, squareOn, surfacesOf, unionBox } from './dims'
import type { ElevationDrawing } from './elevation'
import type { Box } from './paint'

/**
 * Dragging in an elevation (D-096, D-099). A piece slides along the wall, live in both views; a hung
 * piece (lifted, and not sitting on another piece) also moves up and down, changing its Lift; a piece on
 * the floor or on another piece keeps its height. A window slides and moves up and down (its sill); a
 * door slides. With Snap on, moves go in 10 mm steps, and sideways a piece's (or opening's) left edge,
 * right edge or middle snaps to a door or window on the wall, the room's corners or another piece.
 */

/** Steps while snapping, mm. */
const STEP = 10
/** How near (screen pixels) an edge must come to a target to snap to it. */
export const SNAP_PX = 8
/** A wall turned further than this from square on (|cos|) is too edge-on to slide an opening along. */
const EDGE_ON = 0.2

export interface DragAxes {
  /** Sideways, along the wall. */
  x: boolean
  /** Up and down. */
  y: boolean
}

/** Is it hung: lifted off the floor and not sitting on another piece? */
const hung = (p: Project, id: Id): boolean => {
  const f = p.furniture[id]
  return !!f && f.elevation > 0 && !f.on
}

/**
 * Which ways a thing can be dragged in an elevation with `tool` (Select: pieces, doors and windows;
 * Furniture: pieces only); null when it can't be (nothing on a hidden or locked layer, D-032).
 */
export function draggable(p: Project, id: Id, tool: string): DragAxes | null {
  if (tool !== 'select' && tool !== 'furniture') return null
  if (p.furniture[id]) return isEditable(p, 'furniture') ? { x: true, y: hung(p, id) } : null
  const o = p.openings[id]
  if (o && tool === 'select') return isEditable(p, 'openings') ? { x: true, y: o.kind === 'window' } : null
  return null
}

/** The box a thing is drawn in (its own parts for a piece, without what sits on it). */
function boxOf(d: ElevationDrawing, id: Id): Box | null {
  const parts = piecesOf(d.prims).get(id)
  if (parts) return unionBox(parts.map((q) => q.box))
  for (const s of surfacesOf(d)) for (const o of s.openings) if (o.id === id) return o.box
  return null
}

/**
 * Where a slide can snap to (D-099): the edges and middles of the doors and windows on faces seen square
 * on, the room's corners, and the edges of the other pieces, leaving out `skip` (what is being dragged).
 */
export function slideTargets(d: ElevationDrawing, skip: ReadonlySet<Id> = new Set()): number[] {
  const out: number[] = [d.inside.minX, d.inside.maxX]
  for (const s of surfacesOf(d)) {
    out.push(s.box.minX, s.box.maxX)
    if (!squareOn(s, d)) continue
    for (const o of s.openings) if (!skip.has(o.id)) out.push(o.box.minX, (o.box.minX + o.box.maxX) / 2, o.box.maxX)
  }
  for (const [id, parts] of piecesOf(d.prims)) {
    if (skip.has(id)) continue
    const b = unionBox(parts.map((q) => q.box))
    out.push(b.minX, b.maxX)
  }
  return [...new Set(out.map((x) => Math.round(x * 10) / 10))].sort((a, b) => a - b)
}

const step = (v: number, snap: boolean) => (snap ? Math.round(v / STEP) * STEP : Math.round(v))
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * A sideways move of a thing drawn in `box` by `dx` (mm): in steps, or onto a target its left edge,
 * right edge or middle comes within 8 px of (the nearest wins). `guide` is the target it snapped to.
 */
export function slide(box: Box, dx: number, targets: readonly number[], snap: boolean, zoom: number): { dx: number; guide: number | null } {
  if (!snap) return { dx: Math.round(dx), guide: null }
  const reach = SNAP_PX / zoom
  let best: { dx: number; guide: number; off: number } | null = null
  for (const edge of [box.minX, (box.minX + box.maxX) / 2, box.maxX]) {
    for (const t of targets) {
      const to = t - edge
      const off = Math.abs(to - dx)
      if (off <= reach && (!best || off < best.off)) best = { dx: to, guide: t, off }
    }
  }
  return best ? { dx: best.dx, guide: best.guide } : { dx: step(dx, true), guide: null }
}

export interface ElevationMove {
  recipe: (p: Project) => void
  /** The undo step's name. */
  label: string
  /** The x the slide snapped to (a thin red line), if any. */
  guide: number | null
}

/**
 * The change a drag from `from` to `to` (view space, mm) makes to `id`, seen in `d` (the elevation of
 * `base`, the project when the drag started); null when it changes nothing. `zoom`: screen pixels per mm.
 */
export function elevationMove(base: Project, d: ElevationDrawing, id: Id, from: Vec2, to: Vec2, snap: boolean, zoom: number): ElevationMove | null {
  const box = boxOf(d, id)
  if (!box) return null
  const { u } = d.frame
  const dx = to.x - from.x
  const dy = to.y - from.y

  const f = base.furniture[id]
  if (f) {
    const skip = new Set(withChildren(base, [id]))
    // Never through the side walls; a piece already past them may still come back.
    const lo = Math.min(0, d.inside.minX - box.minX)
    const hi = Math.max(0, d.inside.maxX - box.maxX)
    const s = slide(box, dx, slideTargets(d, skip), snap, zoom)
    const shift = clamp(s.dx, lo, hi)
    let lift = f.elevation
    if (hung(base, id)) {
      const top = Math.max(...(piecesOf(d.prims).get(id) ?? []).map((q) => q.top), box.maxY)
      lift = f.elevation + clamp(step(dy, snap), -f.elevation, Math.max(0, d.ceiling - top))
    }
    if (shift === 0 && lift === f.elevation) return null
    return {
      label: shift === 0 ? 'Lift' : 'Move',
      guide: shift === s.dx ? s.guide : null,
      recipe: (p) => {
        if (shift !== 0) moveFurniture(p, [id], scale(u, shift))
        if (lift !== f.elevation) {
          updateFurniture(p, id, { elevation: lift })
          syncFurniture(p) // what sits on it goes up with it, in the preview too
        }
      },
    }
  }

  const o = base.openings[id]
  const w = o && base.walls[o.wallId]
  const A = w && base.nodes[w.a]
  const B = w && base.nodes[w.b]
  if (!o || !w || !A || !B || dist(A, B) < 1) return null
  // Along the wall: the slide in the drawing over how square on the wall is (its sign flips from the other side).
  const k = dot(norm(sub(B, A)), u)
  let offset = o.offset
  let guide: number | null = null
  if (Math.abs(k) >= EDGE_ON) {
    const s = slide(box, dx, slideTargets(d, new Set([id])), snap, zoom)
    offset = Math.round(clampOffset(base, o.wallId, o.offset + s.dx / k, o.width))
    guide = s.guide !== null && Math.abs(Math.abs(offset - o.offset) - Math.abs(s.dx / k)) < 0.5 ? s.guide : null
  }
  // A window's sill stays within the wall (one already above that may still come down).
  const sill = o.kind === 'window' ? clamp(o.sill + step(dy, snap), Math.min(0, o.sill), Math.max(o.sill, w.height - o.height)) : o.sill
  if (offset === o.offset && sill === o.sill) return null
  return {
    label: 'Move door or window',
    guide,
    recipe: (p) => updateOpening(p, id, { offset, sill }),
  }
}
