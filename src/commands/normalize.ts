import { closestOnSegment, segmentIntersection } from '../geometry/segment'
import { dist } from '../geometry/vec'
import { newId } from '../model/ids'
import type { Id, Project, Wall } from '../model/types'
import { syncFurniture } from './furniture'
import { openingPositions, reattachOpenings } from './openings'
import { syncRooms } from './rooms'

/**
 * Keeps the wall graph valid. Runs at the end of every committed edit (never during a drag), on the
 * project itself or on an Immer draft of it:
 *  1. node positions become whole millimetres;
 *  2. nodes closer than MERGE_TOL merge into one;
 *  3. walls that cross get a shared node where they cross, and are split there;
 *  4. a wall with another wall's end lying on it (a T-junction) is split at that end;
 *  5. zero-length walls, duplicate walls and nodes without walls are removed;
 *  6. doors and windows go back onto the wall piece under them (or are removed with their wall);
 *  7. rooms are matched to the walls' enclosed faces (names survive, see `syncRooms`; pass the project
 *     as it was before the edit so a moved room keeps its name);
 *  8. furniture in whole millimetres, and what sits on a piece kept on its top (`syncFurniture`).
 * Collinear walls are never merged automatically: that would surprise and would lose ids.
 */
export const MERGE_TOL = 2

const MAX_PASSES = 10_000

export function normalize(p: Project, before?: Project): void {
  const openingsBefore = openingPositions(p)
  for (const n of Object.values(p.nodes)) {
    n.x = Math.round(n.x)
    n.y = Math.round(n.y)
  }
  mergeCloseNodes(p)
  dropDegenerateWalls(p)
  splitCrossings(p)
  splitTJunctions(p)
  dropDegenerateWalls(p)
  dropOrphanNodes(p)
  reattachOpenings(p, openingsBefore)
  syncRooms(p, before)
  syncFurniture(p)
}

function mergeCloseNodes(p: Project): void {
  const ids = Object.keys(p.nodes)
  const replace = new Map<Id, Id>()
  for (let i = 0; i < ids.length; i++) {
    const a = p.nodes[ids[i]!]
    if (!a || replace.has(a.id)) continue
    for (let j = i + 1; j < ids.length; j++) {
      const b = p.nodes[ids[j]!]
      if (!b || replace.has(b.id) || b.levelId !== a.levelId) continue
      if (dist(a, b) <= MERGE_TOL) replace.set(b.id, a.id)
    }
  }
  if (replace.size === 0) return
  for (const w of Object.values(p.walls)) {
    w.a = replace.get(w.a) ?? w.a
    w.b = replace.get(w.b) ?? w.b
  }
  for (const id of replace.keys()) delete p.nodes[id]
}

function dropDegenerateWalls(p: Project): void {
  const seen = new Set<string>()
  for (const w of Object.values(p.walls)) {
    const key = w.a < w.b ? `${w.a}|${w.b}` : `${w.b}|${w.a}`
    if (w.a === w.b || !p.nodes[w.a] || !p.nodes[w.b] || seen.has(key)) {
      delete p.walls[w.id]
      continue
    }
    seen.add(key)
  }
}

function dropOrphanNodes(p: Project): void {
  const used = new Set<Id>()
  for (const w of Object.values(p.walls)) {
    used.add(w.a)
    used.add(w.b)
  }
  for (const id of Object.keys(p.nodes)) if (!used.has(id)) delete p.nodes[id]
}

/** Split `wall` at node `at`: the wall keeps its id up to the node; a new wall continues from it. */
function splitWall(p: Project, wall: Wall, at: Id): void {
  const rest: Wall = { ...wall, id: newId(), a: at, b: wall.b }
  wall.b = at
  p.walls[rest.id] = rest
}

function splitCrossings(p: Project): void {
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const hit = findCrossing(p)
    if (!hit) return
    const { w1, w2, x, y } = hit
    const id = newId()
    p.nodes[id] = { id, levelId: w1.levelId, x, y }
    splitWall(p, w1, id)
    splitWall(p, w2, id)
  }
}

function findCrossing(p: Project): { w1: Wall; w2: Wall; x: number; y: number } | null {
  const walls = Object.values(p.walls)
  for (let i = 0; i < walls.length; i++) {
    const w1 = walls[i]!
    const a1 = p.nodes[w1.a]!
    const a2 = p.nodes[w1.b]!
    for (let j = i + 1; j < walls.length; j++) {
      const w2 = walls[j]!
      if (w2.levelId !== w1.levelId) continue
      if (w2.a === w1.a || w2.a === w1.b || w2.b === w1.a || w2.b === w1.b) continue
      const hit = segmentIntersection(a1, a2, p.nodes[w2.a]!, p.nodes[w2.b]!)
      if (!hit) continue
      const x = Math.round(hit.point.x)
      const y = Math.round(hit.point.y)
      // Only a crossing well inside both walls: ends touching a wall are T-junctions (handled next).
      const inside = (s: { x: number; y: number }, e: { x: number; y: number }) =>
        dist({ x, y }, s) > MERGE_TOL && dist({ x, y }, e) > MERGE_TOL
      if (inside(a1, a2) && inside(p.nodes[w2.a]!, p.nodes[w2.b]!)) return { w1, w2, x, y }
    }
  }
  return null
}

function splitTJunctions(p: Project): void {
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const hit = findTJunction(p)
    if (!hit) return
    splitWall(p, hit.wall, hit.node)
  }
}

function findTJunction(p: Project): { wall: Wall; node: Id } | null {
  const nodes = Object.values(p.nodes)
  for (const wall of Object.values(p.walls)) {
    const a = p.nodes[wall.a]!
    const b = p.nodes[wall.b]!
    for (const n of nodes) {
      if (n.id === wall.a || n.id === wall.b || n.levelId !== wall.levelId) continue
      const c = closestOnSegment(n, a, b)
      if (c.dist <= MERGE_TOL && dist(n, a) > MERGE_TOL && dist(n, b) > MERGE_TOL) return { wall, node: n.id }
    }
  }
  return null
}
