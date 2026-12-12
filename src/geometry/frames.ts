import { dot, norm } from './vec'
import type { Vec2 } from './vec'

/**
 * Coordinate frames — the one place where axis conventions live.
 *
 * Plan space: millimetres, x to the right (east), y up (north).
 * Screen space: CSS pixels inside the drawing area, x to the right, y down.
 * View space (elevations and sections, M3): millimetres, x along the drawing from left to right as seen,
 * y up (height above the floor). Like plan space it is y-up, so the camera functions below serve both.
 *
 * The 2D camera says which plan point sits at the centre of the drawing area and how many
 * screen pixels one millimetre covers.
 */
export interface Camera2D {
  /** Plan x (mm) at the centre of the drawing area. */
  readonly cx: number
  /** Plan y (mm) at the centre of the drawing area. */
  readonly cy: number
  /** Screen pixels per millimetre. */
  readonly zoom: number
}

export interface Viewport {
  readonly width: number
  readonly height: number
}

export interface Bounds {
  readonly minX: number
  readonly minY: number
  readonly maxX: number
  readonly maxY: number
}

/** 1000 px then shows 200 m: enough for a whole site. */
export const ZOOM_MIN = 0.005
/** 1 mm becomes 4 px: enough to check a 10 mm gap. */
export const ZOOM_MAX = 4

export function clampZoom(zoom: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom))
}

export function planToScreen(p: Vec2, cam: Camera2D, vp: Viewport): Vec2 {
  return {
    x: vp.width / 2 + (p.x - cam.cx) * cam.zoom,
    y: vp.height / 2 - (p.y - cam.cy) * cam.zoom,
  }
}

export function screenToPlan(s: Vec2, cam: Camera2D, vp: Viewport): Vec2 {
  return {
    x: cam.cx + (s.x - vp.width / 2) / cam.zoom,
    y: cam.cy - (s.y - vp.height / 2) / cam.zoom,
  }
}

/**
 * SVG transform that draws plan coordinates on screen. Content drawn inside it should use
 * `vector-effect: non-scaling-stroke`, and text must be placed in screen space (it would be mirrored).
 */
export function planToScreenMatrix(cam: Camera2D, vp: Viewport): string {
  const z = cam.zoom
  const tx = vp.width / 2 - cam.cx * z
  const ty = vp.height / 2 + cam.cy * z
  return `matrix(${z} 0 0 ${-z} ${tx} ${ty})`
}

/** The camera that shows plan point `p` at screen point `s` with the given zoom. */
export function cameraWithAnchor(p: Vec2, s: Vec2, zoom: number, vp: Viewport): Camera2D {
  const z = clampZoom(zoom)
  return {
    cx: p.x - (s.x - vp.width / 2) / z,
    cy: p.y + (s.y - vp.height / 2) / z,
    zoom: z,
  }
}

/** Move the view so the drawing slides by (dx, dy) screen pixels. */
export function panByScreen(cam: Camera2D, dx: number, dy: number): Camera2D {
  return { cx: cam.cx - dx / cam.zoom, cy: cam.cy + dy / cam.zoom, zoom: cam.zoom }
}

/** Zoom by `factor`, keeping the plan point under screen point `s` where it is. */
export function zoomAtScreen(cam: Camera2D, vp: Viewport, s: Vec2, factor: number): Camera2D {
  return cameraWithAnchor(screenToPlan(s, cam, vp), s, cam.zoom * factor, vp)
}

/** The camera that fits `b` inside the viewport with `marginPx` of space around it. */
export function fitBounds(b: Bounds, vp: Viewport, marginPx = 48): Camera2D {
  const w = Math.max(1, b.maxX - b.minX)
  const h = Math.max(1, b.maxY - b.minY)
  const availW = Math.max(1, vp.width - 2 * marginPx)
  const availH = Math.max(1, vp.height - 2 * marginPx)
  return {
    cx: (b.minX + b.maxX) / 2,
    cy: (b.minY + b.maxY) / 2,
    zoom: clampZoom(Math.min(availW / w, availH / h)),
  }
}

/** Screen pixels to leave clear on each side of the viewport. */
export interface Padding {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

/** The camera that fits `b` into the viewport less `pad` on each side (centred in the space left). */
export function fitBoundsPadded(b: Bounds, vp: Viewport, pad: Padding): Camera2D {
  const w = Math.max(1, b.maxX - b.minX)
  const h = Math.max(1, b.maxY - b.minY)
  const availW = Math.max(1, vp.width - pad.left - pad.right)
  const availH = Math.max(1, vp.height - pad.top - pad.bottom)
  const zoom = Math.min(availW / w, availH / h)
  return cameraWithAnchor({ x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }, { x: pad.left + availW / 2, y: pad.top + availH / 2 }, zoom, vp)
}

/**
 * How an elevation or section looks at the plan: `n` is the way it looks (a unit plan vector), `u` the
 * drawing's x axis, pointing to the viewer's right (n turned 90° clockwise).
 */
export interface ViewFrame {
  readonly n: Vec2
  readonly u: Vec2
}

export function viewFrame(look: Vec2): ViewFrame {
  const n = norm(look)
  return { n, u: { x: n.y, y: -n.x } }
}

/** A plan point at height z, in view space; `far` is how far it lies along the look (larger: farther away). */
export function toView(f: ViewFrame, p: Vec2, z: number): { x: number; y: number; far: number } {
  return { x: dot(p, f.u), y: z, far: dot(p, f.n) }
}

/** The plan area currently visible. */
export function visibleBounds(cam: Camera2D, vp: Viewport): Bounds {
  const halfW = vp.width / 2 / cam.zoom
  const halfH = vp.height / 2 / cam.zoom
  return { minX: cam.cx - halfW, minY: cam.cy - halfH, maxX: cam.cx + halfW, maxY: cam.cy + halfH }
}
