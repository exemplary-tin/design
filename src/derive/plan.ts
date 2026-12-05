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
