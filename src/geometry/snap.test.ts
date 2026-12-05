import { describe, expect, it } from 'vitest'
import { lockedDirection, parseLength, snapPoint } from './snap'
import type { SnapInput } from './snap'

const base: SnapInput = {
  raw: { x: 0, y: 0 },
  from: null,
  start: null,
  nodes: [],
  walls: [],
  snapOn: true,
  tol: 60,
  gridStep: 100,
}

describe('snapPoint', () => {
  it('puts a first corner on the grid', () => {
    expect(snapPoint({ ...base, raw: { x: 1234, y: 567 } })).toMatchObject({ p: { x: 1200, y: 600 }, kind: 'grid' })
  })

  it('locks a nearly horizontal wall to horizontal and rounds its length to 10 mm', () => {
    const r = snapPoint({ ...base, from: { x: 0, y: 0 }, raw: { x: 3604, y: 180 } })
    expect(r.kind).toBe('angle')
    expect(r.p).toEqual({ x: 3600, y: 0 })
  })

  it('locks to 45°', () => {
    const r = snapPoint({ ...base, from: { x: 0, y: 0 }, raw: { x: 1000, y: 1080 } })
    expect(r.kind).toBe('angle')
    expect(r.p.x).toBeCloseTo(r.p.y, 9)
  })

  it('leaves other angles free but still rounds the length', () => {
    const r = snapPoint({ ...base, from: { x: 0, y: 0 }, raw: { x: 3000, y: 1000 } })
    expect(r.kind).toBe('length')
    expect(Math.hypot(r.p.x, r.p.y)).toBeCloseTo(3160, 6)
  })

  it('closes the room on the first corner', () => {
    const r = snapPoint({ ...base, from: { x: 0, y: 3000 }, start: { x: 0, y: 0 }, raw: { x: 30, y: -20 } })
    expect(r).toMatchObject({ p: { x: 0, y: 0 }, kind: 'start' })
  })

  it('joins an existing corner, even with Snap off', () => {
    const r = snapPoint({ ...base, snapOn: false, nodes: [{ id: 'n1', p: { x: 4000, y: 0 } }], raw: { x: 4030, y: 25 } })
    expect(r).toMatchObject({ p: { x: 4000, y: 0 }, kind: 'node', ref: 'n1' })
  })

  it('lands on an existing wall, even with Snap off', () => {
    const r = snapPoint({
      ...base,
      snapOn: false,
      walls: [{ id: 'w1', a: { x: 0, y: 0 }, b: { x: 4000, y: 0 } }],
      raw: { x: 1500, y: 40 },
    })
    expect(r).toMatchObject({ p: { x: 1500, y: 0 }, kind: 'wall', ref: 'w1' })
  })

  it('keeps a locked right angle when landing on a wall', () => {
    const r = snapPoint({
      ...base,
      from: { x: 2000, y: 3000 },
      walls: [{ id: 'w1', a: { x: 0, y: 0 }, b: { x: 4000, y: 0 } }],
      raw: { x: 2040, y: 30 },
    })
    expect(r.kind).toBe('wall')
    expect(r.p.x).toBeCloseTo(2000, 9)
    expect(r.p.y).toBeCloseTo(0, 9)
  })

  it('lines up with the first corner to finish a rectangle', () => {
    // Drawing the third side westwards: stop exactly above the start corner.
    const r = snapPoint({ ...base, from: { x: 4000, y: 3000 }, start: { x: 0, y: 0 }, raw: { x: 40, y: 3010 } })
    expect(r).toMatchObject({ p: { x: 0, y: 3000 }, kind: 'align', alignedWith: { x: 0, y: 0 } })
  })

  it('with Snap off, only rounds to whole millimetres', () => {
    const r = snapPoint({ ...base, snapOn: false, from: { x: 0, y: 0 }, raw: { x: 3604.4, y: 180.6 } })
    expect(r).toMatchObject({ p: { x: 3604, y: 181 }, kind: 'free' })
  })
})

describe('lockedDirection', () => {
  it('returns exact axis directions', () => {
    expect(lockedDirection({ x: 0, y: 0 }, { x: -50, y: 1000 })).toEqual({ x: 0, y: 1 })
    expect(lockedDirection({ x: 0, y: 0 }, { x: 1000, y: 500 })).toBeNull()
  })
})

describe('parseLength', () => {
  it('reads millimetres and metres', () => {
    expect(parseLength('3600')).toBe(3600)
    expect(parseLength('3,600')).toBe(3600)
    expect(parseLength('3.6m')).toBe(3600)
    expect(parseLength('2.45 m')).toBe(2450)
    expect(parseLength('850mm')).toBe(850)
    expect(parseLength('')).toBeNull()
    expect(parseLength('abc')).toBeNull()
    expect(parseLength('0')).toBeNull()
  })
})
