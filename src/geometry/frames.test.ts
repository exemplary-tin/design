import { describe, expect, it } from 'vitest'
import {
  ZOOM_MAX,
  ZOOM_MIN,
  cameraWithAnchor,
  fitBounds,
  panByScreen,
  planToScreen,
  screenToPlan,
  visibleBounds,
  zoomAtScreen,
} from './frames'
import { vec } from './vec'

const vp = { width: 800, height: 600 }
const cam = { cx: 2000, cy: 1000, zoom: 0.2 }

describe('frames', () => {
  it('puts the camera centre in the middle of the screen', () => {
    expect(planToScreen(vec(2000, 1000), cam, vp)).toEqual({ x: 400, y: 300 })
  })

  it('maps plan north (y up) to screen up (y down)', () => {
    const s = planToScreen(vec(2000, 1500), cam, vp)
    expect(s.x).toBe(400)
    expect(s.y).toBe(200) // 500 mm × 0.2 px/mm = 100 px higher on screen
  })

  it('round-trips plan → screen → plan', () => {
    const p = vec(-1234, 5678)
    const back = screenToPlan(planToScreen(p, cam, vp), cam, vp)
    expect(back.x).toBeCloseTo(p.x, 9)
    expect(back.y).toBeCloseTo(p.y, 9)
  })

  it('zooms about the cursor: the plan point under it stays put', () => {
    const cursor = vec(123, 456)
    const before = screenToPlan(cursor, cam, vp)
    const zoomed = zoomAtScreen(cam, vp, cursor, 2.5)
    expect(zoomed.zoom).toBeCloseTo(0.5, 12)
    const after = screenToPlan(cursor, zoomed, vp)
    expect(after.x).toBeCloseTo(before.x, 9)
    expect(after.y).toBeCloseTo(before.y, 9)
  })

  it('clamps zoom to its limits', () => {
    expect(zoomAtScreen(cam, vp, vec(0, 0), 1e6).zoom).toBe(ZOOM_MAX)
    expect(zoomAtScreen(cam, vp, vec(0, 0), 1e-6).zoom).toBe(ZOOM_MIN)
  })

  it('pans so the drawing follows the finger', () => {
    const p = vec(2500, 800)
    const s0 = planToScreen(p, cam, vp)
    const s1 = planToScreen(p, panByScreen(cam, 30, -20), vp)
    expect(s1.x - s0.x).toBeCloseTo(30, 9)
    expect(s1.y - s0.y).toBeCloseTo(-20, 9)
  })

  it('anchors a plan point at a screen point', () => {
    const c = cameraWithAnchor(vec(500, 500), vec(100, 100), 0.1, vp)
    const s = planToScreen(vec(500, 500), c, vp)
    expect(s.x).toBeCloseTo(100, 9)
    expect(s.y).toBeCloseTo(100, 9)
  })

  it('fits a 10 m × 8 m area with a margin', () => {
    const c = fitBounds({ minX: 0, minY: 0, maxX: 10000, maxY: 8000 }, vp, 50)
    expect(c.cx).toBe(5000)
    expect(c.cy).toBe(4000)
    expect(c.zoom).toBeCloseTo(Math.min(700 / 10000, 500 / 8000), 12)
    const v = visibleBounds(c, vp)
    expect(v.minX).toBeLessThanOrEqual(0)
    expect(v.maxY).toBeGreaterThanOrEqual(8000)
  })
})
