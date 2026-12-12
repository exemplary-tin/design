import type { Vec2 } from '../geometry/vec'
import type { Opening } from '../model/types'

/**
 * Doors and windows as seen in an elevation (D-073, D-075, D-093), in the face's own coordinates: x from
 * the opening's left edge as seen, y up from the floor. Doors are drawn closed: the opening's outline
 * (medium), a frame line just inside it and the leaf (fine), and a hinged leaf's swing mark (dashed: from
 * the corners on the handle side to the middle of the hinge side). Windows: the outline, a frame and the
 * glass, in two sashes when wide. A doorless opening is only its outline: what lies beyond shows through.
 */

/** Line weights (D-074): heavy for what is cut, medium for the edges of what is seen, fine for what lies inside. */
export type Weight = 'heavy' | 'medium' | 'fine'

export interface ViewLine {
  points: Vec2[]
  weight: Weight
  dashed?: boolean
  closed?: boolean
}

export interface Figure {
  lines: ViewLine[]
  /** Where the glass is (pale blue in the presentation style, D-083). */
  glass: Vec2[][]
}

/** A door's frame line sits this far inside the opening, mm (D-093). */
export const DOOR_FRAME = 40
/** A window's frame, mm (D-093). */
export const WINDOW_FRAME = 50
/** Sliding panels (doors, and the sashes of a wide window) overlap this much, mm. */
export const PANEL_OVERLAP = 50
/** Folding-door panels are about this wide, mm. */
export const FOLD_PANEL = 450
/** Windows wider than this are drawn as two sashes, mm (D-075). */
export const SASH_SPLIT = 1200

const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
]

const fine = (points: Vec2[], closed = false): ViewLine => ({ points, weight: 'fine', closed })

/** A leaf's swing mark: from the corners on the handle side to the middle of the hinge side. */
function swing(hingeX: number, handleX: number, bottom: number, top: number): ViewLine {
  const mid = (bottom + top) / 2
  return { points: [{ x: handleX, y: bottom }, { x: hingeX, y: mid }, { x: handleX, y: top }], weight: 'fine', dashed: true }
}

/**
 * The figure of a door, window or opening `width` wide (its face seen square on). `hingeLeft`: the hinge
 * (a sliding door's fixed panel, a folding door's folding side) is on the left as seen.
 */
export function openingFigure(o: Pick<Opening, 'kind' | 'width' | 'height' | 'sill'>, hingeLeft: boolean): Figure {
  const W = o.width
  const b = o.sill
  const t = o.sill + o.height
  const lines: ViewLine[] = [{ points: rect(0, b, W, t), weight: 'medium', closed: true }]
  const glass: Vec2[][] = []
  if (o.kind === 'opening') return { lines, glass }

  if (o.kind === 'window') {
    const f = Math.min(WINDOW_FRAME, W / 4, o.height / 4)
    lines.push(fine(rect(f, b + f, W - f, t - f), true))
    glass.push(rect(f, b + f, W - f, t - f))
    if (W > SASH_SPLIT) {
      const c = W / 2
      lines.push(fine(rect(f, b + f, c + PANEL_OVERLAP / 2, t - f), true), fine(rect(c - PANEL_OVERLAP / 2, b + f, W - f, t - f), true))
    }
    return { lines, glass }
  }

  // Doors: a frame down both sides and across the top; the leaf fills what is inside it.
  const f = Math.min(DOOR_FRAME, W / 4, o.height / 4)
  const top = t - f
  lines.push(fine([{ x: f, y: b }, { x: f, y: top }, { x: W - f, y: top }, { x: W - f, y: b }]))
  const left = f
  const right = W - f
  switch (o.kind) {
    case 'door':
      lines.push(hingeLeft ? swing(left, right, b, top) : swing(right, left, b, top))
      break
    case 'double-door': {
      const c = W / 2
      lines.push(fine([{ x: c, y: b }, { x: c, y: top }]), swing(left, c, b, top), swing(right, c, b, top))
      break
    }
    case 'sliding-door': {
      const c = W / 2
      lines.push(fine(rect(left, b, c + PANEL_OVERLAP / 2, top), true), fine(rect(c - PANEL_OVERLAP / 2, b, right, top), true))
      break
    }
    case 'folding-door': {
      const n = Math.max(2, Math.round((right - left) / FOLD_PANEL))
      const pw = (right - left) / n
      for (let i = 1; i < n; i++) lines.push(fine([{ x: left + i * pw, y: b }, { x: left + i * pw, y: top }]))
      // Each pair of panels folds towards the hinge side.
      for (let k = 0; k + 1 < n; k += 2) {
        const near = hingeLeft ? left + k * pw : right - k * pw
        const far = hingeLeft ? near + 2 * pw : near - 2 * pw
        lines.push(swing(near, far, b, top))
      }
      break
    }
    case 'pocket-door':
      break // one leaf, no mark: it slides into the wall
  }
  return { lines, glass }
}
