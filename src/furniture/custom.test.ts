import { describe, expect, it } from 'vitest'
import { rectOutline } from '../geometry/outline'
import type { Outline } from '../model/types'
import { cornerLegs, customParts } from './custom'
import type { CustomSpec } from './custom'

/** Custom pieces (D-039) saved in a project still build from their outlines. */

const piece = (shape: Outline, width: number, depth: number, kind: string, height = 740): CustomSpec => ({ width, depth, height, options: { kind }, shape })

describe('a custom piece (D-039)', () => {
  it('a top on legs stands on four legs 30 mm in from its corners', () => {
    const f = piece(rectOutline(1400, 700), 1400, 700, 'legs')
    const legs = cornerLegs(f.shape!)
    expect(legs).toHaveLength(4)
    for (const l of legs) {
      expect(Math.min(l.at.x, f.width - l.at.x)).toBeCloseTo(55, 6)
      expect(Math.min(l.at.y, f.depth - l.at.y)).toBeCloseTo(55, 6)
    }
    const parts = customParts(f)
    expect(parts.filter((p) => p.role === 'leg')).toHaveLength(4)
    const top = parts.find((p) => p.role === 'top')!
    expect(top.z1 - top.z0).toBe(25)
    expect(top.z1).toBe(740)
  })

  it('a round top gets four legs on its diagonals; an L gets one under each outer corner', () => {
    const circle: Outline = {
      points: [
        { x: 500, y: 0 },
        { x: 500, y: 1000 },
      ],
      bulge: [500, 500],
    }
    expect(cornerLegs(circle)).toHaveLength(4)
    const l: Outline = {
      points: [
        { x: 0, y: 0 },
        { x: 1600, y: 0 },
        { x: 1600, y: 600 },
        { x: 600, y: 600 },
        { x: 600, y: 1500 },
        { x: 0, y: 1500 },
      ],
      bulge: [0, 0, 0, 0, 0, 0],
    }
    expect(cornerLegs(l)).toHaveLength(5)
  })

  it('a block is one solid body; a slab is one board', () => {
    const block = customParts(piece(rectOutline(1400, 700), 1400, 700, 'block'))
    expect(block.map((p) => p.role)).toEqual(['body'])
    const slab = customParts(piece(rectOutline(1400, 300), 1400, 300, 'slab', 25))
    expect(slab.map((p) => p.role)).toEqual(['board'])
    expect(slab[0]!.z1).toBe(25)
  })

  it('a piece without an outline is its box', () => {
    const parts = customParts({ width: 800, depth: 400, height: 740, options: {} })
    expect(parts.filter((p) => p.role === 'leg')).toHaveLength(4)
  })
})
