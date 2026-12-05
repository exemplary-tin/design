import { describe, expect, it } from 'vitest'
import { rectFromPoints, segmentTouchesRect } from '../geometry/segment'
import { createProject } from '../model/project'
import type { Project } from '../model/types'
import { moveNode, moveNodes, moveWallParallel, nodesOfWalls } from './move'
import { normalize } from './normalize'
import { addWallPath } from './walls'

const opts = { levelId: 'L1', thickness: 200, height: 2400, reference: 'centre' as const, side: 'right' as const }
const pt = (x: number, y: number) => ({ x, y })

function project(points: [number, number][], closed: boolean): Project {
  const p = createProject()
  addWallPath(p, points.map(([x, y]) => pt(x, y)), closed, opts)
  normalize(p)
  return p
}

const lines = (p: Project) =>
  Object.values(p.walls)
    .map((w) => {
      const a = p.nodes[w.a]!
      const b = p.nodes[w.b]!
      return `${a.x},${a.y}->${b.x},${b.y}`
    })
    .sort()

const wallBetween = (p: Project, a: [number, number], b: [number, number]) =>
  Object.values(p.walls).find((w) => {
    const na = p.nodes[w.a]!
    const nb = p.nodes[w.b]!
    return (na.x === a[0] && na.y === a[1] && nb.x === b[0] && nb.y === b[1]) || (na.x === b[0] && na.y === b[1] && nb.x === a[0] && nb.y === a[1])
  })!

describe('moveWallParallel', () => {
  it('widens a room: the side wall moves out and the top and bottom walls stretch', () => {
    const p = project([[0, 0], [4000, 0], [4000, 3000], [0, 3000]], true)
    const right = wallBetween(p, [4000, 0], [4000, 3000])
    // The right wall runs north; its left is west, so a negative offset moves it east.
    moveWallParallel(p, right.id, -1000)
    normalize(p)
    expect(lines(p)).toEqual(['0,0->5000,0', '0,3000->0,0', '5000,0->5000,3000', '5000,3000->0,3000'])
  })

  it('keeps the angle of a slanted wall it is joined to', () => {
    // Bottom wall joined to a 45° wall at its east end.
    const p = project([[0, 0], [3000, 0], [5000, 2000]], false)
    const bottom = wallBetween(p, [0, 0], [3000, 0])
    moveWallParallel(p, bottom.id, 1000) // north
    normalize(p)
    // The east end slid up the 45° wall to (4000, 1000); the free west end moved straight up.
    expect(lines(p)).toEqual(['0,1000->4000,1000', '4000,1000->5000,2000'])
  })
})

describe('moveNodes / moveNode', () => {
  it('moves a group of walls together; walls joined to them stretch', () => {
    const p = project([[0, 0], [4000, 0], [4000, 3000]], false)
    const right = wallBetween(p, [4000, 0], [4000, 3000])
    moveNodes(p, nodesOfWalls(p, [right.id]), pt(500, 0))
    normalize(p)
    expect(lines(p)).toEqual(['0,0->4500,0', '4500,0->4500,3000'])
  })

  it('dropping a corner onto another joins them', () => {
    const p = createProject()
    addWallPath(p, [pt(0, 0), pt(3000, 0)], false, opts)
    addWallPath(p, [pt(3000, 500), pt(3000, 3000)], false, opts)
    normalize(p)
    const loose = Object.values(p.nodes).find((n) => n.y === 500)!
    moveNode(p, loose.id, pt(3001, 1))
    normalize(p)
    expect(Object.keys(p.nodes)).toHaveLength(3)
  })
})

describe('segmentTouchesRect', () => {
  const r = rectFromPoints(pt(0, 0), pt(1000, 1000))
  it('finds walls inside, crossing and outside a box', () => {
    expect(segmentTouchesRect(pt(100, 100), pt(200, 200), r)).toBe(true)
    expect(segmentTouchesRect(pt(-500, 500), pt(1500, 500), r)).toBe(true)
    expect(segmentTouchesRect(pt(-500, -500), pt(-100, 2000), r)).toBe(false)
  })
})
