import type { Bounds } from './frames'

/**
 * Grid and scale bar for the plan. Grid lines come in powers of ten (10 mm, 100 mm, 1 m, 10 m…):
 * the minor step is the smallest one at least MIN_MINOR_PX apart on screen, and every tenth line
 * is a major line. Minor lines fade in as they spread out, so zooming never "pops".
 */
const GRID_STEPS_MM = [10, 100, 1000, 10_000, 100_000]
const MIN_MINOR_PX = 8
const FULL_MINOR_PX = 24

export interface GridLevel {
  /** Minor line spacing, mm. */
  minor: number
  /** Major line spacing, mm (10 × minor). */
  major: number
  /** 0–1: how strongly minor lines are drawn. */
  minorAlpha: number
}

export function gridLevel(zoom: number): GridLevel {
  const minor = GRID_STEPS_MM.find((s) => s * zoom >= MIN_MINOR_PX) ?? GRID_STEPS_MM[GRID_STEPS_MM.length - 1]!
  const px = minor * zoom
  const minorAlpha = Math.min(1, Math.max(0, (px - MIN_MINOR_PX) / (FULL_MINOR_PX - MIN_MINOR_PX)))
  return { minor, major: minor * 10, minorAlpha }
}

/** Plan coordinates of the grid lines with spacing `step` that cross `b`. */
export function gridLines(b: Bounds, step: number): { xs: number[]; ys: number[] } {
  const range = (from: number, to: number): number[] => {
    const out: number[] = []
    for (let v = Math.ceil(from / step) * step; v <= to; v += step) out.push(v)
    return out
  }
  return { xs: range(b.minX, b.maxX), ys: range(b.minY, b.maxY) }
}

const SCALE_BAR_STEPS_MM = [
  10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000, 200_000,
]

/** The longest round length whose bar fits in `maxPx` screen pixels. */
export function scaleBar(zoom: number, maxPx = 140): { mm: number; px: number; label: string } {
  let mm = SCALE_BAR_STEPS_MM[0]!
  for (const s of SCALE_BAR_STEPS_MM) if (s * zoom <= maxPx) mm = s
  return { mm, px: mm * zoom, label: formatLength(mm) }
}

/** "350 mm" below a metre, "1.2 m" from a metre up. */
export function formatLength(mm: number): string {
  if (Math.abs(mm) < 1000) return `${Math.round(mm)} mm`
  const m = mm / 1000
  return `${Number.isInteger(m) ? m : Number(m.toFixed(3))} m`
}
