import { isShown } from '../commands/layers'
import { wallGeometry } from '../derive/plan'
import { pointInPolygon } from '../geometry/segment'
import { add, dot, perpLeft, scale, sub } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import type { Furniture, Id, Project } from '../model/types'
import { entryOf } from './catalogue'
import { pieceSymbol } from './symbol'

/**
 * Placing furniture (D-040): within about 150 mm of a wall a piece turns its back to the wall and sits
 * flush; near a corner it also slides flush against the side wall. Small things dropped on a piece with
 * a top sit on it.
 */

/** How close (mm) a piece's back has to come to a wall to snap flush against it. */
export const WALL_REACH = 150

/** A wall face: the line, and the way it looks (away from the wall, into the room on that side). */
export interface Face {
  a: Vec2
  b: Vec2
  out: Vec2
}

/** Both faces of every solid wall (none while the walls layer is hidden, D-032). */
export function wallFaces(p: Project): Face[] {
  if (!isShown(p, 'walls')) return []
  const faces: Face[] = []
  for (const g of wallGeometry(p).values()) {
    if (g.thickness <= 0) continue
    const n = perpLeft(g.dir)
    const h = g.thickness / 2
    for (const side of [1, -1]) {
      const out = scale(n, side)
      faces.push({ a: add(g.a, scale(out, h)), b: add(g.b, scale(out, h)), out })
    }
  }
  return faces
}

export interface Pose {
  x: number
  y: number
  rotation: number
}

/** The rotation that turns a piece's back towards a face looking `out` (its back, frame +y, along -out). */
export function backTo(out: Vec2): number {
  const deg = (Math.atan2(out.x, -out.y) * 180) / Math.PI
  return normalizeAngle(deg)
}

export function normalizeAngle(deg: number): number {
  const r = Math.round((((deg % 360) + 360) % 360) * 1000) / 1000
  return r === 360 ? 0 : r
}

/**
 * Where a piece of this size wants to be with its centre near `at`: flush against the nearest wall
 * face its back comes within `reach` of (turned to it), and flush against a corner's side wall too.
 * Null when no wall is near.
 */
export function wallSnap(faces: readonly Face[], size: { width: number; depth: number }, at: Vec2, reach = WALL_REACH): Pose | null {
  let best: { face: Face; along: number; u: Vec2; dev: number } | null = null
  for (const face of faces) {
    const ab = sub(face.b, face.a)
    const L = Math.hypot(ab.x, ab.y)
    if (L < 1) continue
    const u = scale(ab, 1 / L)
    const rel = sub(at, face.a)
    const along = dot(rel, u)
    if (along < 0 || along > L) continue
    const dev = Math.abs(dot(rel, face.out) - size.depth / 2)
    if (dev <= reach && (!best || dev < best.dev)) best = { face, along, u, dev }
  }
  if (!best) return null
  const { face, u } = best
  let centre = add(add(face.a, scale(u, best.along)), scale(face.out, size.depth / 2))

  // A corner: a face square to this one (looking along the back wall) that the piece's side comes
  // within reach of, beside the piece.
  let side: { move: Vec2; dev: number } | null = null
  for (const f2 of faces) {
    if (f2 === face || Math.abs(dot(f2.out, u)) < 0.999) continue
    const ab = sub(f2.b, f2.a)
    const L = Math.hypot(ab.x, ab.y)
    if (L < 1) continue
    const rel = sub(centre, f2.a)
    const along = dot(rel, scale(ab, 1 / L))
    if (along < -size.depth / 2 || along > L + size.depth / 2) continue
    const s = dot(rel, f2.out)
    const dev = Math.abs(s - size.width / 2)
    if (dev <= reach && (!side || dev < side.dev)) side = { move: scale(f2.out, size.width / 2 - s), dev }
  }
  if (side) centre = add(centre, side.move)
  return { x: centre.x, y: centre.y, rotation: backTo(face.out) }
}

/**
 * The topmost piece with a top (D-040) that a small piece at `at` would sit on, passing over `skip`
 * (the piece itself, or what moves with it). Only pieces on a shown furniture layer count.
 */
export function supportAt(p: Project, at: Vec2, skip: ReadonlySet<Id>): Furniture | null {
  let best: Furniture | null = null
  for (const f of Object.values(p.furniture)) {
    if (skip.has(f.id) || !entryOf(f.type).surface) continue
    const s = pieceSymbol(f)
    if (!s.surface.some((o) => pointInPolygon(at, o))) continue
    if (!best || s.top > pieceSymbol(best).top) best = f
  }
  return best
}
