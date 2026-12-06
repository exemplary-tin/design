import { describe, expect, it } from 'vitest'
import { normalize } from '../commands/normalize'
import { setRoomName } from '../commands/rooms'
import { addWallPath, deleteWalls } from '../commands/walls'
import { createProject } from '../model/project'
import type { Project } from '../model/types'
import { m2ToPyeong, mm2ToM2 } from '../model/units'
import { rectangleSize, roomShapes } from './rooms'

const opts = { levelId: 'L1', thickness: 200, height: 2400, reference: 'centre' as const, side: 'right' as const }
const pts = (list: [number, number][]) => list.map(([x, y]) => ({ x, y }))

function room(w: number, h: number): Project {
  const p = createProject()
  addWallPath(p, pts([[0, 0], [w, 0], [w, h], [0, h]]), true, opts)
  normalize(p)
  return p
}

describe('rooms', () => {
  it('finds a closed room with its net (inside) and centre-line areas', () => {
    const p = room(4000, 3000)
    const [r] = roomShapes(p)
    expect(roomShapes(p)).toHaveLength(1)
    expect(r!.centreArea).toBe(4000 * 3000)
    expect(r!.netArea).toBeCloseTo(3800 * 2800, 6)
    expect(rectangleSize(r!.net)).toEqual({ width: 3800, depth: 2800 })
    expect(Object.values(p.rooms)).toHaveLength(1)
  })

  it('shows net area in m² and 평', () => {
    const [r] = roomShapes(room(4000, 3000))
    expect(mm2ToM2(r!.netArea)).toBeCloseTo(10.64, 2)
    expect(m2ToPyeong(mm2ToM2(r!.netArea))).toBeCloseTo(3.22, 2)
  })

  it('finds no room in an open chain of walls', () => {
    const p = createProject()
    addWallPath(p, pts([[0, 0], [4000, 0], [4000, 3000]]), false, opts)
    normalize(p)
    expect(roomShapes(p)).toHaveLength(0)
    expect(Object.values(p.rooms)).toHaveLength(0)
  })

  it('keeps a room name when a partition splits the room, on the side where the label was', () => {
    const p = room(6000, 3000)
    const id = Object.keys(p.rooms)[0]!
    setRoomName(p, id, 'Study')
    addWallPath(p, pts([[4500, 0], [4500, 3000]]), false, opts)
    normalize(p)
    const rooms = Object.values(p.rooms)
    expect(rooms).toHaveLength(2)
    expect(rooms.filter((r) => r.name === 'Study')).toHaveLength(1)
    expect(p.rooms[id]?.name).toBe('Study')
  })

  it('keeps the larger room name when two rooms merge', () => {
    const p = room(6000, 3000)
    addWallPath(p, pts([[4500, 0], [4500, 3000]]), false, opts)
    normalize(p)
    const [big, small] = Object.values(p.rooms).sort((a, b) => b.area - a.area)
    setRoomName(p, big!.id, 'Living room')
    setRoomName(p, small!.id, 'Closet')
    const partition = Object.values(p.walls).find((w) => p.nodes[w.a]!.x === 4500 && p.nodes[w.b]!.x === 4500)!
    deleteWalls(p, [partition.id])
    normalize(p)
    expect(Object.values(p.rooms).map((r) => r.name)).toEqual(['Living room'])
  })

  it('takes a free-standing wall inside a room off its area', () => {
    const p = room(6000, 4000)
    addWallPath(p, pts([[2000, 2000], [4000, 2000]]), false, opts)
    normalize(p)
    const [r] = roomShapes(p)
    expect(roomShapes(p)).toHaveLength(1)
    expect(r!.netArea).toBeCloseTo(5800 * 3800 - 2000 * 200, 6) // the free wall has square ends at its endpoints
  })

  it('splits an open-plan room with a room divider but keeps the floor area whole', () => {
    const p = room(6000, 3000)
    addWallPath(p, pts([[3000, 0], [3000, 3000]]), false, { ...opts, separator: true })
    normalize(p)
    const shapes = roomShapes(p)
    expect(shapes).toHaveLength(2)
    const total = shapes.reduce((s, r) => s + r.netArea, 0)
    expect(total).toBeCloseTo(5800 * 2800, 6)
  })
})
