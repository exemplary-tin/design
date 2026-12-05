import { describe, expect, it } from 'vitest'
import { offsetPath } from '../geometry/offset'
import { createProject } from '../model/project'
import { normalize } from './normalize'
import { addWallPath, centreLine, setWallLength, setWallProps } from './walls'

const base = { levelId: 'L1', thickness: 200, height: 2400 }
const room = [
  { x: 0, y: 0 },
  { x: 3600, y: 0 },
  { x: 3600, y: 3000 },
  { x: 0, y: 3000 },
]

describe('offsetPath', () => {
  it('moves a counter-clockwise rectangle outwards when offset to the right', () => {
    expect(offsetPath(room, true, 100)).toEqual([
      { x: -100, y: -100 },
      { x: 3700, y: -100 },
      { x: 3700, y: 3100 },
      { x: -100, y: 3100 },
    ])
  })

  it('moves the ends of an open path straight sideways', () => {
    expect(offsetPath([{ x: 0, y: 0 }, { x: 1000, y: 0 }], false, 50)).toEqual([
      { x: 0, y: -50 },
      { x: 1000, y: -50 },
    ])
  })
})

describe('centreLine', () => {
  it('keeps a centre-line drawing as drawn', () => {
    expect(centreLine(room, true, { thickness: 200, reference: 'centre', side: 'right' })).toEqual(room)
  })

  it('puts the walls of a room drawn by its inside faces outside the drawn line, either way round', () => {
    const ccw = centreLine(room, true, { thickness: 200, reference: 'inside', side: 'right' })
    const cw = centreLine([...room].reverse(), true, { thickness: 200, reference: 'inside', side: 'right' })
    expect(ccw).toContainEqual({ x: -100, y: -100 })
    expect(cw).toContainEqual({ x: -100, y: -100 })
    expect(cw).toContainEqual({ x: 3700, y: 3100 })
  })
})

describe('wall commands', () => {
  it('draws a closed room as one chain of walls', () => {
    const p = createProject()
    const ids = addWallPath(p, room, true, { ...base, reference: 'centre', side: 'right' })
    expect(ids).toHaveLength(4)
  })

  it('changes a wall length by moving its end; the joined side wall slides and stays upright', () => {
    const p = createProject()
    addWallPath(p, room.slice(0, 3), false, { ...base, reference: 'centre', side: 'right' })
    normalize(p)
    const bottom = Object.values(p.walls).find((w) => p.nodes[w.a]!.y === 0 && p.nodes[w.b]!.y === 0)!
    setWallLength(p, bottom.id, 4200)
    normalize(p)
    expect(p.nodes[bottom.b]).toMatchObject({ x: 4200, y: 0 })
    const side = Object.values(p.walls).find((w) => w.id !== bottom.id)!
    expect(side.a).toBe(bottom.b) // still joined
    expect(p.nodes[side.b]).toMatchObject({ x: 4200, y: 3000 }) // still vertical, 3000 long
  })

  it('keeps a closed room rectangular when one wall gets longer', () => {
    const p = createProject()
    addWallPath(p, room, true, { ...base, reference: 'centre', side: 'right' })
    normalize(p)
    const bottom = Object.values(p.walls).find((w) => p.nodes[w.a]!.y === 0 && p.nodes[w.b]!.y === 0)!
    setWallLength(p, bottom.id, 4000)
    normalize(p)
    const xs = Object.values(p.nodes).map((n) => `${n.x},${n.y}`).sort()
    expect(xs).toEqual(['0,0', '0,3000', '4000,0', '4000,3000'])
  })

  it('stretches a wall that continues in a straight line', () => {
    const p = createProject()
    addWallPath(p, [{ x: 0, y: 0 }, { x: 2000, y: 0 }, { x: 5000, y: 0 }], false, { ...base, reference: 'centre', side: 'right' })
    normalize(p)
    const first = Object.values(p.walls).find((w) => p.nodes[w.a]!.x === 0)!
    setWallLength(p, first.id, 2500)
    normalize(p)
    const xs = Object.values(p.nodes).map((n) => n.x).sort((a, b) => a - b)
    expect(xs).toEqual([0, 2500, 5000])
  })

  it('sets thickness and height', () => {
    const p = createProject()
    const [id] = addWallPath(p, room.slice(0, 2), false, { ...base, reference: 'centre', side: 'right' })
    setWallProps(p, [id!], { thickness: 120, height: 2300 })
    expect(p.walls[id!]).toMatchObject({ thickness: 120, height: 2300 })
  })
})
