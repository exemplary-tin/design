import { describe, expect, it } from 'vitest'
import { cornerTurn, outlineBounds, sideLength } from '../geometry/outline'
import { add, dist, rotate, scale, sub } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import type { Outline } from '../model/types'
import { cornerLegs, customParts } from './custom'
import { customPiece, matchCatalogue } from './match'
import type { Face } from './place'
import { backRotation, cleanSketch, frameOutline, kindOf } from './sketch'
import type { CleanSketch } from './sketch'

/** 0.2 screen px per mm: a 1400 mm desk is 280 px across, as on an iPad showing a room. */
const ZOOM = 0.2

/** A deterministic wobbly hand: points every ~3 px along the path, drifting up to `noise` px off it. */
function hand(path: Vec2[], seed = 7, noise = 1.5): Vec2[] {
  let s = seed
  const rand = () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647 - 0.5
  }
  const step = 3 / ZOOM
  const out: Vec2[] = []
  let off = { x: 0, y: 0 }
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!
    const b = path[i]!
    const n = Math.max(1, Math.ceil(dist(a, b) / step))
    for (let k = 0; k < n; k++) {
      const q = add(a, scale(sub(b, a), k / n))
      off = { x: 0.8 * off.x + (rand() * noise) / ZOOM, y: 0.8 * off.y + (rand() * noise) / ZOOM }
      out.push(add(q, off))
    }
  }
  out.push(path[path.length - 1]!)
  return out
}

/** A closed path through the corners, back to the first. */
const ring = (pts: Vec2[]) => [...pts, pts[0]!]

/** Points along an arc from a to b around a centre, the short way or `ccw`. */
function arcPath(c: Vec2, r: number, from: number, to: number, steps = 24): Vec2[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = ((from + ((to - from) * i) / steps) * Math.PI) / 180
    return { x: c.x + Math.cos(t) * r, y: c.y + Math.sin(t) * r }
  })
}

const clean = (stroke: Vec2[], extra: { snap?: boolean; faces?: Face[] } = {}) => {
  const sk = cleanSketch(stroke, { zoom: ZOOM, snap: extra.snap ?? true, faces: extra.faces })
  expect(sk).not.toBeNull()
  return sk!
}

const sides = (o: Outline) => o.points.map((a, i) => sideLength(a, o.points[(i + 1) % o.points.length]!, o.bulge[i]!))
const turns = (o: Outline) => o.points.map((_, i) => Math.round(cornerTurn(o, i) * 1000) / 1000)
const framed = (sk: CleanSketch) => frameOutline(sk.outline, backRotation(sk))

describe('a sketch is tidied (D-038, D-055, D-056)', () => {
  const desk = [
    { x: 1000, y: 2000 },
    { x: 2403, y: 2000 },
    { x: 2403, y: 1302 },
    { x: 1000, y: 1302 },
  ]

  it('a wobbly rectangle comes out square, its sides in whole 10 mm', () => {
    const sk = clean(hand(ring(desk)))
    expect(sk.kind).toBe('rectangle')
    expect(sk.outline.points).toHaveLength(4)
    expect(turns(sk.outline)).toEqual([90, 90, 90, 90])
    for (const l of sides(sk.outline)) expect(Math.abs(l / 10 - Math.round(l / 10))).toBeLessThan(1e-6)
    const f = framed(sk)
    expect(f.rotation).toBe(0)
    expect(Math.abs(f.width - 1400)).toBeLessThanOrEqual(10)
    expect(Math.abs(f.depth - 700)).toBeLessThanOrEqual(10)
  })

  it('a sloppy rectangle — bowed sides, rounded corners, started mid-side — is still a rectangle', () => {
    // Each side bows 3% of its length; corners are rounded off 10 px; drawn clockwise from mid-top.
    const sloppy: Vec2[] = []
    const cs = [desk[0]!, desk[1]!, desk[2]!, desk[3]!]
    const cut = 10 / ZOOM
    for (let i = 0; i < 4; i++) {
      const a = cs[i]!
      const b = cs[(i + 1) % 4]!
      const u = scale(sub(b, a), 1 / dist(a, b))
      const n = { x: -u.y, y: u.x }
      const L = dist(a, b)
      for (let k = 0; k <= 20; k++) {
        const t = cut + ((L - 2 * cut) * k) / 20
        const bow = 0.03 * L * Math.sin((Math.PI * t) / L)
        sloppy.push(add(add(a, scale(u, t)), scale(n, bow)))
      }
    }
    const start = sloppy.slice(10)
    const sk = clean(hand([...start, ...sloppy.slice(0, 11)], 61, 1.5))
    expect(sk.kind).toBe('rectangle')
    expect(framed(sk).rotation).toBe(0)
  })

  it('shaky hands: rectangles and Ls with bowed sides and rounded corners come out right', () => {
    const sloppy = (cs: Vec2[], seed: number) => {
      const out: Vec2[] = []
      const cut = 6 / ZOOM
      for (let i = 0; i < cs.length; i++) {
        const a = cs[i]!
        const b = cs[(i + 1) % cs.length]!
        const L = dist(a, b)
        const u = scale(sub(b, a), 1 / L)
        for (let k = 0; k <= 20; k++) {
          const t = cut + ((L - 2 * cut) * k) / 20
          out.push(add(add(a, scale(u, t)), scale({ x: -u.y, y: u.x }, 0.02 * L * Math.sin((Math.PI * t) / L))))
        }
      }
      const k = (seed * 7) % out.length
      return hand([...out.slice(k), ...out.slice(0, k + 1)], seed * 101, 2)
    }
    const l = [
      { x: 0, y: 0 },
      { x: 600, y: 0 },
      { x: 600, y: 900 },
      { x: 1600, y: 900 },
      { x: 1600, y: 1500 },
      { x: 0, y: 1500 },
    ]
    let rects = 0
    let ls = 0
    for (let seed = 1; seed <= 20; seed++) {
      if (cleanSketch(sloppy(desk, seed), { zoom: ZOOM, snap: true })?.kind === 'rectangle') rects++
      if (cleanSketch(sloppy(l, seed), { zoom: ZOOM, snap: true })?.kind === 'l') ls++
    }
    expect(rects).toBeGreaterThanOrEqual(19)
    expect(ls).toBeGreaterThanOrEqual(19)
  })

  it('a rectangle drawn at an angle keeps to the nearest 15° step', () => {
    const at = (q: Vec2) => add({ x: 3000, y: 3000 }, rotate(sub(q, { x: 1700, y: 1650 }), 32))
    const sk = clean(hand(ring(desk.map(at)), 3))
    expect(sk.kind).toBe('rectangle')
    expect(framed(sk).rotation).toBe(30)
  })

  it('an L stays an L', () => {
    const l = [
      { x: 0, y: 0 },
      { x: 600, y: 0 },
      { x: 600, y: 900 },
      { x: 1600, y: 900 },
      { x: 1600, y: 1500 },
      { x: 0, y: 1500 },
    ]
    const sk = clean(hand(ring(l), 11))
    expect(sk.kind).toBe('l')
    expect(sk.outline.points).toHaveLength(6)
  })

  it('a round stroke is a circle with a whole diameter', () => {
    const sk = clean(hand(arcPath({ x: 2000, y: 2000 }, 752, 90, 450, 80), 5))
    expect(sk.kind).toBe('round')
    expect(sk.outline.points).toHaveLength(2)
    const r = sk.outline.bulge[0]!
    expect(sk.outline.bulge[1]).toBe(r)
    expect(Math.abs(2 * r - 1500)).toBeLessThanOrEqual(10)
    expect((2 * r) % 10).toBe(0)
  })

  it('an ellipse is an oval of four arcs along its long axis', () => {
    const pts = Array.from({ length: 90 }, (_, i) => {
      const t = (i / 90) * Math.PI * 2
      return { x: 1000 * Math.cos(t), y: 600 * Math.sin(t) }
    })
    const sk = clean(hand(ring(pts), 9))
    expect(sk.kind).toBe('round')
    expect(sk.outline.points).toHaveLength(4)
    const b = outlineBounds(sk.outline)
    expect(Math.abs(b.maxX - b.minX - 2000)).toBeLessThanOrEqual(15)
    expect(Math.abs(b.maxY - b.minY - 1200)).toBeLessThanOrEqual(15)
    expect(framed(sk).rotation).toBe(0)
  })

  it('a desk with 120° corners and a curved cut-out keeps both', () => {
    // Front with a 600 mm cut-out bowing 150 mm into the desk; the right end splayed at 120°.
    const path = [
      { x: 0, y: 0 },
      { x: 300, y: 0 },
      ...arcPath({ x: 600, y: -225 }, 375, 143.13, 36.87, 16).slice(1),
      { x: 1200, y: 0 },
      { x: 1600, y: 693 },
      { x: -400, y: 693 },
      { x: 0, y: 0 },
    ]
    const sk = clean(hand(path, 13, 1))
    expect(sk.kind).toBe('other')
    const t = turns(sk.outline)
    expect(t.filter((x) => x === 60)).toHaveLength(2) // the 120° corners
    expect(t.filter((x) => x === 120)).toHaveLength(2) // and the 60° ones
    const arcs = sk.outline.bulge.filter((b) => b !== 0)
    expect(arcs).toHaveLength(1)
    expect(arcs[0]!).toBeLessThan(0) // bowing in
    expect(Math.abs(arcs[0]! + 150)).toBeLessThan(25)
  })

  it('a stroke that stops short is closed with a straight side', () => {
    const open = [desk[3]!, desk[0]!, desk[1]!, desk[2]!]
    const sk = clean(hand(open, 17))
    expect(sk.kind).toBe('rectangle')
  })

  it('an end that runs past the start is trimmed off', () => {
    const over = [...ring(desk), { x: 1600, y: 2000 }]
    const sk = clean(hand(over, 19))
    expect(sk.kind).toBe('rectangle')
    expect(sk.outline.points).toHaveLength(4)
  })

  it('a side drawn along a wall goes flush with it, and the piece turns its back to it', () => {
    // The wall's room face runs along y = 2040, looking down into the room.
    const face: Face = { a: { x: 0, y: 2040 }, b: { x: 5000, y: 2040 }, out: { x: 0, y: -1 } }
    const sk = clean(hand(ring(desk), 23), { faces: [face] })
    expect(sk.flush.filter(Boolean)).toHaveLength(1)
    const b = outlineBounds(sk.outline)
    expect(b.maxY).toBeCloseTo(2040, 6)
    const f = framed(sk)
    expect(f.rotation).toBe(0)
    expect(f.y + f.depth / 2).toBeCloseTo(2040, 0)
  })

  it('a side far from the wall stays where it was drawn', () => {
    const face: Face = { a: { x: 0, y: 2400 }, b: { x: 5000, y: 2400 }, out: { x: 0, y: -1 } }
    const sk = clean(hand(ring(desk), 23), { faces: [face] })
    expect(sk.flush.some(Boolean)).toBe(false)
  })

  it('with Snap off the stroke is kept as drawn, but is still known as a rectangle', () => {
    const sk = clean(hand(ring(desk), 29, 2), { snap: false })
    expect(sk.kind).toBe('rectangle')
    expect(sk.outline.points.length).toBeGreaterThan(4)
    expect(sk.outline.bulge.every((b) => b === 0)).toBe(true)
  })

  it('a slip or a straight line makes nothing', () => {
    expect(cleanSketch([{ x: 0, y: 0 }, { x: 40, y: 0 }], { zoom: ZOOM, snap: true })).toBeNull()
    expect(cleanSketch(hand([{ x: 0, y: 0 }, { x: 1500, y: 0 }]), { zoom: ZOOM, snap: true })).toBeNull()
  })
})

describe('the card offers pieces like the sketch (D-035, D-057)', () => {
  const rect = (w: number, d: number, c = { x: 2000, y: 2000 }) =>
    hand(
      ring([
        { x: c.x - w / 2, y: c.y + d / 2 },
        { x: c.x + w / 2, y: c.y + d / 2 },
        { x: c.x + w / 2, y: c.y - d / 2 },
        { x: c.x - w / 2, y: c.y - d / 2 },
      ]),
      31,
    )

  it('a desk-sized rectangle offers the desk first, at the sketch size', () => {
    const m = matchCatalogue(clean(rect(1600, 800)))
    expect(m[0]!.type).toBe('desk')
    expect(m.length).toBeLessThanOrEqual(4)
    expect(Math.abs(m[0]!.width - 1600)).toBeLessThanOrEqual(10)
    expect(Math.abs(m[0]!.depth - 800)).toBeLessThanOrEqual(10)
  })

  it('a chair-sized square offers chairs; a round one an office chair, a round table or a lamp', () => {
    const sq = matchCatalogue(clean(rect(620, 620))).map((m) => m.type)
    expect(sq).toContain('office-chair')
    const round = matchCatalogue(clean(hand(arcPath({ x: 0, y: 0 }, 300, 0, 360, 60), 37)))
    expect(round.map((m) => m.type)).toContain('side-table')
    expect(round.find((m) => m.type === 'side-table')!.options.shape).toBe('round')
  })

  it('a big round sketch is a round rug', () => {
    const m = matchCatalogue(clean(hand(arcPath({ x: 0, y: 0 }, 800, 0, 360, 80), 41)))
    expect(m[0]!.type).toBe('rug')
    expect(m[0]!.options.shape).toBe('round')
  })

  it('an L offers the L-shaped desk with its return on the drawn side', () => {
    const l = (mirror: number) =>
      [
        { x: 0, y: 0 },
        { x: 600, y: 0 },
        { x: 600, y: 900 },
        { x: 1600, y: 900 },
        { x: 1600, y: 1500 },
        { x: 0, y: 1500 },
      ].map((q) => ({ x: mirror * q.x, y: q.y }))
    const left = matchCatalogue(clean(hand(ring(l(1)), 43)))
    expect(left[0]!.type).toBe('l-desk')
    expect(left[0]!.options.side).toBe('left')
    const right = matchCatalogue(clean(hand(ring(l(-1).reverse()), 47)))
    expect(right[0]!.type).toBe('l-desk')
    expect(right[0]!.options.side).toBe('right')
  })

  it('nothing far too big or small is offered', () => {
    const m = matchCatalogue(clean(rect(5000, 250)))
    expect(m.map((x) => x.type)).not.toContain('desk')
  })
})

describe('a custom piece (D-039, D-057)', () => {
  const desk = hand(
    ring([
      { x: 0, y: 700 },
      { x: 1400, y: 700 },
      { x: 1400, y: 0 },
      { x: 0, y: 0 },
    ]),
  )

  it('a top on legs stands on four legs 30 mm in from its corners', () => {
    const f = customPiece(clean(desk), 'legs')
    expect(f.type).toBe('custom')
    expect(f.height).toBe(740)
    expect(f.elevation).toBe(0)
    const legs = cornerLegs(f.shape!)
    expect(legs).toHaveLength(4)
    const parts = customParts(f)
    expect(parts.filter((p) => p.role === 'leg')).toHaveLength(4)
    const top = parts.find((p) => p.role === 'top')!
    expect(top.z1 - top.z0).toBe(25)
    for (const l of legs) {
      const x = Math.min(l.at.x, f.width - l.at.x)
      const y = Math.min(l.at.y, f.depth - l.at.y)
      expect(x).toBeCloseTo(55, 6)
      expect(y).toBeCloseTo(55, 6)
    }
  })

  it('a round top gets four legs on its diagonals; an L gets one under each outer corner', () => {
    const round = customPiece(clean(hand(arcPath({ x: 0, y: 0 }, 500, 0, 360, 60), 53)), 'legs')
    expect(cornerLegs(round.shape!)).toHaveLength(4)
    const l = customPiece(
      clean(
        hand(
          ring([
            { x: 0, y: 0 },
            { x: 600, y: 0 },
            { x: 600, y: 900 },
            { x: 1600, y: 900 },
            { x: 1600, y: 1500 },
            { x: 0, y: 1500 },
          ]),
          59,
        ),
      ),
      'legs',
    )
    expect(cornerLegs(l.shape!)).toHaveLength(5)
  })

  it('a block stands from the floor, a slab is lifted like a wall shelf', () => {
    const block = customPiece(clean(desk), 'block')
    expect(customParts(block)).toHaveLength(1)
    expect(block.elevation).toBe(0)
    const slab = customPiece(clean(desk), 'slab')
    expect(slab.height).toBe(25)
    expect(slab.elevation).toBe(1400)
  })

  it('kinds read the outline', () => {
    expect(kindOf({ points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }], bulge: [0, 0, 0, 0] })).toBe('rectangle')
    expect(kindOf({ points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 10 }], bulge: [0, 0, 0] })).toBe('other')
  })
})
