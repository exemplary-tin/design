import type { Vec2 } from './vec'

/**
 * Coordinate frames — the one place where axis conventions live.
 *
 * Plan space: millimetres, x to the right (east), y up (north).
 * Screen space: CSS pixels inside the drawing area, x to the right, y down.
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

/** The plan area currently visible. */
export function visibleBounds(cam: Camera2D, vp: Viewport): Bounds {
  const halfW = vp.width / 2 / cam.zoom
  const halfH = vp.height / 2 / cam.zoom
  return { minX: cam.cx - halfW, minY: cam.cy - halfH, maxX: cam.cx + halfW, maxY: cam.cy + halfH }
}
