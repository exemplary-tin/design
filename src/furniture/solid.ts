import { add, rotate } from '../geometry/vec'
import type { Part } from './kit'

/**
 * A part as a solid: the corners of its shape (its outline at the bottom and at the top), leaned and
 * turned into place in the piece's frame. The plan symbol (top view) and the elevations (side views)
 * are both drawn from these points (D-006, D-076).
 */

export interface Vec3 {
  x: number
  y: number
  z: number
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

/**
 * The part's corners in place, in the piece's frame: the bottom outline's points first, then the top's,
 * the same number of each.
 */
export function partPoints(p: Part): Vec3[] {
  return vertices(p).map((v) => place(v, p))
}
