import { describe, expect, it } from 'vitest'
import { createProject } from '../model/project'
import type { Project } from '../model/types'
import { moveWallParallel } from './move'
import { normalize } from './normalize'
import { addOpening, clampOffset } from './openings'
import { addWallPath, deleteWalls, setWallLength } from './walls'

const opts = { levelId: 'L1', thickness: 200, height: 2400, reference: 'centre' as const, side: 'right' as const }
const pts = (list: [number, number][]) => list.map(([x, y]) => ({ x, y }))

function wallWithDoor(): { p: Project; wall: string; door: string } {
  const p = createProject()
  addWallPath(p, pts([[0, 0], [6000, 0]]), false, opts)
  normalize(p)
  const wall = Object.keys(p.walls)[0]!
  const door = addOpening(p, { wallId: wall, kind: 'door', offset: 4500, width: 900, height: 2100, sill: 0, side: 1, hinge: 'a' })
  normalize(p)
  return { p, wall, door }
}

describe('openings', () => {
  it('moves to the right wall piece when its wall is split', () => {
    const { p, door } = wallWithDoor()
    addWallPath(p, pts([[3000, 0], [3000, 3000]]), false, opts)
    normalize(p)
    const o = p.openings[door]!
    const w = p.walls[o.wallId]!
    expect(p.nodes[w.a]!.x).toBe(3000) // the east piece
    expect(o.offset).toBe(1500)
  })

  it('stays on its wall when the wall is shortened past it', () => {
    const { p, wall, door } = wallWithDoor()
    setWallLength(p, wall, 4000)
    normalize(p)
    expect(p.openings[door]).toBeDefined()
    expect(p.openings[door]!.offset).toBe(4000 - 450)
  })

  it('moves with its wall', () => {
    const { p, wall, door } = wallWithDoor()
    moveWallParallel(p, wall, 1000)
    normalize(p)
    expect(p.openings[door]!.wallId).toBe(wall)
    expect(p.openings[door]!.offset).toBe(4500)
  })

  it('is removed with its wall', () => {
    const { p, wall, door } = wallWithDoor()
    deleteWalls(p, [wall])
    normalize(p)
    expect(p.openings[door]).toBeUndefined()
  })

  it('keeps clear of the walls joined at the ends', () => {
    const p = createProject()
    addWallPath(p, pts([[0, 0], [3000, 0], [3000, 2000]]), false, opts)
    normalize(p)
    const bottom = Object.values(p.walls).find((w) => p.nodes[w.a]!.y === 0 && p.nodes[w.b]!.y === 0)!
    // The side wall's face is 100 mm in from the corner: a 900 door can't sit closer than 450 + 100 to it.
    expect(clampOffset(p, bottom.id, 2900, 900)).toBe(3000 - 100 - 450)
  })
})
