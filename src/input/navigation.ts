import { cameraWithAnchor, panByScreen, screenToPlan } from '../geometry/frames'
import type { Camera2D, Viewport } from '../geometry/frames'
import { dist, mid } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'

/** How the view moves around the plan: dragging, two-finger pinch, wheel and keys. Pure functions. */

/** Camera while dragging: the drawing follows the pointer. */
export function dragCamera(start: Camera2D, from: Vec2, to: Vec2): Camera2D {
  return panByScreen(start, to.x - from.x, to.y - from.y)
}

export interface PinchStart {
  cam: Camera2D
  a: Vec2
  b: Vec2
}

/**
 * Camera during a two-finger gesture: the plan point that was under the fingers' midpoint stays
 * under it, and the zoom follows how far apart the fingers are.
 */
export function pinchCamera(start: PinchStart, a: Vec2, b: Vec2, vp: Viewport): Camera2D {
  const anchor = screenToPlan(mid(start.a, start.b), start.cam, vp)
  const spread = dist(a, b) / Math.max(1, dist(start.a, start.b))
  return cameraWithAnchor(anchor, mid(a, b), start.cam.zoom * spread, vp)
}

/**
 * Zoom factor for one wheel event. A mouse notch (about 100 px) zooms by ~14 %; a trackpad pinch
 * (reported as a wheel event with ctrlKey) is more sensitive because its deltas are small.
 */
export function wheelZoomFactor(deltaY: number, deltaMode: number, ctrlKey: boolean, pageHeight: number): number {
  const px = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * pageHeight : deltaY
  return Math.exp(-px * (ctrlKey ? 0.01 : 0.0015))
}

/** Physical keys (KeyboardEvent.code), so WASD works in any keyboard layout or input mode. */
const PAN_KEYS: Record<string, Vec2> = {
  KeyW: { x: 0, y: 1 },
  KeyA: { x: -1, y: 0 },
  KeyS: { x: 0, y: -1 },
  KeyD: { x: 1, y: 0 },
}

export function isPanKey(code: string): boolean {
  return code in PAN_KEYS
}

/** Which way the view should travel for the held keys, in plan axes (W = north). */
export function panDirection(held: ReadonlySet<string>): Vec2 {
  let x = 0
  let y = 0
  for (const code of held) {
    const d = PAN_KEYS[code]
    if (d) {
      x += d.x
      y += d.y
    }
  }
  return { x: Math.sign(x), y: Math.sign(y) }
}

/** Move the view `px` screen pixels in plan direction `dir` (the drawing slides the other way). */
export function travel(cam: Camera2D, dir: Vec2, px: number): Camera2D {
  const len = Math.hypot(dir.x, dir.y)
  if (len === 0) return cam
  return panByScreen(cam, (-dir.x / len) * px, (dir.y / len) * px)
}

/** True when the keyboard is busy typing into a field, so shortcuts must stay quiet. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}
