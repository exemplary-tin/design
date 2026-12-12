import { cornerTurn, outlineBounds, outlinePolygon, rectOutline, sideTangents } from '../geometry/outline'
import { pointInPolygon } from '../geometry/segment'
import { add, cross, dist, dot, perpLeft, scale } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import type { MaterialId, MaterialSlot, Outline } from '../model/types'
import type { Part } from './kit'

/**
 * Custom pieces (D-019, D-039): a sketched outline made solid in one of three ways — a top on legs
 * (desks and tables), a block from the floor (built-ins) or a thin slab lifted off it (a wall shelf).
 * Built as parts like any catalogue piece, so the plan, elevations and 3D read them the same way.
 */

export const CUSTOM = 'custom'

export type CustomKind = 'legs' | 'block' | 'slab'
export const CUSTOM_KINDS: { id: CustomKind; label: string }[] = [
  { id: 'legs', label: 'Top on legs' },
  { id: 'block', label: 'Block' },
  { id: 'slab', label: 'Slab' },
]

/** Starting height and lift of each kind (D-057), all editable afterwards. */
export const CUSTOM_START: Record<CustomKind, { height: number; lift: number }> = {
  legs: { height: 740, lift: 0 },
  block: { height: 740, lift: 0 },
  slab: { height: 25, lift: 1400 },
}

/** A top on legs: the top's thickness and the legs' size, and how far the legs stand in from the edge, mm. */
export const TOP = 25
export const LEG = 50
export const LEG_INSET = 30
/** Legs closer than this (mm, centre to centre) become one. */
const LEG_MERGE = 150

export function customKind(options: Record<string, string>): CustomKind {
  const k = options.kind
  return k === 'block' || k === 'slab' ? k : 'legs'
}

/** The material slots of a custom piece, named for its kind. */
export function customSlots(kind: CustomKind): Partial<Record<MaterialSlot, { label: string; default: MaterialId }>> {
  if (kind === 'legs') return { main: { label: 'Top', default: 'light-wood' }, frame: { label: 'Legs', default: 'black' } }
  return { main: { label: kind === 'block' ? 'Body' : 'Shelf', default: 'light-wood' } }
}

export interface Leg {
  /** Centre, in the piece's frame. */
  at: Vec2
  /** Turned this far (degrees, counter-clockwise) to line up with a side. */
  deg: number
}

/**
 * Legs under the outer corners of a top (D-057): a 50 mm square leg 30 mm in from both sides at each
 * convex corner, square to the side that leaves the corner. Legs that would nearly touch become one.
 * An outline with fewer than three such corners (a round or oval top) gets four legs on its diagonals.
 */
export function cornerLegs(o: Outline): Leg[] {
  const n = o.points.length
  const legs: Leg[] = []
  for (let i = 0; i < n; i++) {
    if (cornerTurn(o, i) < 20) continue // straight on, or turning in: no corner to stand a leg under
    const prev = (i - 1 + n) % n
    const p = o.points[i]!
    const dIn = sideTangents(o.points[prev]!, p, o.bulge[prev] ?? 0).end
    const dOut = sideTangents(p, o.points[(i + 1) % n]!, o.bulge[i] ?? 0).start
    const n1 = perpLeft(dIn) // into the top from the side arriving at the corner
    const n2 = perpLeft(dOut)
    const half = LEG / 2
    // In 55 mm from the leaving side; from the arriving side, far enough that the turned square clears 30 mm.
    const d2 = LEG_INSET + half
    const d1 = LEG_INSET + half * (Math.abs(dot(dOut, n1)) + Math.abs(dot(n2, n1)))
    const det = cross(n1, n2)
    if (Math.abs(det) < 1e-6) continue
    // Solve dot(x, n1) = d1, dot(x, n2) = d2.
    const x = { x: (d1 * n2.y - d2 * n1.y) / det, y: (n1.x * d2 - n2.x * d1) / det }
    legs.push({ at: add(p, x), deg: (Math.atan2(dOut.y, dOut.x) * 180) / Math.PI })
  }
  const merged = mergeLegs(legs)
  const poly = outlinePolygon(o)
  const inside = merged.filter((l) => pointInPolygon(l.at, poly))
  return inside.length >= 3 ? inside : diagonalLegs(o)
}

function mergeLegs(legs: Leg[]): Leg[] {
  const out = legs.map((l) => ({ ...l, n: 1 }))
  let joined = true
  while (joined) {
    joined = false
    for (let i = 0; i < out.length && !joined; i++) {
      for (let j = i + 1; j < out.length && !joined; j++) {
        const a = out[i]!
        const b = out[j]!
        if (dist(a.at, b.at) >= LEG_MERGE) continue
        out[i] = { at: scale(add(scale(a.at, a.n), scale(b.at, b.n)), 1 / (a.n + b.n)), deg: a.deg, n: a.n + b.n }
        out.splice(j, 1)
        joined = true
      }
    }
  }
  return out.map(({ at, deg }) => ({ at, deg }))
}

/** Four legs on the diagonals from the middle, each 30 mm clear of the edge (a round or oval top). */
function diagonalLegs(o: Outline): Leg[] {
  const b = outlineBounds(o)
  const c = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }
  const poly = outlinePolygon(o)
  const clear = LEG_INSET + (LEG / 2) * Math.SQRT2
  const legs: Leg[] = []
  for (const dir of [
    { x: 1, y: 1 },
    { x: -1, y: 1 },
    { x: -1, y: -1 },
    { x: 1, y: -1 },
  ]) {
    const u = scale(dir, Math.SQRT1_2)
    const reach = rayToEdge(c, u, poly)
    if (reach === null || reach <= clear) continue
    legs.push({ at: add(c, scale(u, reach - clear)), deg: 0 })
  }
  return legs
}

/** How far a ray from `from` along unit `u` runs before it leaves the polygon (the nearest crossing). */
function rayToEdge(from: Vec2, u: Vec2, poly: readonly Vec2[]): number | null {
  let best: number | null = null
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    const e = { x: b.x - a.x, y: b.y - a.y }
    const den = cross(u, e)
    if (Math.abs(den) < 1e-12) continue
    const w = { x: a.x - from.x, y: a.y - from.y }
    const t = cross(w, e) / den
    const s = cross(w, u) / den
    if (t > 0 && s >= 0 && s <= 1 && (best === null || t < best)) best = t
  }
  return best
}

/** A custom piece's size and outline (the outline in its frame, x 0…width, y 0…depth). */
export interface CustomSpec {
  width: number
  depth: number
  height: number
  options: Record<string, string>
  shape?: Outline
}

/** The parts of a custom piece: its outline as a top on legs, a block or a slab. */
export function customParts(f: CustomSpec): Part[] {
  const o = f.shape ?? rectOutline(f.width, f.depth)
  const outline = outlinePolygon(o)
  const box = { x0: 0, x1: f.width, y0: 0, y1: f.depth }
  const kind = customKind(f.options)
  if (kind !== 'legs') return [{ role: kind === 'slab' ? 'board' : 'body', shape: 'prism', ...box, z0: 0, z1: f.height, outline, slot: 'main' }]
  const top = Math.min(TOP, f.height)
  const parts: Part[] = [{ role: 'top', shape: 'prism', ...box, z0: f.height - top, z1: f.height, outline, slot: 'main' }]
  if (f.height - top < 1) return parts
  const half = LEG / 2
  for (const leg of cornerLegs(o)) {
    parts.push({
      role: 'leg',
      shape: 'box',
      x0: leg.at.x - half,
      x1: leg.at.x + half,
      y0: leg.at.y - half,
      y1: leg.at.y + half,
      z0: 0,
      z1: f.height - top,
      turn: { deg: leg.deg, about: leg.at },
      slot: 'frame',
    })
  }
  return parts
}
