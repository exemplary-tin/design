import type { Vec2 } from '../geometry/vec'
import type { MaterialId, MaterialSlot } from '../model/types'

/**
 * The kit of parts (D-034, D-036): every catalogue piece is data — a list of part templates laid out in
 * the piece's box — and `buildParts` turns it into parts at any size. Sizing is "smart": parts keep
 * their own sizes where that is right (a leg stays 50 mm square at each corner) and share what grows
 * (a bookcase gets a shelf about every 350 mm, a cabinet a door per 600 mm of width). The plan symbol,
 * elevations (M3), 3D (M4) and the furniture designer all read these same parts.
 *
 * The piece's frame: x across the width from its left (seen from the front), y from the front (0) to
 * the back, z up from its bottom. A part's box is laid out inside its frame (the piece's box, or the
 * box of the part it belongs to).
 */

/** A size of the frame: its width, depth, height, or its length along the axis being laid out. */
export type Dim = 'w' | 'd' | 'h' | 'span'

/** A length: mm, or a share of a frame size plus mm, kept between `min` and `max`. */
export type Len = number | { of: Dim; times?: number; plus?: number; min?: Len; max?: Len }

/**
 * Where a part lies along one axis of its frame: from the start (left, front, bottom), the end, or
 * centred, moved in by `offset`; `size` long (default: the rest of the frame).
 */
export interface Span {
  at: 'start' | 'centre' | 'end'
  size?: Len
  offset?: Len
}

export type Axis = 'x' | 'y' | 'z'

/** How many copies: a number, or one per `per` mm of the length being filled (rounded; `up`: never fewer). */
export type Count = number | { per: number; add?: number; min?: number; max?: number; up?: boolean }

/**
 * Copies along an axis. `fill`: the copies share the span, `gap` apart (doors, drawer fronts).
 * `spread`: copies `size` thick spaced evenly inside the span, with equal openings (shelves).
 */
export interface Repeat {
  axis: Axis
  count: Count
  mode: 'fill' | 'spread'
  gap?: number
  size?: Len
}

/** A part is only there for an option value, or for sizes in a range. */
export type When = { option: string; is: string | string[] } | { dim: 'w' | 'd' | 'h'; min?: number; max?: number }

export type Shape = 'box' | 'rounded' | 'cylinder' | 'cone' | 'prism'

/** A material slot of the piece, or a material that never changes (a screen is always black). */
export type Slot = MaterialSlot | MaterialId

export interface PartTemplate {
  /** What it is: top, leg, shelf, door, seat… (for elevations, 3D and the designer). */
  role: string
  shape: Shape
  x?: Span
  y?: Span
  z?: Span
  /** `rounded`: the corner radius, mm. */
  radius?: number
  /** `cone`: the top's size as a share of the bottom's. */
  taper?: number
  /** `prism`: its outline, as (x, y) points in the frame, from its front left corner. */
  outline?: [Len, Len][]
  /** Copies mirrored about the frame's middle (four legs from one). */
  mirror?: 'x' | 'y' | 'xy'
  repeat?: Repeat
  /** Copies turned evenly about the frame's vertical centre line (a five-star chair base). */
  around?: number
  /** Degrees the part leans back (top towards the back), about the middle of its bottom edge. */
  tilt?: number
  when?: When | When[]
  slot: Slot
  /** Parts laid out inside this part's box (a knob on each door). */
  parts?: PartTemplate[]
}

/** A part as built: a box in the piece's frame (mm), with the shape it has inside the box. */
export interface Part {
  role: string
  shape: Shape
  x0: number
  x1: number
  y0: number
  y1: number
  z0: number
  z1: number
  radius?: number
  taper?: number
  /** `prism`: the outline in the piece's frame. */
  outline?: Vec2[]
  /** Leans back by `deg` about the line (y, z) = pivot, parallel to x. */
  tilt?: { deg: number; y: number; z: number }
  /** Turned by `deg` counter-clockwise about the vertical line through `about`. */
  turn?: { deg: number; about: Vec2 }
  slot: Slot
}

interface Frame {
  x0: number
  x1: number
  y0: number
  y1: number
  z0: number
  z1: number
}

const sizeOf = (f: Frame, d: 'w' | 'd' | 'h') => (d === 'w' ? f.x1 - f.x0 : d === 'd' ? f.y1 - f.y0 : f.z1 - f.z0)

/** A length in a frame (`span`: the frame's length along the axis being laid out). */
export function evalLen(l: Len, f: Frame, span: number): number {
  if (typeof l === 'number') return l
  let v = (l.of === 'span' ? span : sizeOf(f, l.of)) * (l.times ?? 1) + (l.plus ?? 0)
  if (l.min !== undefined) v = Math.max(v, evalLen(l.min, f, span))
  if (l.max !== undefined) v = Math.min(v, evalLen(l.max, f, span))
  return v
}

function evalSpan(s: Span | undefined, a: number, b: number, f: Frame): [number, number] {
  const L = b - a
  if (!s) return [a, b]
  const offset = s.offset === undefined ? 0 : evalLen(s.offset, f, L)
  const size = s.size === undefined ? (s.at === 'centre' ? L : L - offset) : evalLen(s.size, f, L)
  if (s.at === 'start') return [a + offset, a + offset + size]
  if (s.at === 'end') return [b - offset - size, b - offset]
  const c = a + L / 2 + offset
  return [c - size / 2, c + size / 2]
}

function evalCount(c: Count, length: number): number {
  if (typeof c === 'number') return Math.max(0, Math.round(c))
  const raw = length / c.per
  let n = (c.up ? Math.ceil(raw - 1e-9) : Math.round(raw)) + (c.add ?? 0)
  if (c.min !== undefined) n = Math.max(n, c.min)
  if (c.max !== undefined) n = Math.min(n, c.max)
  return Math.max(0, n)
}

function holds(when: When | When[] | undefined, f: Frame, options: Record<string, string>): boolean {
  if (!when) return true
  const all = Array.isArray(when) ? when : [when]
  return all.every((w) => {
    if ('option' in w) return Array.isArray(w.is) ? w.is.includes(options[w.option] ?? '') : options[w.option] === w.is
    const v = sizeOf(f, w.dim)
    return (w.min === undefined || v >= w.min) && (w.max === undefined || v <= w.max)
  })
}

const AXES: Record<Axis, ['x0' | 'y0' | 'z0', 'x1' | 'y1' | 'z1']> = { x: ['x0', 'x1'], y: ['y0', 'y1'], z: ['z0', 'z1'] }

/** Builds the parts of one template (with its copies and the parts inside it) in a frame. */
function buildTemplate(t: PartTemplate, f: Frame, options: Record<string, string>): Part[] {
  if (!holds(t.when, f, options)) return []
  const [x0, x1] = evalSpan(t.x, f.x0, f.x1, f)
  const [y0, y1] = evalSpan(t.y, f.y0, f.y1, f)
  const [z0, z1] = evalSpan(t.z, f.z0, f.z1, f)
  let boxes: Frame[] = [{ x0, x1, y0, y1, z0, z1 }]

  if (t.repeat) {
    const r = t.repeat
    const [k0, k1] = AXES[r.axis]
    const a = boxes[0]![k0]
    const b = boxes[0]![k1]
    const L = b - a
    const n = evalCount(r.count, L)
    const gap = r.gap ?? 0
    boxes = []
    for (let i = 0; i < n; i++) {
      const box = { x0, x1, y0, y1, z0, z1 }
      if (r.mode === 'fill') {
        const s = (L - (n - 1) * gap) / n
        box[k0] = a + i * (s + gap)
        box[k1] = box[k0] + s
      } else {
        const s = r.size === undefined ? 18 : evalLen(r.size, f, L)
        const opening = (L - n * s) / (n + 1)
        box[k0] = a + opening * (i + 1) + s * i
        box[k1] = box[k0] + s
      }
      boxes.push(box)
    }
  }

  let parts: Part[] = []
  for (const box of boxes) {
    if (box.x1 - box.x0 <= 0 || box.y1 - box.y0 <= 0 || box.z1 - box.z0 <= 0) continue
    const part: Part = { role: t.role, shape: t.shape, ...box, slot: t.slot }
    if (t.radius !== undefined) part.radius = t.radius
    if (t.taper !== undefined) part.taper = t.taper
    if (t.outline) part.outline = t.outline.map(([px, py]) => ({ x: box.x0 + evalLen(px, box, box.x1 - box.x0), y: box.y0 + evalLen(py, box, box.y1 - box.y0) }))
    const own = [part, ...(t.parts ?? []).flatMap((c) => buildTemplate(c, box, options))]
    if (t.tilt) {
      const tilt = { deg: t.tilt, y: (box.y0 + box.y1) / 2, z: box.z0 }
      for (const p of own) p.tilt = tilt
    }
    parts.push(...own)
  }

  if (t.mirror) {
    const cx = (f.x0 + f.x1) / 2
    const cy = (f.y0 + f.y1) / 2
    if (t.mirror === 'x' || t.mirror === 'xy') parts = withMirror(parts, (p) => mirrorX(p, cx))
    if (t.mirror === 'y' || t.mirror === 'xy') parts = withMirror(parts, (p) => mirrorY(p, cy))
  }
  if (t.around && t.around > 1) {
    const about = { x: (f.x0 + f.x1) / 2, y: (f.y0 + f.y1) / 2 }
    const n = t.around
    parts = parts.flatMap((p) => Array.from({ length: n }, (_, i) => ({ ...p, turn: { deg: (360 * i) / n + (p.turn?.deg ?? 0), about } })))
  }
  return parts
}

/** The parts and their mirrored copies (a part lying on the mirror line isn't doubled). */
function withMirror(parts: Part[], flip: (p: Part) => Part): Part[] {
  const out = [...parts]
  for (const p of parts) {
    const m = flip(p)
    if (Math.abs(m.x0 - p.x0) > 0.01 || Math.abs(m.y0 - p.y0) > 0.01 || (m.turn?.deg ?? 0) !== (p.turn?.deg ?? 0)) out.push(m)
  }
  return out
}

export function mirrorX(p: Part, cx: number): Part {
  const m: Part = { ...p, x0: 2 * cx - p.x1, x1: 2 * cx - p.x0 }
  if (p.outline) m.outline = p.outline.map((q) => ({ x: 2 * cx - q.x, y: q.y })).reverse()
  if (p.turn) m.turn = { deg: -p.turn.deg, about: { x: 2 * cx - p.turn.about.x, y: p.turn.about.y } }
  return m
}

function mirrorY(p: Part, cy: number): Part {
  const m: Part = { ...p, y0: 2 * cy - p.y1, y1: 2 * cy - p.y0 }
  if (p.outline) m.outline = p.outline.map((q) => ({ x: q.x, y: 2 * cy - q.y })).reverse()
  if (p.tilt) m.tilt = { deg: -p.tilt.deg, y: 2 * cy - p.tilt.y, z: p.tilt.z }
  if (p.turn) m.turn = { deg: -p.turn.deg, about: { x: p.turn.about.x, y: 2 * cy - p.turn.about.y } }
  return m
}

/** Builds a list of part templates in a w × d × h box with the given options. */
export function buildTemplates(templates: readonly PartTemplate[], w: number, d: number, h: number, options: Record<string, string>): Part[] {
  const frame = { x0: 0, x1: w, y0: 0, y1: d, z0: 0, z1: h }
  return templates.flatMap((t) => buildTemplate(t, frame, options))
}
