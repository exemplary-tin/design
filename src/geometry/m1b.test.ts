import { describe, expect, it } from 'vitest'
import { apply, compose, imageToPlan, invert } from './affine'
import { clipToSlab } from './clip'
import { signedArea } from './segment'
import { recognize } from './shapes'

describe('clipToSlab', () => {
  it('cuts a door gap out of a wall outline', () => {
    const wall = [
      { x: 0, y: -100 },
      { x: 6000, y: -100 },
      { x: 6000, y: 100 },
      { x: 0, y: 100 },
    ]
    const left = clipToSlab(wall, { x: 0, y: 0 }, { x: 1, y: 0 }, -Infinity, 4050)
    const right = clipToSlab(wall, { x: 0, y: 0 }, { x: 1, y: 0 }, 4950, Infinity)
    expect(signedArea(left)).toBeCloseTo(4050 * 200, 6)
    expect(signedArea(right)).toBeCloseTo(1050 * 200, 6)
  })
})

describe('imageToPlan', () => {
  it('places pixels on the plan with scale, rotation and y pointing up', () => {
    const m = imageToPlan({ x: 1000, y: 5000, mmPerPx: 10, rotation: 0 })
    expect(apply(m, { x: 0, y: 0 })).toEqual({ x: 1000, y: 5000 })
    expect(apply(m, { x: 100, y: 50 })).toEqual({ x: 2000, y: 4500 })
    const turned = imageToPlan({ x: 0, y: 0, mmPerPx: 1, rotation: 90 })
    const p = apply(turned, { x: 100, y: 0 })
    expect(p.x).toBeCloseTo(0, 9)
    expect(p.y).toBeCloseTo(100, 9)
  })

  it('inverts and composes', () => {
    const m = imageToPlan({ x: 300, y: -200, mmPerPx: 2.5, rotation: 30 })
    const back = apply(compose(invert(m), m), { x: 12, y: 34 })
    expect(back.x).toBeCloseTo(12, 9)
    expect(back.y).toBeCloseTo(34, 9)
  })
})

describe('recognize', () => {
  const wobble = (t: number, a = 1) => Math.sin(t * 37) * a
  it('straightens a wobbly line', () => {
    const pts = Array.from({ length: 30 }, (_, i) => ({ x: i * 100, y: wobble(i, 20) }))
    expect(recognize(pts).kind).toBe('line')
  })

  it('cleans a wobbly loop into a circle-like ellipse', () => {
    const pts = Array.from({ length: 60 }, (_, i) => {
      const t = (i / 60) * Math.PI * 2
      return { x: Math.cos(t) * (1000 + wobble(i, 30)), y: Math.sin(t) * (1000 + wobble(i + 7, 30)) }
    })
    const r = recognize(pts)
    expect(r.kind).toBe('ellipse')
  })

  it('cleans a hand-drawn box into a rectangle', () => {
    const side = (ax: number, ay: number, bx: number, by: number) =>
      Array.from({ length: 15 }, (_, i) => ({ x: ax + ((bx - ax) * i) / 15 + wobble(i, 15), y: ay + ((by - ay) * i) / 15 + wobble(i + 3, 15) }))
    const pts = [...side(0, 0, 3000, 0), ...side(3000, 0, 3000, 2000), ...side(3000, 2000, 0, 2000), ...side(0, 2000, 0, 30)]
    const r = recognize(pts)
    expect(r.kind).toBe('rectangle')
    expect(r.points).toHaveLength(4)
  })
})
