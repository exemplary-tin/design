import { closestOnSegment, segmentIntersection } from './segment'
import { add, dist, dot, norm, scale, sub } from './vec'
import type { Vec2 } from './vec'

/**
 * Where a pointer position lands when drawing (D-020).
 *
 * Always, even with Snap off: the chain's own start point (to close a room), then existing corners,
 * then existing walls — so walls that end close to each other really join.
 * With Snap on, and drawing from a previous corner: the direction locks to 0/45/90° when within
 * ANGLE_TOL; along a locked horizontal or vertical line the point lines up with other corners; the
 * length rounds to LENGTH_STEP. With Snap on and no previous corner: the point goes to the grid.
 */
export const ANGLE_STEP_DEG = 45
export const ANGLE_TOL_DEG = 8
export const LENGTH_STEP = 10

export type SnapKind = 'start' | 'node' | 'wall' | 'align' | 'angle' | 'length' | 'grid' | 'free'

export interface SnapTarget {
  id: string
  p: Vec2
}

export interface SnapWall {
  id: string
  a: Vec2
  b: Vec2
}

export interface SnapInput {
  raw: Vec2
  /** The corner being drawn from, if any. */
  from: Vec2 | null
  /** The chain's first corner: landing on it closes the room. */
  start: Vec2 | null
  /** Corners that can be snapped to (existing nodes and the chain's own corners). */
  nodes: readonly SnapTarget[]
  walls: readonly SnapWall[]
  snapOn: boolean
  /** Snap distance in plan mm (a screen distance divided by the zoom). */
  tol: number
  /** Grid step in mm for a first corner. */
  gridStep: number
}

export interface SnapResult {
  p: Vec2
  kind: SnapKind
  /** The node or wall snapped to. */
  ref?: string
  /** Direction from `from`, when the angle is locked. */
  dir?: Vec2
  /** The corner this point lines up with (for drawing a guide line). */
  alignedWith?: Vec2
}

export function snapPoint(input: SnapInput): SnapResult {
  const { raw, from, start, nodes, walls, snapOn, tol, gridStep } = input

  if (start && from && dist(raw, start) <= tol) return { p: start, kind: 'start' }

  let best: SnapTarget | null = null
  for (const n of nodes) {
    const d = dist(raw, n.p)
    if (d <= tol && (!best || d < dist(raw, best.p))) best = n
  }
  if (best) return { p: best.p, kind: 'node', ref: best.id }

  const locked = snapOn && from ? lockedDirection(from, raw) : null

  let nearWall: { wall: SnapWall; point: Vec2; d: number } | null = null
  for (const w of walls) {
    const c = closestOnSegment(raw, w.a, w.b)
    if (c.dist <= tol && (!nearWall || c.dist < nearWall.d)) nearWall = { wall: w, point: c.point, d: c.dist }
  }
  if (nearWall) {
    if (from && locked) {
      // Keep the locked angle and land exactly where that line meets the wall.
      const far = add(from, scale(locked, dist(from, raw) + tol * 4))
      const hit = segmentIntersection(from, far, nearWall.wall.a, nearWall.wall.b)
      if (hit && dist(hit.point, raw) <= tol * 1.5) {
        return { p: hit.point, kind: 'wall', ref: nearWall.wall.id, dir: locked }
      }
    }
    return { p: nearWall.point, kind: 'wall', ref: nearWall.wall.id }
  }

  if (!snapOn) return { p: { x: Math.round(raw.x), y: Math.round(raw.y) }, kind: 'free' }

  if (!from) {
    const step = Math.max(LENGTH_STEP, gridStep)
    return { p: { x: Math.round(raw.x / step) * step, y: Math.round(raw.y / step) * step }, kind: 'grid' }
  }

  if (locked) {
    const along = Math.max(0, dot(sub(raw, from), locked))
    const aligned = alignAlong(from, locked, along, [...(start ? [start] : []), ...nodes.map((n) => n.p)], tol)
    if (aligned) return { p: aligned.p, kind: 'align', dir: locked, alignedWith: aligned.with }
    const length = Math.round(along / LENGTH_STEP) * LENGTH_STEP
    return { p: add(from, scale(locked, length)), kind: 'angle', dir: locked }
  }

  const d = norm(sub(raw, from))
  const length = Math.round(dist(raw, from) / LENGTH_STEP) * LENGTH_STEP
  return { p: add(from, scale(d, length)), kind: 'length' }
}

/** The 0/45/90°… direction nearest to from → raw, if within ANGLE_TOL; else null. */
export function lockedDirection(from: Vec2, raw: Vec2): Vec2 | null {
  if (dist(from, raw) < 1e-9) return null
  const angle = (Math.atan2(raw.y - from.y, raw.x - from.x) * 180) / Math.PI
  const snapped = Math.round(angle / ANGLE_STEP_DEG) * ANGLE_STEP_DEG
  if (Math.abs(angle - snapped) > ANGLE_TOL_DEG) return null
  const r = (snapped * Math.PI) / 180
  // Exact axes, so horizontal and vertical walls stay exactly level.
  return { x: Math.round(Math.cos(r) * 1e12) / 1e12, y: Math.round(Math.sin(r) * 1e12) / 1e12 }
}

/**
 * On a horizontal or vertical locked line, the point level with another corner (same x, or same y)
 * when it is within tol of the pointer's position along the line.
 */
function alignAlong(from: Vec2, dir: Vec2, along: number, refs: readonly Vec2[], tol: number): { p: Vec2; with: Vec2 } | null {
  const horizontal = dir.y === 0
  const vertical = dir.x === 0
  if (!horizontal && !vertical) return null
  let best: { p: Vec2; with: Vec2; off: number } | null = null
  for (const q of refs) {
    const t = horizontal ? (q.x - from.x) * dir.x : (q.y - from.y) * dir.y
    if (t <= 0) continue
    const off = Math.abs(t - along)
    if (off <= tol && (!best || off < best.off)) best = { p: add(from, scale(dir, t)), with: q, off }
  }
  return best ? { p: best.p, with: best.with } : null
}

/** Parses a typed length: "3600" is mm, "3.6m" is metres. Returns mm, or null. */
export function parseLength(text: string): number | null {
  const t = text.trim().toLowerCase().replace(/,/g, '')
  const m = /^(\d+(?:\.\d*)?|\.\d+)\s*(mm|m)?$/.exec(t)
  if (!m) return null
  const v = Number(m[1]) * (m[2] === 'm' ? 1000 : 1)
  return v > 0 ? Math.round(v) : null
}
