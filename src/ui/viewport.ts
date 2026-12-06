import type { Bounds } from '../geometry/frames'

/** The plan area currently on screen, for placing an imported image where the owner is looking. */
let visible: () => Bounds | null = () => null

export function registerVisibleArea(fn: () => Bounds | null) {
  visible = fn
}

export function visibleArea(): Bounds | null {
  return visible()
}
