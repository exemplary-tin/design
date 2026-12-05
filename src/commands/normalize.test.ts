import { describe, expect, it } from 'vitest'
import { createProject } from '../model/project'
import type { Project } from '../model/types'
import { normalize } from './normalize'
import { addWallPath } from './walls'

const opts = { levelId: 'L1', thickness: 200, height: 2400, reference: 'centre' as const, side: 'right' as const }

function withWalls(...paths: { pts: [number, number][]; closed?: boolean }[]): Project {
  const p = createProject()
  for (const { pts, closed } of paths) {
    addWallPath(p, pts.map(([x, y]) => ({ x, y })), closed ?? false, opts)
    normalize(p)
  }
  return p
}

const counts = (p: Project) => ({ nodes: Object.keys(p.nodes).length, walls: Object.keys(p.walls).length })

describe('normalize', () => {
  it('shares the corners of a closed room', () => {
    const p = withWalls({ pts: [[0, 0], [4000, 0], [4000, 3000], [0, 3000]], closed: true })
    expect(counts(p)).toEqual({ nodes: 4, walls: 4 })
  })

  it('merges a wall end drawn onto an existing corner', () => {
    const p = withWalls({ pts: [[0, 0], [4000, 0]] }, { pts: [[4001, 1], [4000, 3000]] })
    expect(counts(p)).toEqual({ nodes: 3, walls: 2 })
  })

  it('splits a wall where a new wall ends on it (T-junction)', () => {
    const p = withWalls({ pts: [[0, 0], [4000, 0]] }, { pts: [[2000, 0], [2000, 3000]] })
    expect(counts(p)).toEqual({ nodes: 4, walls: 3 })
  })

  it('splits two crossing walls at a shared node', () => {
    const p = withWalls({ pts: [[0, 0], [4000, 0]] }, { pts: [[2000, -1000], [2000, 1000]] })
    expect(counts(p)).toEqual({ nodes: 5, walls: 4 })
    expect(Object.values(p.nodes)).toContainEqual(expect.objectContaining({ x: 2000, y: 0 }))
  })

  it('divides a room in two with a partition from wall to wall', () => {
    const p = withWalls(
      { pts: [[0, 0], [4000, 0], [4000, 3000], [0, 3000]], closed: true },
      { pts: [[2500, 0], [2500, 3000]] },
    )
    expect(counts(p)).toEqual({ nodes: 6, walls: 7 })
  })

  it('removes an overlapping duplicate along the same line', () => {
    const p = withWalls({ pts: [[0, 0], [4000, 0]] }, { pts: [[1000, 0], [3000, 0]] })
    expect(counts(p)).toEqual({ nodes: 4, walls: 3 })
  })

  it('rounds positions to whole millimetres and drops zero-length walls', () => {
    const p = withWalls({ pts: [[0.4, 0.4], [0.6, 0.2], [1000.3, 0]] })
    expect(counts(p)).toEqual({ nodes: 2, walls: 1 })
    for (const n of Object.values(p.nodes)) {
      expect(Number.isInteger(n.x)).toBe(true)
      expect(Number.isInteger(n.y)).toBe(true)
    }
  })

  it('removes nodes left without walls', () => {
    const p = withWalls({ pts: [[0, 0], [4000, 0]] })
    for (const id of Object.keys(p.walls)) delete p.walls[id]
    normalize(p)
    expect(counts(p)).toEqual({ nodes: 0, walls: 0 })
  })
})
