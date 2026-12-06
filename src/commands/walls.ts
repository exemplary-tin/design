import { offsetPath } from '../geometry/offset'
import { lineIntersection, signedArea } from '../geometry/segment'
import { add, cross, dist, norm, scale, sub } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import { newId } from '../model/ids'
import type { Id, Project } from '../model/types'

/** Edits to walls. Each mutates a project (an Immer draft in the store); `normalize` runs afterwards. */

export type WallReference = 'centre' | 'inside'
/** Which side of the drawn line the wall body goes, for walls drawn by their inside face. */
export type WallSide = 'right' | 'left'

export interface WallPathOptions {
  levelId: Id
  thickness: number
  height: number
  /** The drawn line is the walls' centre line, or their inside face (tape-measure sizes, D-016). */
  reference: WallReference
  /** For an open path drawn by its inside face: where the wall body goes. Closed paths go outwards. */
  side: WallSide
  /** Draw invisible room dividers instead of walls. */
  separator?: boolean
  /**
   * Walls the chain starts / ends on. A wall drawn by its inside face ends on the other wall's face;
   * its centre line is stretched to that wall's centre line so the two really join (a T-junction).
   */
  joinStart?: Id | null
  joinEnd?: Id | null
}

/** The centre line of walls drawn along `points` with the given reference. */
export function centreLine(points: readonly Vec2[], closed: boolean, opts: Pick<WallPathOptions, 'thickness' | 'reference' | 'side'>): Vec2[] {
  if (opts.reference === 'centre') return points.slice()
  const half = opts.thickness / 2
  // A counter-clockwise loop has its inside on the left, so its walls go to the right, and vice versa.
  const toRight = closed ? signedArea(points) > 0 : opts.side === 'right'
  return offsetPath(points, closed, toRight ? half : -half)
}

/** Adds a chain of walls through `points` (closed: back to the first point too). */
export function addWallPath(p: Project, points: readonly Vec2[], closed: boolean, opts: WallPathOptions): Id[] {
  if (points.length < 2) return []
  const line = opts.separator ? points.slice() : centreLine(points, closed, opts)
  if (!closed && line.length >= 2) {
    const stretch = (endIdx: number, nextIdx: number, wallId: Id | null | undefined) => {
      const w = wallId ? p.walls[wallId] : undefined
      const wa = w && p.nodes[w.a]
      const wb = w && p.nodes[w.b]
      if (!w || !wa || !wb) return
      const end = line[endIdx]!
      const dir = sub(end, line[nextIdx]!)
      const hit = lineIntersection(end, dir, wa, sub(wb, wa))
      // Only a short stretch across the other wall's half thickness (and room for rounding).
      if (hit && dist(hit, end) <= w.thickness / 2 + opts.thickness / 2 + 2) line[endIdx] = hit
    }
    stretch(0, 1, opts.joinStart)
    stretch(line.length - 1, line.length - 2, opts.joinEnd)
  }
  const nodeIds = line.map((pt) => {
    const id = newId()
    p.nodes[id] = { id, levelId: opts.levelId, x: Math.round(pt.x), y: Math.round(pt.y) }
    return id
  })
  const wallIds: Id[] = []
  const count = closed ? nodeIds.length : nodeIds.length - 1
  for (let i = 0; i < count; i++) {
    const id = newId()
    p.walls[id] = {
      id,
      levelId: opts.levelId,
      a: nodeIds[i]!,
      b: nodeIds[(i + 1) % nodeIds.length]!,
      thickness: opts.separator ? 0 : opts.thickness,
      height: opts.height,
      ...(opts.separator ? { kind: 'separator' as const } : {}),
    }
    wallIds.push(id)
  }
  return wallIds
}

export function deleteWalls(p: Project, ids: readonly Id[]): void {
  for (const id of ids) delete p.walls[id]
}

/**
 * Changes a wall's length by moving its end (node b) along the wall. The walls joined at that end
 * slide with it and keep their angles (a side wall stays upright when a room gets wider), and the
 * walls beyond them stretch. A wall that continues in a straight line just stretches.
 */
export function setWallLength(p: Project, id: Id, length: number): void {
  const w = p.walls[id]
  if (!w || !(length > 0)) return
  const a = p.nodes[w.a]!
  const b = p.nodes[w.b]!
  if (dist(a, b) === 0) return
  const dir = norm(sub(b, a))
  const end = add(a, scale(dir, length))
  const delta = { x: Math.round(end.x) - b.x, y: Math.round(end.y) - b.y }
  if (delta.x === 0 && delta.y === 0) return
  const moved = new Set<Id>()
  for (const v of Object.values(p.walls)) {
    if (v.id === w.id || (v.a !== w.b && v.b !== w.b)) continue
    const otherId = v.a === w.b ? v.b : v.a
    const other = p.nodes[otherId]
    if (!other || otherId === w.a || moved.has(otherId)) continue
    const along = norm(sub(other, b))
    if (Math.abs(cross(along, dir)) < 1e-6) continue // in line with the wall: it just stretches
    other.x += delta.x
    other.y += delta.y
    moved.add(otherId)
  }
  b.x += delta.x
  b.y += delta.y
}

export function setWallProps(p: Project, ids: readonly Id[], props: { thickness?: number; height?: number }): void {
  for (const id of ids) {
    const w = p.walls[id]
    if (!w) continue
    if (props.thickness !== undefined && props.thickness > 0) w.thickness = Math.round(props.thickness)
    if (props.height !== undefined && props.height > 0) w.height = Math.round(props.height)
  }
}
