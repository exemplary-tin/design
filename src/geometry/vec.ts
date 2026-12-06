/** A 2D point or vector. In plan space the unit is millimetres; in screen space, CSS pixels. */
export interface Vec2 {
  readonly x: number
  readonly y: number
}

export const vec = (x: number, y: number): Vec2 => ({ x, y })
export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y })
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y })
export const scale = (a: Vec2, k: number): Vec2 => ({ x: a.x * k, y: a.y * k })
export const dist = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y)
export const mid = (a: Vec2, b: Vec2): Vec2 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y
/** z of the 3D cross product: > 0 when b is counter-clockwise from a (plan axes, y up). */
export const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x
export const len = (a: Vec2): number => Math.hypot(a.x, a.y)
export const norm = (a: Vec2): Vec2 => {
  const l = Math.hypot(a.x, a.y)
  return l === 0 ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l }
}
/** a turned 90° counter-clockwise: the left-hand side when walking along a (y up). */
export const perpLeft = (a: Vec2): Vec2 => ({ x: -a.y, y: a.x })
export const roundVec = (a: Vec2): Vec2 => ({ x: Math.round(a.x), y: Math.round(a.y) })
export const eq = (a: Vec2, b: Vec2, tol = 0): boolean => Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol

/** Turns a vector by `deg` degrees counter-clockwise. */
export function rotate(v: Vec2, deg: number): Vec2 {
  const r = (deg * Math.PI) / 180
  const c = Math.cos(r)
  const s = Math.sin(r)
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c }
}
