import { computeWallGeometry } from '../geometry/walls/joins'
import type { WallGeometry } from '../geometry/walls/joins'
import type { Id, Project } from '../model/types'

/**
 * Geometry derived from the model, computed once per project version. The store replaces the project
 * object on every change (Immer), so the object itself is the cache key.
 */
const wallCache = new WeakMap<Project, Map<Id, WallGeometry>>()

export function wallGeometry(p: Project): Map<Id, WallGeometry> {
  let g = wallCache.get(p)
  if (!g) {
    g = computeWallGeometry(p.nodes, p.walls)
    wallCache.set(p, g)
  }
  return g
}

const separatorCache = new WeakMap<Project, { id: Id; a: { x: number; y: number }; b: { x: number; y: number } }[]>()

/** Room dividers as plain lines. */
export function separatorLines(p: Project) {
  let s = separatorCache.get(p)
  if (!s) {
    s = Object.values(p.walls)
      .filter((w) => w.kind === 'separator' && p.nodes[w.a] && p.nodes[w.b])
      .map((w) => ({ id: w.id, a: { x: p.nodes[w.a]!.x, y: p.nodes[w.a]!.y }, b: { x: p.nodes[w.b]!.x, y: p.nodes[w.b]!.y } }))
    separatorCache.set(p, s)
  }
  return s
}
