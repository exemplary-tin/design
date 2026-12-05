import { describe, expect, it } from 'vitest'
import type { Wall, WallNode } from '../../model/types'
import { signedArea } from '../segment'
import { dist } from '../vec'
import { computeWallGeometry } from './joins'

function graph(points: Record<string, [number, number]>, walls: [string, string, number][]) {
  const nodes: Record<string, WallNode> = {}
  for (const [id, [x, y]] of Object.entries(points)) nodes[id] = { id, levelId: 'L1', x, y }
  const ws: Record<string, Wall> = {}
  walls.forEach(([a, b, thickness], i) => {
    ws[`w${i}`] = { id: `w${i}`, levelId: 'L1', a, b, thickness, height: 2400 }
  })
  return computeWallGeometry(nodes, ws)
}

/** Total area of all wall outlines; equals the area they cover when they neither overlap nor leave gaps. */
const totalArea = (g: ReturnType<typeof graph>) => [...g.values()].reduce((s, w) => s + signedArea(w.polygon), 0)

describe('computeWallGeometry', () => {
  it('gives a free-standing wall square ends', () => {
    const g = graph({ a: [0, 0], b: [3000, 0] }, [['a', 'b', 200]])
    const w = g.get('w0')!
    expect(w.polygon).toEqual([
      { x: 0, y: -100 },
      { x: 3000, y: -100 },
      { x: 3000, y: 100 },
      { x: 0, y: 100 },
    ])
    expect(signedArea(w.polygon)).toBe(3000 * 200) // counter-clockwise
  })

  it('mitres an L-corner: outer corner and inner corner meet exactly', () => {
    const g = graph({ o: [0, 0], e: [3000, 0], n: [0, 2000] }, [['o', 'e', 200], ['o', 'n', 200]])
    const east = g.get('w0')!.polygon
    const north = g.get('w1')!.polygon
    expect(east).toContainEqual({ x: -100, y: -100 })
    expect(east).toContainEqual({ x: 100, y: 100 })
    expect(north).toContainEqual({ x: -100, y: -100 })
    expect(north).toContainEqual({ x: 100, y: 100 })
    // Covered area: both bars plus the outer corner square, counted once.
    expect(totalArea(g)).toBeCloseTo(3000 * 200 + 2000 * 200, 6)
  })

  it('fills a T-junction without gaps or overlaps', () => {
    const L = 2000
    const g = graph({ c: [0, 0], e: [L, 0], w: [-L, 0], n: [0, L] }, [['c', 'e', 200], ['c', 'w', 200], ['c', 'n', 200]])
    // A 2L × 200 bar plus the stem from the bar's face up to its end.
    expect(totalArea(g)).toBeCloseTo(2 * L * 200 + 200 * (L - 100), 6)
  })

  it('fills a four-way cross', () => {
    const L = 1500
    const g = graph(
      { c: [0, 0], e: [L, 0], w: [-L, 0], n: [0, L], s: [0, -L] },
      [['c', 'e', 100], ['c', 'w', 100], ['c', 'n', 100], ['c', 's', 100]],
    )
    expect(totalArea(g)).toBeCloseTo(2 * L * 100 + 2 * (L - 50) * 100, 6)
  })

  it('joins an L-corner of different thicknesses at the faces', () => {
    const g = graph({ o: [0, 0], e: [3000, 0], n: [0, 2000] }, [['o', 'e', 200], ['o', 'n', 100]])
    expect(g.get('w0')!.polygon).toContainEqual({ x: -50, y: -100 }) // outer corner
    expect(g.get('w0')!.polygon).toContainEqual({ x: 50, y: 100 }) // inner corner
    // The thick wall reaches 50 mm past the corner to meet the thin wall's outer face; the thin wall starts at its face.
    expect(totalArea(g)).toBeCloseTo((3000 + 50) * 200 + (2000 - 100) * 100, 6)
  })

  it('steps between a thick and a thin wall in a straight line', () => {
    const g = graph({ w: [-2000, 0], c: [0, 0], e: [2000, 0] }, [['w', 'c', 200], ['c', 'e', 100]])
    expect(totalArea(g)).toBeCloseTo(2000 * 200 + 2000 * 100, 6)
  })

  it('bevels a very sharp angle instead of shooting the mitre far away', () => {
    const angle = (5 * Math.PI) / 180
    const g = graph(
      { o: [0, 0], a: [3000, 0], b: [Math.round(3000 * Math.cos(angle)), Math.round(3000 * Math.sin(angle))] },
      [['o', 'a', 200], ['o', 'b', 200]],
    )
    for (const w of g.values()) for (const p of w.polygon) expect(dist(p, { x: 0, y: 0 }) <= 3100).toBe(true)
  })

  it('reports length and direction', () => {
    const w = graph({ a: [0, 0], b: [3000, 4000] }, [['a', 'b', 100]]).get('w0')!
    expect(w.length).toBe(5000)
    expect(w.dir.x).toBeCloseTo(0.6, 12)
    expect(w.dir.y).toBeCloseTo(0.8, 12)
  })
})
