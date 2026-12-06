import { isDraft } from 'immer'
import { add, rotate } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import type { Furniture, Id } from '../model/types'
import { buildParts } from './build'
import type { Part, Slot } from './kit'

/**
 * Furniture in plan (D-044): a true top view of its parts. Each part is drawn as its outline seen from
 * above, filled, lowest top first, so higher parts cover lower ones — across pieces too (a chair tucked
 * under a desk disappears under the top). A piece lifted entirely above the cut plane is dashed.
 */

/** Pieces lifted at least this high are above the plan's cut plane (as windows: drawing.CUT_HEIGHT). */
const CUT_HEIGHT = 1200

interface Vec3 {
  x: number
  y: number
  z: number
}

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

function ellipse(x0: number, x1: number, y0: number, y1: number, z: number, k = 1, n = 24): Vec3[] {
  const cx = (x0 + x1) / 2
  const cy = (y0 + y1) / 2
  const rx = ((x1 - x0) / 2) * k
  const ry = ((y1 - y0) / 2) * k
  return Array.from({ length: n }, (_, i) => {
    const t = (i / n) * Math.PI * 2
    return { x: cx + Math.cos(t) * rx, y: cy + Math.sin(t) * ry, z }
  })
}

function roundedRect(p: Part, z: number): Vec3[] {
  const r = Math.max(0, Math.min(p.radius ?? 0, (p.x1 - p.x0) / 2, (p.y1 - p.y0) / 2))
  if (r === 0) return rect(p, z)
  const out: Vec3[] = []
  const corners: [number, number, number][] = [
    [p.x1 - r, p.y0 + r, -90],
    [p.x1 - r, p.y1 - r, 0],
    [p.x0 + r, p.y1 - r, 90],
    [p.x0 + r, p.y0 + r, 180],
  ]
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= 4; i++) {
      const t = ((a0 + (90 * i) / 4) * Math.PI) / 180
      out.push({ x: cx + Math.cos(t) * r, y: cy + Math.sin(t) * r, z })
    }
  }
  return out
}

const rect = (p: Part, z: number): Vec3[] => [
  { x: p.x0, y: p.y0, z },
  { x: p.x1, y: p.y0, z },
  { x: p.x1, y: p.y1, z },
  { x: p.x0, y: p.y1, z },
]

/** The part's corners (its outline points at the bottom and the top), before it leans or turns. */
function vertices(p: Part): Vec3[] {
  switch (p.shape) {
    case 'cylinder':
      return [...ellipse(p.x0, p.x1, p.y0, p.y1, p.z0), ...ellipse(p.x0, p.x1, p.y0, p.y1, p.z1)]
    case 'cone':
      return [...ellipse(p.x0, p.x1, p.y0, p.y1, p.z0), ...ellipse(p.x0, p.x1, p.y0, p.y1, p.z1, p.taper ?? 1)]
    case 'rounded':
      return [...roundedRect(p, p.z0), ...roundedRect(p, p.z1)]
    case 'prism': {
      const o = p.outline ?? []
      return [...o.map((q) => ({ ...q, z: p.z0 })), ...o.map((q) => ({ ...q, z: p.z1 }))]
    }
    default:
      return [...rect(p, p.z0), ...rect(p, p.z1)]
  }
}

function place(v: Vec3, p: Part): Vec3 {
  let { x, y, z } = v
  if (p.tilt) {
    const r = (p.tilt.deg * Math.PI) / 180
    const dy = y - p.tilt.y
    const dz = z - p.tilt.z
    y = p.tilt.y + dy * Math.cos(r) + dz * Math.sin(r)
    z = p.tilt.z - dy * Math.sin(r) + dz * Math.cos(r)
  }
  if (p.turn) {
    const q = add(p.turn.about, rotate({ x: x - p.turn.about.x, y: y - p.turn.about.y }, p.turn.deg))
    x = q.x
    y = q.y
  }
  return { x, y, z }
}

/** Convex hull (counter-clockwise), Andrew's monotone chain. */
export function convexHull(points: readonly Vec2[]): Vec2[] {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  if (pts.length < 3) return pts
  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const lower: Vec2[] = []
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop()
    lower.push(p)
  }
  const upper: Vec2[] = []
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]!
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop()
    upper.push(p)
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)]
}

/** A part seen from above, in the piece's frame. */
export function partOutline(p: Part): PartOutline {
  const vs = vertices(p).map((v) => place(v, p))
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
