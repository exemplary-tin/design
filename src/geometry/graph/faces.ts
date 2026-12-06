import { signedArea } from '../segment'
import type { Vec2 } from '../vec'

/**
 * Faces of a planar graph (the wall network after `normalize`), found with half-edges: every edge is
 * walked once in each direction, always turning to the next edge clockwise at each node, so the face
 * stays on the left. Enclosed faces come out counter-clockwise (positive area); the outside of each
 * connected group of walls comes out clockwise (negative area, or zero for loose walls).
 */
export interface GraphEdge {
  id: string
  a: string
  b: string
}

export interface HalfEdge {
  edge: string
  from: string
  to: string
}

export interface Face {
  halfEdges: HalfEdge[]
  /** Corner positions in walking order. */
  polygon: Vec2[]
  /** Signed area (centre lines), mm²: > 0 enclosed, ≤ 0 outside of a group. */
  area: number
}

export function findFaces(nodes: Readonly<Record<string, Vec2>>, edges: readonly GraphEdge[]): Face[] {
  const out = new Map<string, { edge: string; to: string; angle: number }[]>()
  for (const e of edges) {
    const a = nodes[e.a]
    const b = nodes[e.b]
    if (!a || !b || e.a === e.b) continue
    const add = (from: string, to: string, p: Vec2, q: Vec2) => {
      const list = out.get(from) ?? []
      list.push({ edge: e.id, to, angle: Math.atan2(q.y - p.y, q.x - p.x) })
      out.set(from, list)
    }
    add(e.a, e.b, a, b)
    add(e.b, e.a, b, a)
  }
  for (const list of out.values()) list.sort((p, q) => p.angle - q.angle)

  const seen = new Set<string>()
  const faces: Face[] = []
  const key = (h: HalfEdge) => `${h.edge}:${h.from}`
  for (const [from, list] of out) {
    for (const first of list) {
      const start: HalfEdge = { edge: first.edge, from, to: first.to }
      if (seen.has(key(start))) continue
      const halfEdges: HalfEdge[] = []
      let h = start
      for (let guard = 0; guard < 100_000; guard++) {
        seen.add(key(h))
        halfEdges.push(h)
        const at = out.get(h.to)!
        const back = at.findIndex((x) => x.edge === h.edge && x.to === h.from)
        const next = at[(back - 1 + at.length) % at.length]!
        h = { edge: next.edge, from: h.to, to: next.to }
        if (key(h) === key(start)) break
      }
      const polygon = halfEdges.map((x) => nodes[x.from]!)
      faces.push({ halfEdges, polygon, area: signedArea(polygon) })
    }
  }
  return faces
}

/** Groups of nodes connected by edges (union-find), as node → group id. */
export function components(edges: readonly GraphEdge[]): Map<string, string> {
  const parent = new Map<string, string>()
  const find = (x: string): string => {
    let r = x
    while (parent.get(r) !== r) r = parent.get(r)!
    let c = x
    while (parent.get(c) !== r) {
      const n = parent.get(c)!
      parent.set(c, r)
      c = n
    }
    return r
  }
  for (const e of edges) {
    if (!parent.has(e.a)) parent.set(e.a, e.a)
    if (!parent.has(e.b)) parent.set(e.b, e.b)
    const ra = find(e.a)
    const rb = find(e.b)
    if (ra !== rb) parent.set(ra, rb)
  }
  const out = new Map<string, string>()
  for (const n of parent.keys()) out.set(n, find(n))
  return out
}
