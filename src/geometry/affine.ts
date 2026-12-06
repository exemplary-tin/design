import type { Vec2 } from './vec'

/** A 2D affine map in SVG matrix order: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Affine = readonly [number, number, number, number, number, number]

export const apply = (m: Affine, p: Vec2): Vec2 => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] })

/** m1 after m2 (apply m2 first). */
export function compose(m1: Affine, m2: Affine): Affine {
  const [a1, b1, c1, d1, e1, f1] = m1
  const [a2, b2, c2, d2, e2, f2] = m2
  return [a1 * a2 + c1 * b2, b1 * a2 + d1 * b2, a1 * c2 + c1 * d2, b1 * c2 + d1 * d2, a1 * e2 + c1 * f2 + e1, b1 * e2 + d1 * f2 + f1]
}

export function invert(m: Affine): Affine {
  const [a, b, c, d, e, f] = m
  const det = a * d - b * c
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det]
}

export const svgMatrix = (m: Affine) => `matrix(${m.map((v) => +v.toFixed(6)).join(' ')})`

/**
 * Image pixels → plan mm for a placed picture: pixel (u, v) with v downwards, top-left corner at
 * (x, y), `mmPerPx` mm per pixel, turned `rotation` degrees counter-clockwise about that corner.
 */
export function imageToPlan(img: { x: number; y: number; mmPerPx: number; rotation: number }): Affine {
  const r = (img.rotation * Math.PI) / 180
  const s = img.mmPerPx
  const cos = Math.cos(r)
  const sin = Math.sin(r)
  return [cos * s, sin * s, sin * s, -cos * s, img.x, img.y]
}
