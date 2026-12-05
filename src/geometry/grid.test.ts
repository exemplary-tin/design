import { describe, expect, it } from 'vitest'
import { formatLength, gridLevel, gridLines, scaleBar } from './grid'

describe('gridLevel', () => {
  it('uses 100 mm minor and 1 m major lines at room scale', () => {
    // 0.15 px/mm: a 4 m study is 600 px wide; 100 mm lines are 15 px apart
    const g = gridLevel(0.15)
    expect(g.minor).toBe(100)
    expect(g.major).toBe(1000)
    expect(g.minorAlpha).toBeGreaterThan(0)
    expect(g.minorAlpha).toBeLessThan(1)
  })

  it('switches to 10 mm lines when zoomed right in', () => {
    expect(gridLevel(2).minor).toBe(10)
  })

  it('switches to 1 m lines when zoomed out to a whole flat', () => {
    expect(gridLevel(0.05).minor).toBe(1000)
  })

  it('never puts minor lines closer than 8 px', () => {
    for (const z of [0.005, 0.01, 0.03, 0.08, 0.1, 0.5, 0.8, 1, 4]) {
      const g = gridLevel(z)
      expect(g.minor * z).toBeGreaterThanOrEqual(8)
    }
  })
})

describe('gridLines', () => {
  it('lists the lines crossing the visible area', () => {
    const { xs, ys } = gridLines({ minX: -150, minY: 20, maxX: 250, maxY: 300 }, 100)
    expect(xs).toEqual([-100, 0, 100, 200])
    expect(ys).toEqual([100, 200, 300])
  })
})

describe('scaleBar', () => {
  it('picks the longest round length that fits', () => {
    const bar = scaleBar(0.1, 140) // 1 m = 100 px, 2 m = 200 px
    expect(bar.mm).toBe(1000)
    expect(bar.px).toBe(100)
    expect(bar.label).toBe('1 m')
  })

  it('labels short bars in millimetres', () => {
    expect(scaleBar(1, 140).label).toBe('100 mm')
  })
})

describe('formatLength', () => {
  it('formats millimetres and metres', () => {
    expect(formatLength(350)).toBe('350 mm')
    expect(formatLength(1200)).toBe('1.2 m')
    expect(formatLength(20_000)).toBe('20 m')
  })
})
