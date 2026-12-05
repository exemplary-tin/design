import { describe, expect, it } from 'vitest'
import { planToScreen, screenToPlan } from '../geometry/frames'
import { vec } from '../geometry/vec'
import { dragCamera, panDirection, pinchCamera, travel, wheelZoomFactor } from './navigation'

const vp = { width: 1000, height: 700 }
const cam = { cx: 3000, cy: 2000, zoom: 0.2 }

describe('dragCamera', () => {
  it('keeps the grabbed plan point under the pointer', () => {
    const from = vec(400, 300)
    const grabbed = screenToPlan(from, cam, vp)
    const to = vec(520, 260)
    const s = planToScreen(grabbed, dragCamera(cam, from, to), vp)
    expect(s.x).toBeCloseTo(to.x, 9)
    expect(s.y).toBeCloseTo(to.y, 9)
  })
})

describe('pinchCamera', () => {
  const start = { cam, a: vec(400, 350), b: vec(600, 350) }

  it('doubles the zoom when the fingers spread twice as far', () => {
    const next = pinchCamera(start, vec(300, 350), vec(700, 350), vp)
    expect(next.zoom).toBeCloseTo(0.4, 12)
  })

  it('keeps the plan point between the fingers under them while they move', () => {
    const anchor = screenToPlan(vec(500, 350), cam, vp)
    const next = pinchCamera(start, vec(350, 450), vec(750, 450), vp)
    const s = planToScreen(anchor, next, vp)
    expect(s.x).toBeCloseTo(550, 9)
    expect(s.y).toBeCloseTo(450, 9)
  })

  it('pans without zooming when both fingers move together', () => {
    const next = pinchCamera(start, vec(450, 300), vec(650, 300), vp)
    expect(next.zoom).toBeCloseTo(cam.zoom, 12)
  })
})

describe('wheelZoomFactor', () => {
  it('zooms in when scrolling up and out when scrolling down', () => {
    expect(wheelZoomFactor(-100, 0, false, 800)).toBeGreaterThan(1)
    expect(wheelZoomFactor(100, 0, false, 800)).toBeLessThan(1)
  })

  it('treats line-based deltas like pixel deltas', () => {
    expect(wheelZoomFactor(3, 1, false, 800)).toBeCloseTo(wheelZoomFactor(48, 0, false, 800), 12)
  })
})

describe('keys', () => {
  it('combines held keys into a direction', () => {
    expect(panDirection(new Set(['KeyW', 'KeyD']))).toEqual({ x: 1, y: 1 })
    expect(panDirection(new Set(['KeyA', 'KeyD']))).toEqual({ x: 0, y: 0 })
    expect(panDirection(new Set(['KeyQ']))).toEqual({ x: 0, y: 0 })
  })

  it('W moves the view north, so the drawing slides down the screen', () => {
    const p = vec(3000, 2000)
    const before = planToScreen(p, cam, vp)
    const after = planToScreen(p, travel(cam, { x: 0, y: 1 }, 50), vp)
    expect(after.y - before.y).toBeCloseTo(50, 9)
    expect(after.x).toBeCloseTo(before.x, 9)
  })
})
