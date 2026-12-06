import polylabel from 'polylabel'
import type { Id, Project } from '../model/types'
import { components, findFaces } from './graph/faces'
import type { Face, GraphEdge } from './graph/faces'
import { lineIntersection, pointInPolygon, signedArea } from './segment'
import { add, dist, dot, norm, perpLeft, scale, sub } from './vec'
import type { Vec2 } from './vec'

/**
 * Room shapes, found from the walls (D-004): each enclosed face of the wall network is a room. Its
 * inside outline runs along the wall faces (each edge moved inwards by half its wall's thickness,
 * meeting at the same mitre points as the walls), so the net area is what furniture actually gets
 * (D-016). Loose walls and closed wall groups standing inside a room are holes in it.
 */
export interface RoomShape {
  /** Stable key for this face (its half-edges). */
  key: string
  /** Outline along wall centre lines, counter-clockwise. */
  centre: Vec2[]
  /** Outline along the inside wall faces. */
  net: Vec2[]
  holes: { centre: Vec2[]; net: Vec2[] }[]
  /** mm² along the inside faces, holes taken off. */
  netArea: number
  /** mm² along the centre lines (what a listing's 전용면적 is measured to), holes taken off. */
  centreArea: number
  /** Best spot for the label (pole of inaccessibility of the inside outline). */
  label: Vec2
}

/** Faces smaller than this (centre-line area) are not rooms: slivers between walls. */
const MIN_ROOM_AREA = 100_000 // 0.1 m²
const MITRE_LIMIT = 6

export function roomShapes(p: Project, levelId: Id = p.levels[0]!.id): RoomShape[] {
  const walls = Object.values(p.walls).filter((w) => w.levelId === levelId && p.nodes[w.a] && p.nodes[w.b])
  const half = new Map(walls.map((w) => [w.id, w.kind === 'separator' ? 0 : w.thickness / 2]))
  const edges: GraphEdge[] = walls.map((w) => ({ id: w.id, a: w.a, b: w.b }))
  const nodes: Record<string, Vec2> = {}
  for (const n of Object.values(p.nodes)) nodes[n.id] = { x: n.x, y: n.y }
  const faces = findFaces(nodes, edges)
  const group = components(edges)

  const rooms = faces.filter((f) => f.area >= MIN_ROOM_AREA)
  const outsides = faces.filter((f) => f.area <= 0)
  const holesOf = new Map<Face, Face[]>()
  for (const o of outsides) {
    const g = group.get(o.halfEdges[0]!.from)
    const probe = o.polygon[0]!
    let best: Face | null = null
    for (const r of rooms) {
      if (group.get(r.halfEdges[0]!.from) === g) continue
      if (pointInPolygon(probe, r.polygon) && (!best || r.area < best.area)) best = r
    }
    if (best) holesOf.set(best, [...(holesOf.get(best) ?? []), o])
  }

  return rooms.map((f) => {
    const net = insideOutline(f, nodes, half)
    const holes = (holesOf.get(f) ?? []).map((h) => ({ centre: h.polygon, net: insideOutline(h, nodes, half) }))
    const holeNet = holes.reduce((s, h) => s + Math.abs(signedArea(h.net)), 0)
    const holeCentre = holes.reduce((s, h) => s + Math.abs(signedArea(h.centre)), 0)
    const ring = (poly: Vec2[]): [number, number][] => poly.map((q) => [q.x, q.y])
    const pole = polylabel([ring(net), ...holes.map((h) => ring(h.net))], 5)
    return {
      key: f.halfEdges.map((h) => `${h.edge}:${h.from}`).sort().join('|'),
      centre: f.polygon,
      net,
      holes,
      netArea: Math.max(0, signedArea(net) - holeNet),
      centreArea: Math.max(0, f.area - holeCentre),
      label: { x: pole[0], y: pole[1] },
    }
  })
}

/** A face's outline moved off the centre lines onto the wall faces on its left. */
function insideOutline(f: Face, nodes: Record<string, Vec2>, half: Map<string, number>): Vec2[] {
  const n = f.halfEdges.length
  const out: Vec2[] = []
  for (let i = 0; i < n; i++) {
    const h1 = f.halfEdges[i]!
    const h2 = f.halfEdges[(i + 1) % n]!
    const p = nodes[h1.from]!
    const q = nodes[h1.to]!
    const r = nodes[h2.to]!
    const d1 = norm(sub(q, p))
    const d2 = norm(sub(r, q))
    const t1 = half.get(h1.edge) ?? 0
    const t2 = half.get(h2.edge) ?? 0
    const a1 = add(q, scale(perpLeft(d1), t1))
    const a2 = add(q, scale(perpLeft(d2), t2))
    const corner = lineIntersection(a1, d1, a2, d2)
    const reach = Math.max(t1, t2) * MITRE_LIMIT + 1
    if (corner && dist(corner, q) <= reach) out.push(corner)
    else if (dist(a1, a2) < 0.5) out.push(a1)
    else out.push(a1, a2) // a straight run with a step, a free end turning back, or a too-sharp mitre
  }
  return out
}

/** Width × depth of a rectangular room's inside outline (the more horizontal side is the width). */
export function rectangleSize(net: readonly Vec2[]): { width: number; depth: number } | null {
  const pts = simplify(net)
  if (pts.length !== 4) return null
  for (let i = 0; i < 4; i++) {
    const a = norm(sub(pts[(i + 1) % 4]!, pts[i]!))
    const b = norm(sub(pts[(i + 2) % 4]!, pts[(i + 1) % 4]!))
    if (Math.abs(dot(a, b)) > 0.02) return null
  }
  const e0 = sub(pts[1]!, pts[0]!)
  const e1 = sub(pts[2]!, pts[1]!)
  const l0 = Math.hypot(e0.x, e0.y)
  const l1 = Math.hypot(e1.x, e1.y)
  return Math.abs(e0.x) >= Math.abs(e1.x) ? { width: l0, depth: l1 } : { width: l1, depth: l0 }
}

/** Drops repeated and straight-through corners. */
export function simplify(poly: readonly Vec2[]): Vec2[] {
  let pts = poly.filter((q, i) => dist(q, poly[(i + 1) % poly.length]!) > 0.5)
  let changed = true
  while (changed && pts.length > 3) {
    changed = false
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i - 1 + pts.length) % pts.length]!
      const b = pts[i]!
      const c = pts[(i + 1) % pts.length]!
      const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)
      if (Math.abs(cr) < 1e-6 * dist(a, b) * dist(b, c) + 1e-9) {
        pts = pts.filter((_, j) => j !== i)
        changed = true
        break
      }
    }
  }
  return pts
}

/** Is the point inside the room (inside its outline, not in a hole)? */
/** Is a point on the room's floor: inside its wall faces, not in a hole? (Where a label may go, D-037.) */
export function onFloor(pt: Vec2, r: Pick<RoomShape, 'net' | 'holes'>): boolean {
  return pointInPolygon(pt, r.net) && !r.holes.some((h) => pointInPolygon(pt, h.net))
}

export function inRoom(pt: Vec2, r: Pick<RoomShape, 'centre' | 'holes'>): boolean {
  return pointInPolygon(pt, r.centre) && !r.holes.some((h) => pointInPolygon(pt, h.centre))
}
