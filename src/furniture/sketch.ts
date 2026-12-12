import { bulgeForRadius, counterClockwise, cornerTurn, mapOutline, outlineBounds } from '../geometry/outline'
import { lineIntersection, segmentIntersection, signedArea } from '../geometry/segment'
import { pathLength } from '../geometry/shapes'
import { add, cross, dist, dot, mid, norm, perpLeft, rotate, scale, sub } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import type { Outline } from '../model/types'
import type { OutlineKind } from './catalogue'
import { normalizeAngle, wallReach } from './place'
import type { Face } from './place'

/**
 * Sketching furniture (D-019, D-038, D-055, D-056): one pen stroke tidied into an outline of straight
 * sides and circular arcs. The stroke is closed (a gap with a straight side, an overshoot trimmed),
 * split at its corners, and each piece fitted with a line or an arc. With Snap on, sides keep to 15°
 * steps from the page, a side drawn along a wall goes flush with it and lengths come out in whole
 * 10 mm; with Snap off the stroke is kept as drawn (lightly simplified). Pure: plan mm in, plan mm out.
 */

/** Lengths come out in steps of this, mm (D-056). */
export const GRID = 10
/** Sides keep to steps of this, degrees (D-038). */
export const STEP = 15
/** A stroke shorter than this (screen px) is a slip, not a sketch. */
export const MIN_STROKE_PX = 20

export interface SketchOptions {
  /** Screen px per mm: tolerances are judged on the screen, as the hand drew them. */
  zoom: number
  snap: boolean
  /** Wall faces a side can go flush against (Snap on). */
  faces?: readonly Face[]
}

export interface CleanSketch {
  kind: OutlineKind
  /** What a piece is built from: the tidied outline, or with Snap off the stroke as drawn. Plan mm, counter-clockwise. */
  outline: Outline
  /** The tidied outline (with Snap off, tidied without snapping): read for its kind and its sides. */
  shape: Outline
  /** Per side of `shape`: lying flush against a wall. */
  flush: boolean[]
  /** An oval's long axis (unit): a piece turns along it. */
  axis?: Vec2
}

type Seg =
  | { kind: 'line'; pts: Vec2[]; dir: Vec2; at: Vec2; flush: Face | null }
  | { kind: 'arc'; pts: Vec2[]; r: number; sign: number; major: boolean }

/** Tidies a stroke (plan mm) into an outline; null when it is too short or encloses nothing. */
export function cleanSketch(stroke: readonly Vec2[], opt: SketchOptions): CleanSketch | null {
  const px = 1 / opt.zoom
  const pts = dedupe(stroke, 0.5 * px)
  if (pts.length < 3 || pathLength(pts) < MIN_STROKE_PX * px) return null
  let loop = closeLoop(pts)
  if (signedArea(loop) < 0) loop = loop.reverse()
  const thin = minorExtent(loop)
  if (thin < 8 * px || Math.abs(signedArea(loop)) < (10 * px) ** 2) return null
  const perimeter = pathLength([...loop, loop[0]!])
  const ring = resample(loop, Math.max(1.5 * px, perimeter / 600))

  const round = roundShape(ring, px, opt.snap)
  let shape: Outline
  let flush: boolean[]
  let axis: Vec2 | undefined
  let kind: OutlineKind
  if (round) {
    shape = round.outline
    flush = shape.points.map(() => false)
    axis = round.axis
    kind = 'round'
  } else {
    let segs = segment(ring, px, perimeter)
    if (!segs) return null
    if (opt.snap) segs = snapLines(segs, opt.faces ?? [], wallReach(opt.zoom))
    segs = dropRounded(segs, px, perimeter)
    const corners = cornersOf(segs, px)
    if (opt.snap) roundLengths(segs, corners)
    const drawn = outlineOf(segs, corners, opt.snap)
    shape = counterClockwise(drawn)
    const along = segs.map((s) => s.kind === 'line' && s.flush !== null)
    // Reversed, side i is the old side n - 2 - i.
    const n = along.length
    flush = shape === drawn ? along : along.map((_, i) => along[(2 * n - 2 - i) % n]!)
    kind = kindOf(shape)
  }
  if (!valid(shape)) return null
  if (opt.snap) return { kind, outline: shape, shape, flush, axis }
  // Snap off (D-020): the stroke as drawn, lightly simplified.
  const drawn = closedSimplify(loop, 1.5 * px)
  if (drawn.length < 3) return null
  return { kind, outline: { points: drawn, bulge: drawn.map(() => 0) }, shape, flush, axis }
}

// ── The stroke ───────────────────────────────────────────────────────────────────────────────────────

function dedupe(pts: readonly Vec2[], gap: number): Vec2[] {
  const out: Vec2[] = []
  for (const q of pts) if (out.length === 0 || dist(out[out.length - 1]!, q) >= gap) out.push(q)
  return out
}

/**
 * The stroke as a closed ring (D-055): where its end runs back over its start, both overhanging ends
 * are cut off at the crossing; otherwise the ring closes with a straight side from the end to the start.
 */
function closeLoop(pts: Vec2[]): Vec2[] {
  const n = pts.length
  const total = pathLength(pts)
  const at = [0]
  for (let i = 1; i < n; i++) at.push(at[i - 1]! + dist(pts[i - 1]!, pts[i]!))
  const head = at.findIndex((s) => s > total * 0.35)
  for (let i = 0; i < head; i++) {
    for (let j = n - 2; j > i + 1 && at[j]! > total * 0.65; j--) {
      const x = segmentIntersection(pts[i]!, pts[i + 1]!, pts[j]!, pts[j + 1]!)
      if (x) return [x.point, ...pts.slice(i + 1, j + 1)]
    }
  }
  return pts
}

/** How wide the ring is across its narrowest principal axis. */
function minorExtent(pts: readonly Vec2[]): number {
  const { v, c } = principalAxes(pts)
  const vs = pts.map((q) => dot(sub(q, c), v))
  return Math.max(...vs) - Math.min(...vs)
}

function principalAxes(pts: readonly Vec2[]): { u: Vec2; v: Vec2; c: Vec2 } {
  const c = scale(
    pts.reduce((s, q) => add(s, q), { x: 0, y: 0 }),
    1 / pts.length,
  )
  let sxx = 0
  let syy = 0
  let sxy = 0
  for (const q of pts) {
    const d = sub(q, c)
    sxx += d.x * d.x
    syy += d.y * d.y
    sxy += d.x * d.y
  }
  const a = 0.5 * Math.atan2(2 * sxy, sxx - syy)
  const u = { x: Math.cos(a), y: Math.sin(a) }
  return { u, v: perpLeft(u), c }
}

/** Points evenly spaced round the closed ring, starting at its first point. */
function resample(loop: readonly Vec2[], step: number): Vec2[] {
  const ring = [...loop, loop[0]!]
  const out: Vec2[] = [loop[0]!]
  let carry = 0
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1]!
    const b = ring[i]!
    const l = dist(a, b)
    let t = step - carry
    while (t < l) {
      out.push(add(a, scale(sub(b, a), t / l)))
      t += step
    }
    carry = l - (t - step)
  }
  if (out.length > 1 && dist(out[out.length - 1]!, out[0]!) < step * 0.5) out.pop()
  return out
}

/** Douglas–Peucker round a closed ring: corner indices. */
function closedRdpIndices(ring: readonly Vec2[], eps: number): number[] {
  const n = ring.length
  let far = 0
  for (let i = 1; i < n; i++) if (dist(ring[i]!, ring[0]!) > dist(ring[far]!, ring[0]!)) far = i
  const out = new Set<number>([0, far])
  const rec = (i: number, j: number) => {
    // i < j along the ring (j may pass n: indices wrap)
    if (j - i < 2) return
    const a = ring[i % n]!
    const b = ring[j % n]!
    let worst = -1
    let worstD = eps
    for (let k = i + 1; k < j; k++) {
      const d = distToLine(ring[k % n]!, a, b)
      if (d > worstD) {
        worstD = d
        worst = k
      }
    }
    if (worst < 0) return
    out.add(worst % n)
    rec(i, worst)
    rec(worst, j)
  }
  rec(0, far)
  rec(far, n)
  return [...out].sort((a, b) => a - b)
}

function closedSimplify(loop: readonly Vec2[], eps: number): Vec2[] {
  return closedRdpIndices(loop, eps).map((i) => loop[i]!)
}

function distToLine(p: Vec2, a: Vec2, b: Vec2): number {
  const l = dist(a, b)
  if (l === 0) return dist(p, a)
  return Math.abs(cross(sub(b, a), sub(p, a))) / l
}

/** Turn at a corner, degrees (positive left), from the incoming and outgoing directions. */
function turnDeg(a: Vec2, b: Vec2): number {
  return (Math.atan2(cross(a, b), dot(a, b)) * 180) / Math.PI
}

// ── Round shapes ─────────────────────────────────────────────────────────────────────────────────────

/** A circle or an oval, when the ring is round all the way (no corners) — or null. */
function roundShape(ring: Vec2[], px: number, snap: boolean): { outline: Outline; axis?: Vec2 } | null {
  const { u, v, c } = principalAxes(ring)
  const us = ring.map((q) => dot(sub(q, c), u))
  const vs = ring.map((q) => dot(sub(q, c), v))
  const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)]
  let a = (u1 - u0) / 2
  let b = (v1 - v0) / 2
  if (a < 1e-9 || b < 1e-9) return null
  const cu = (u0 + u1) / 2
  const cv = (v0 + v1) / 2
  const radii = ring.map((_, i) => Math.hypot((us[i]! - cu) / a, (vs[i]! - cv) / b))
  const mean = radii.reduce((s, r) => s + r, 0) / radii.length
  const spread = Math.sqrt(radii.reduce((s, r) => s + (r - mean) ** 2, 0) / radii.length)
  if (spread > 0.065) return null
  // No sharp corner anywhere along it.
  const idx = closedRdpIndices(ring, Math.max(2 * px, 0.02 * Math.max(a, b)))
  for (let k = 0; k < idx.length; k++) {
    const p0 = ring[idx[(k - 1 + idx.length) % idx.length]!]!
    const p1 = ring[idx[k]!]!
    const p2 = ring[idx[(k + 1) % idx.length]!]!
    if (Math.abs(turnDeg(sub(p1, p0), sub(p2, p1))) > 50) return null
  }
  const centre = add(c, add(scale(u, cu), scale(v, cv)))
  let dir = u
  if (a < b) {
    ;[a, b] = [b, a]
    dir = v
  }
  if (a / b < 1.12) {
    let r = (a + b) / 2
    if (snap) r = (Math.max(GRID, Math.round((2 * r) / GRID) * GRID)) / 2
    return {
      outline: {
        points: [
          { x: centre.x - r, y: centre.y },
          { x: centre.x + r, y: centre.y },
        ],
        bulge: [r, r],
      },
    }
  }
  if (snap) {
    const deg = Math.round(((Math.atan2(dir.y, dir.x) * 180) / Math.PI) / STEP) * STEP
    dir = rotate({ x: 1, y: 0 }, deg)
    a = Math.round((2 * a) / GRID) * (GRID / 2)
    b = Math.max(GRID / 2, Math.round((2 * b) / GRID) * (GRID / 2))
  }
  return { outline: oval(centre, dir, a, b), axis: dir }
}

/**
 * An oval of four arcs (a four-centre oval) with half-axes a ≥ b along `dir` and across it: small arcs
 * at the ends of the long axis, curved like the ellipse there, and long flat arcs along the sides.
 */
export function oval(centre: Vec2, dir: Vec2, a: number, b: number): Outline {
  const r1 = (b * b) / a
  const r2 = (a * a - 2 * a * r1 + b * b) / (2 * (b - r1))
  // Where the arcs meet: on the line from the side arc's centre through the end arc's centre.
  const c1 = { x: a - r1, y: 0 }
  const c2 = { x: 0, y: b - r2 }
  const toward = norm(sub(c1, c2))
  const j = add(c2, scale(toward, r2)) // first quadrant
  const n = perpLeft(dir)
  const at = (x: number, y: number) => add(centre, add(scale(dir, x), scale(n, y)))
  const points = [at(j.x, -j.y), at(j.x, j.y), at(-j.x, j.y), at(-j.x, -j.y)]
  const bulge = [
    bulgeForRadius(points[0]!, points[1]!, r1, 1),
    bulgeForRadius(points[1]!, points[2]!, r2, 1),
    bulgeForRadius(points[2]!, points[3]!, r1, 1),
    bulgeForRadius(points[3]!, points[0]!, r2, 1),
  ]
  return { points, bulge }
}

// ── Corners, lines and arcs ──────────────────────────────────────────────────────────────────────────

/** A turn sharper than this (degrees) is a corner where the stroke is split. */
const SHARP = 32

/** The ring as lines and arcs, corner to corner; null if it comes out as fewer than two sides. */
function segment(ring: Vec2[], px: number, perimeter: number): Seg[] | null {
  const n = ring.length
  const size = perimeter / 4
  const idx = closedRdpIndices(ring, Math.max(2.5 * px, 0.008 * size))
  const turns = idx.map((i, k) => {
    const p0 = ring[idx[(k - 1 + idx.length) % idx.length]!]!
    const p2 = ring[idx[(k + 1) % idx.length]!]!
    return turnDeg(sub(ring[i]!, p0), sub(p2, ring[i]!))
  })
  let sharp = idx.filter((_, k) => Math.abs(turns[k]!) >= SHARP)
  if (sharp.length === 0) {
    // No corner at all (a blob): start at the sharpest turn there is.
    let best = 0
    for (let k = 1; k < idx.length; k++) if (Math.abs(turns[k]!) > Math.abs(turns[best]!)) best = k
    sharp = [idx[best]!]
  }
  const soft = new Map<number, number>()
  idx.forEach((i, k) => soft.set(i, Math.abs(turns[k]!)))
  let segs: Seg[] = []
  for (let k = 0; k < sharp.length; k++) {
    const i = sharp[k]!
    let j = sharp[(k + 1) % sharp.length]!
    if (j <= i) j += n
    const run: Vec2[] = []
    const softAt: { at: number; turn: number }[] = []
    for (let t = i; t <= j; t++) {
      run.push(ring[t % n]!)
      const s = soft.get(t % n)
      if (s !== undefined && t !== i && t !== j) softAt.push({ at: t - i, turn: s })
    }
    segs.push(...fitRun(run, softAt, px))
  }
  segs = mergeNeighbours(segs, px)
  segs = dropSmall(segs, px, perimeter)
  const lines = segs.filter((s) => s.kind === 'line').length
  if (segs.length < 2 || (segs.length === 2 && lines === 2)) return null
  return segs
}

const lineTol = (chord: number, px: number) => Math.max(3 * px, 0.025 * chord)
/** A side bowing less than this much of its length was meant straight. */
const BOWED = 0.08

/** A run between two corners as one line or arc, or split at its sharpest soft turn and tried again. */
function fitRun(run: Vec2[], softAt: { at: number; turn: number }[], px: number): Seg[] {
  const one = classify(run, px, softAt)
  if (one) return [one]
  let cut: number
  if (softAt.length > 0) cut = softAt.reduce((m, s) => (s.turn > m.turn ? s : m)).at
  else cut = farthest(run)
  if (cut <= 0 || cut >= run.length - 1) return [lineSeg(run)]
  const left = softAt.filter((s) => s.at < cut)
  const right = softAt.filter((s) => s.at > cut).map((s) => ({ at: s.at - cut, turn: s.turn }))
  return [...fitRun(run.slice(0, cut + 1), left, px), ...fitRun(run.slice(cut), right, px)]
}

function farthest(run: readonly Vec2[]): number {
  const a = run[0]!
  const b = run[run.length - 1]!
  let best = Math.floor(run.length / 2)
  let bestD = -1
  for (let i = 1; i < run.length - 1; i++) {
    const d = distToLine(run[i]!, a, b)
    if (d > bestD) {
      bestD = d
      best = i
    }
  }
  return best
}

/** The run as a single line or arc, if it fits one (else null). */
function classify(run: Vec2[], px: number, softAt: { at: number; turn: number }[] = []): Seg | null {
  const a = run[0]!
  const b = run[run.length - 1]!
  const chord = dist(a, b)
  if (run.length <= 3 || chord < 1e-9) return lineSeg(run)
  const lineDev = Math.max(...run.map((q) => distToLine(q, a, b)))
  const tol = lineTol(chord, px)
  if (lineDev <= tol) return lineSeg(run)
  const arc = fitArc(run)
  // An arc bows clearly: at least 8% of its length and 8 px on the screen (less is a line drawn bowed).
  if (arc && arc.dev <= tol && Math.abs(arc.sag) >= Math.max(BOWED * chord, 8 * px) && Math.abs(arc.sweep) < 1.9 * Math.PI) {
    // Two straight sides with a gentle bend fit an arc nearly as well; keep them straight when they fit
    // clearly better (a 15° bend stays a bend, D-038).
    const cut = softAt.length > 0 ? softAt.reduce((m, s) => (s.turn > m.turn ? s : m)).at : farthest(run)
    const l1 = run.slice(0, cut + 1)
    const l2 = run.slice(cut)
    const two = Math.max(dev(l1), dev(l2))
    if (!(two < 0.6 * arc.dev && two <= lineTol(Math.min(chordOf(l1), chordOf(l2)), px))) {
      return { kind: 'arc', pts: run, r: arc.r, sign: Math.sign(arc.sag), major: Math.abs(arc.sag) > chord / 2 }
    }
    return null
  }
  if (lineDev <= Math.max(4 * px, BOWED * chord)) return lineSeg(run)
  return null
}

const chordOf = (run: readonly Vec2[]) => dist(run[0]!, run[run.length - 1]!)
const dev = (run: readonly Vec2[]) => Math.max(0, ...run.map((q) => distToLine(q, run[0]!, run[run.length - 1]!)))

function lineSeg(run: Vec2[]): Seg {
  const { dir, at } = fitLine(run)
  return { kind: 'line', pts: run, dir, at, flush: null }
}

/** Best straight line through the points (total least squares), pointing from the first to the last. */
function fitLine(run: readonly Vec2[]): { dir: Vec2; at: Vec2 } {
  const { u, c } = principalAxes(run)
  const way = sub(run[run.length - 1]!, run[0]!)
  return { dir: dot(u, way) < 0 ? scale(u, -1) : u, at: c }
}

/**
 * The best circular arc from the run's first point to its last: its centre on their perpendicular
 * bisector, found by golden-section search. `sag` is the signed bow (positive to the right: outwards).
 */
function fitArc(run: readonly Vec2[]): { r: number; dev: number; sag: number; sweep: number } | null {
  const a = run[0]!
  const b = run[run.length - 1]!
  const c = dist(a, b)
  const h = c / 2
  const u = scale(sub(b, a), 1 / c)
  const right = { x: u.y, y: -u.x }
  const m = mid(a, b)
  let sag = 0
  for (const q of run) {
    const s = dot(sub(q, a), right)
    if (Math.abs(s) > Math.abs(sag)) sag = s
  }
  if (Math.abs(sag) < 1e-9) return null
  const cost = (t: number) => {
    const ctr = add(m, scale(right, t))
    const r = Math.hypot(h, t)
    let s = 0
    for (const q of run) s += (dist(q, ctr) - r) ** 2
    return s
  }
  const t0 = (sag * sag - h * h) / (2 * sag)
  const span = Math.abs(t0) * 0.6 + h * 0.5
  let lo = t0 - span
  let hi = t0 + span
  const g = (Math.sqrt(5) - 1) / 2
  let x1 = hi - g * (hi - lo)
  let x2 = lo + g * (hi - lo)
  let f1 = cost(x1)
  let f2 = cost(x2)
  for (let i = 0; i < 50; i++) {
    if (f1 < f2) {
      hi = x2
      x2 = x1
      f2 = f1
      x1 = hi - g * (hi - lo)
      f1 = cost(x1)
    } else {
      lo = x1
      x1 = x2
      f1 = f2
      x2 = lo + g * (hi - lo)
      f2 = cost(x2)
    }
  }
  const t = (lo + hi) / 2
  const ctr = add(m, scale(right, t))
  const r = Math.hypot(h, t)
  const d = Math.max(...run.map((q) => Math.abs(dist(q, ctr) - r)))
  // The bow of the fitted arc (not of the noisiest point).
  const bow = t + Math.sign(sag) * r
  const sweep = Math.sign(bow) * 4 * Math.atan((2 * Math.abs(bow)) / c)
  return { r, dev: d, sag: bow, sweep }
}

/** Neighbours that are one side drawn in two goes (a line in nearly the same direction, the same arc) become one. */
function mergeNeighbours(segs: Seg[], px: number): Seg[] {
  let out = segs
  let merged = true
  while (merged && out.length > 2) {
    merged = false
    for (let k = 0; k < out.length && out.length > 2; k++) {
      const a = out[k]!
      const b = out[(k + 1) % out.length]!
      if (a.kind !== b.kind) continue
      if (a.kind === 'line' && b.kind === 'line' && Math.abs(turnDeg(a.dir, b.dir)) > STEP / 2) continue
      if (a.kind === 'arc' && b.kind === 'arc' && a.sign !== b.sign) continue
      const pts = [...a.pts, ...b.pts.slice(1)]
      const one = classify(pts, px)
      if (!one || one.kind !== a.kind) continue
      out = replacePair(out, k, one)
      merged = true
    }
  }
  return out
}

function replacePair(segs: Seg[], k: number, one: Seg): Seg[] {
  if (k === segs.length - 1) return [one, ...segs.slice(1, -1)]
  return [...segs.slice(0, k), one, ...segs.slice(k + 2)]
}

/**
 * Very short sides are dropped and their neighbours meet where they were: a corner the hand rounded off
 * (turning the same way at both ends) up to 20 px, a hook or a step (turning back) up to 10 px.
 */
function dropSmall(segs: Seg[], px: number, perimeter: number): Seg[] {
  const way = (s: Seg) => norm(sub(s.pts[s.pts.length - 1]!, s.pts[0]!))
  let out = segs
  let dropped = true
  while (dropped && out.length > 3) {
    dropped = false
    let worst = -1
    for (let k = 0; k < out.length; k++) {
      const s = out[k]!
      const l = chordOf(s.pts)
      const prev = out[(k - 1 + out.length) % out.length]!
      const next = out[(k + 1) % out.length]!
      const rounding = Math.sign(turnDeg(way(prev), way(s))) === Math.sign(turnDeg(way(s), way(next)))
      const min = rounding ? Math.max(20 * px, 0.02 * perimeter) : Math.max(10 * px, 0.015 * perimeter)
      if (l < min && (worst < 0 || l < chordOf(out[worst]!.pts))) worst = k
    }
    if (worst < 0) break
    const n = out.length
    const s = out[worst]!
    const m = s.pts[Math.floor(s.pts.length / 2)]!
    const prev = out[(worst - 1 + n) % n]!
    const next = out[(worst + 1) % n]!
    const p2 = refit({ ...prev, pts: [...prev.pts.slice(0, -1), m] }, px)
    const n2 = refit({ ...next, pts: [m, ...next.pts.slice(1)] }, px)
    out = out.map((x, k) => (k === (worst - 1 + n) % n ? p2 : k === (worst + 1) % n ? n2 : x)).filter((_, k) => k !== worst)
    dropped = true
    out = mergeNeighbours(out, px)
  }
  return out
}

/**
 * Once the lines are straightened, a short line cutting across a corner (the hand rounding it off,
 * turning the same way at both ends) goes, and the lines either side meet in a corner.
 */
function dropRounded(segs: Seg[], px: number, perimeter: number): Seg[] {
  let out = segs
  for (;;) {
    const n = out.length
    if (n <= 3) return out
    const corners = cornersOf(out, px)
    const k = out.findIndex((s, k) => {
      const a = out[(k - 1 + n) % n]!
      const b = out[(k + 1) % n]!
      if (s.kind !== 'line' || a.kind !== 'line' || b.kind !== 'line' || s.flush) return false
      if (Math.abs(cross(a.dir, b.dir)) < Math.sin((20 * Math.PI) / 180)) return false
      const l = dist(corners[k]!, corners[(k + 1) % n]!)
      if (l >= Math.max(20 * px, 0.02 * perimeter)) return false
      return Math.sign(turnDeg(a.dir, s.dir)) === Math.sign(turnDeg(s.dir, b.dir))
    })
    if (k < 0) return out
    const a = out[(k - 1 + n) % n]! as Extract<Seg, { kind: 'line' }>
    const s = out[k]!
    out = out.map((x) => (x === a ? { ...a, pts: [...a.pts, ...s.pts.slice(1)] } : x)).filter((x) => x !== s)
  }
}

function refit(s: Seg, px: number): Seg {
  if (s.kind === 'line') return lineSeg(s.pts)
  const one = classify(s.pts, px)
  return one ?? s
}

// ── Snapping (Snap on, D-056) ────────────────────────────────────────────────────────────────────────

/**
 * Lines drawn along a wall go flush with it; every other line turns to the nearest 15° step, counted
 * from the page (or, when a side is flush with a wall that is not square to the page, from that wall).
 * Lines that end up in the same direction one after the other become one.
 */
function snapLines(segs: Seg[], faces: readonly Face[], reach: number): Seg[] {
  const centre = scale(
    segs.reduce((s, x) => add(s, x.pts[0]!), { x: 0, y: 0 }),
    1 / segs.length,
  )
  let base = 0
  let out: Seg[] = segs.map((s) => {
    if (s.kind !== 'line') return s
    const f = flushFace(s, faces, reach, centre)
    if (!f) return s
    const fd = norm(sub(f.b, f.a))
    const dir = dot(fd, s.dir) < 0 ? scale(fd, -1) : fd
    return { ...s, dir, at: f.a, flush: f }
  })
  const flushLines = out.filter((s): s is Extract<Seg, { kind: 'line' }> => s.kind === 'line' && s.flush !== null)
  if (flushLines.length > 0) {
    const longest = flushLines.reduce((m, s) => (chordOf(s.pts) > chordOf(m.pts) ? s : m))
    const deg = (Math.atan2(longest.dir.y, longest.dir.x) * 180) / Math.PI
    base = deg - Math.round(deg / STEP) * STEP
  }
  out = out.map((s) => {
    if (s.kind !== 'line' || s.flush) return s
    const deg = (Math.atan2(s.dir.y, s.dir.x) * 180) / Math.PI
    const snapped = Math.round((deg - base) / STEP) * STEP + base
    const dir = rotate({ x: 1, y: 0 }, snapped)
    // Through the middle of its points, in its new direction.
    const at = scale(
      s.pts.reduce((m, q) => add(m, q), { x: 0, y: 0 }),
      1 / s.pts.length,
    )
    return { ...s, dir, at }
  })
  // A short wobble between two lines going the same way (a kink, not a step) goes.
  let kinked = true
  while (kinked && out.length > 3) {
    kinked = false
    for (let k = 0; k < out.length; k++) {
      const n = out.length
      const a = out[(k - 1 + n) % n]!
      const s = out[k]!
      const b = out[(k + 1) % n]!
      if (a.kind !== 'line' || s.kind !== 'line' || b.kind !== 'line' || a.flush !== null && b.flush !== null) continue
      if (dot(a.dir, b.dir) < 0.9999 || dot(a.dir, s.dir) < Math.cos((31 * Math.PI) / 180)) continue
      const l = chordOf(s.pts)
      if (l > 0.25 * Math.min(chordOf(a.pts), chordOf(b.pts))) continue
      const pts = [...a.pts, ...s.pts.slice(1), ...b.pts.slice(1)]
      const flush = a.flush ?? b.flush
      const one: Seg = { kind: 'line', pts, dir: a.dir, at: flush ? (a.flush ? a.at : b.at) : weightedAt(a, b), flush }
      const ia = (k - 1 + n) % n
      const ib = (k + 1) % n
      out = out.flatMap((x, i) => (i === ia ? [one] : i === k || i === ib ? [] : [x]))
      if (ia > ib) out = [one, ...out.filter((x) => x !== one)]
      kinked = true
      break
    }
  }
  // Same direction one after the other: one line (kept on the wall if either half was flush).
  let merged = true
  while (merged && out.length > 2) {
    merged = false
    for (let k = 0; k < out.length && out.length > 2; k++) {
      const a = out[k]!
      const b = out[(k + 1) % out.length]!
      if (a.kind !== 'line' || b.kind !== 'line' || dot(a.dir, b.dir) < 0.9999) continue
      const pts = [...a.pts, ...b.pts.slice(1)]
      const flush = a.flush ?? b.flush
      const at = flush ? (a.flush ? a.at : b.at) : weightedAt(a, b)
      out = replacePair(out, k, { kind: 'line', pts, dir: a.dir, at, flush })
      merged = true
    }
  }
  return out
}

function weightedAt(a: Seg, b: Seg): Vec2 {
  const all = [...a.pts, ...b.pts]
  return scale(
    all.reduce((m, q) => add(m, q), { x: 0, y: 0 }),
    1 / all.length,
  )
}

/** The wall face a line was drawn along: parallel within 10°, within reach, the piece on its room side. */
function flushFace(s: Extract<Seg, { kind: 'line' }>, faces: readonly Face[], reach: number, centre: Vec2): Face | null {
  const a = s.pts[0]!
  const b = s.pts[s.pts.length - 1]!
  const m = s.at
  const length = dist(a, b)
  let best: { f: Face; d: number } | null = null
  for (const f of faces) {
    const fd = sub(f.b, f.a)
    const L = Math.hypot(fd.x, fd.y)
    if (L < 1) continue
    const u = scale(fd, 1 / L)
    if (Math.abs(cross(u, s.dir)) > Math.sin((10 * Math.PI) / 180)) continue
    // The piece stands on the face's room side, with this side towards the wall.
    if (dot(sub(centre, f.a), f.out) <= 0) continue
    const outward = { x: s.dir.y, y: -s.dir.x }
    if (dot(outward, f.out) > -0.9) continue
    const d = Math.abs(dot(sub(m, f.a), f.out))
    if (d > reach) continue
    // It runs along the face, not past its end.
    const t0 = dot(sub(a, f.a), u)
    const t1 = dot(sub(b, f.a), u)
    const overlap = Math.min(Math.max(t0, t1), L) - Math.max(Math.min(t0, t1), 0)
    if (overlap < 0.5 * length) continue
    if (!best || d < best.d) best = { f, d }
  }
  return best?.f ?? null
}

// ── Corners and whole lengths ────────────────────────────────────────────────────────────────────────

/** Where each side starts: lines meet where they cross; an arc's end sits on the line it meets. */
function cornersOf(segs: Seg[], px: number): Vec2[] {
  const n = segs.length
  return segs.map((s, k) => {
    const prev = segs[(k - 1 + n) % n]!
    const raw = s.pts[0]!
    if (prev.kind === 'line' && s.kind === 'line') {
      if (Math.abs(cross(prev.dir, s.dir)) > Math.sin((5 * Math.PI) / 180)) {
        const x = lineIntersection(prev.at, prev.dir, s.at, s.dir)
        const near = Math.max(20 * px, 0.5 * Math.min(chordOf(prev.pts), chordOf(s.pts)))
        if (x && dist(x, raw) <= near) return x
      }
      return onLine(raw, prev)
    }
    if (prev.kind === 'line') return onLine(raw, prev)
    if (s.kind === 'line') return onLine(raw, s)
    return raw
  })
}

function onLine(q: Vec2, s: Seg): Vec2 {
  if (s.kind !== 'line') return q
  return add(s.at, scale(s.dir, dot(sub(q, s.at), s.dir)))
}

const roundTo = (v: number) => Math.round(v / GRID) * GRID

/**
 * Whole 10 mm lengths (D-056). A shape whose sides are all square to one another (a rectangle, an L,
 * a desk with a curved front) is rounded on a grid lined up with its reference side — the one against
 * a wall, else the longest — so every length comes out whole. Otherwise each run of straight sides is
 * walked from that reference corner, each length rounded; arcs, or the last two sides, take up what
 * is left over so the outline still closes.
 */
function roundLengths(segs: Seg[], corners: Vec2[]): void {
  const n = segs.length
  const lines = segs.map((s, k) => ({ s, k })).filter((x) => x.s.kind === 'line')
  if (lines.length === 0) return
  const lengthOf = (k: number) => dist(corners[k]!, corners[(k + 1) % n]!)
  const flushOnes = lines.filter((x) => (x.s as Extract<Seg, { kind: 'line' }>).flush)
  const ref = (flushOnes.length > 0 ? flushOnes : lines).reduce((m, x) => (lengthOf(x.k) > lengthOf(m.k) ? x : m))
  const u = (ref.s as Extract<Seg, { kind: 'line' }>).dir
  const v = perpLeft(u)
  const square = lines.every(({ s }) => {
    const d = (s as Extract<Seg, { kind: 'line' }>).dir
    return Math.abs(dot(d, u)) > 0.9999 || Math.abs(dot(d, v)) > 0.9999
  })
  if (square) {
    roundOnGrid(segs, corners, ref.k, u, v)
    return
  }
  roundByWalking(segs, corners, ref.k)
}

function roundOnGrid(segs: Seg[], corners: Vec2[], refK: number, u: Vec2, v: Vec2): void {
  const n = segs.length
  const ref = segs[refK] as Extract<Seg, { kind: 'line' }>
  // The origin: the reference side's start (on a wall, it stays there).
  const o = corners[refK]!
  const across = segs
    .map((s, k) => ({ s, k }))
    .filter((x): x is { s: Extract<Seg, { kind: 'line' }>; k: number } => x.s.kind === 'line' && Math.abs(dot(x.s.dir, v)) > 0.9999)
  // A perpendicular flush side fixes the other axis.
  const fixedU = across.find((x) => x.s.flush)
  const uOrigin = fixedU ? dot(sub(fixedU.s.at, o), u) : 0
  const toGrid = (q: Vec2) => {
    const x = dot(sub(q, o), u) - uOrigin
    const y = dot(sub(q, o), v)
    return { x, y }
  }
  const fromGrid = (g: { x: number; y: number }) => add(o, add(scale(u, g.x + uOrigin), scale(v, g.y)))
  // Each line's offset on the grid: kept if flush, else rounded.
  const offsets = segs.map((s) => {
    if (s.kind !== 'line') return null
    const g = toGrid(s.at)
    const alongU = Math.abs(dot(s.dir, u)) > 0.9999
    const value = alongU ? g.y : g.x
    return { alongU, value: s.flush || s === ref ? value : roundTo(value) }
  })
  for (let k = 0; k < n; k++) {
    const prev = (k - 1 + n) % n
    const a = offsets[prev]
    const b = offsets[k]
    const g = toGrid(corners[k]!)
    let x = roundTo(g.x)
    let y = roundTo(g.y)
    if (a && b && a.alongU !== b.alongU) {
      // Two lines square to each other: where they cross.
      x = a.alongU ? b.value : a.value
      y = a.alongU ? a.value : b.value
    } else if (a || b) {
      // On one line (an arc's end): on that line, rounded along it.
      const l = (a ?? b)!
      if (l.alongU) y = l.value
      else x = l.value
    }
    corners[k] = fromGrid({ x, y })
  }
}

function roundByWalking(segs: Seg[], corners: Vec2[], refK: number): void {
  const n = segs.length
  const dirOf = (k: number) => (segs[k] as Extract<Seg, { kind: 'line' }>).dir
  const isLine = (k: number) => segs[k]!.kind === 'line'
  const hasArc = segs.some((s) => s.kind === 'arc')
  const out = corners.slice()
  if (!hasArc) {
    // One closed run of lines: walk from the reference corner, the last two sides closing it.
    let k = refK
    for (let step = 0; step < n - 2; step++, k = (k + 1) % n) {
      const next = (k + 1) % n
      out[next] = add(out[k]!, scale(dirOf(k), Math.max(GRID, roundTo(dist(corners[k]!, corners[next]!)))))
    }
    const k1 = k
    const k2 = (k + 1) % n
    const gap = sub(out[refK]!, out[k1]!)
    const d1 = dirOf(k1)
    const d2 = dirOf(k2)
    const det = cross(d1, d2)
    if (Math.abs(det) < 0.2) return
    const s = cross(gap, d2) / det
    const t = cross(d1, gap) / det
    if (s < GRID / 2 || t < GRID / 2) return
    out[k2] = add(out[k1]!, scale(d1, s))
    for (let i = 0; i < n; i++) corners[i] = out[i]!
    return
  }
  // Runs of lines between arcs: each walked from its reference corner (the reference side's start, or
  // the run's first corner); the arcs at either end take up the difference.
  for (let k = 0; k < n; k++) {
    if (!isLine(k) || isLine((k - 1 + n) % n)) continue
    const run: number[] = []
    for (let j = k; isLine(j) && run.length < n; j = (j + 1) % n) run.push(j)
    const anchorAt = run.includes(refK) ? run.indexOf(refK) : 0
    // Forward from the anchor.
    for (let i = anchorAt; i < run.length; i++) {
      const s = run[i]!
      const e = (s + 1) % n
      out[e] = add(out[s]!, scale(dirOf(s), roundTo(dist(corners[s]!, corners[e]!))))
    }
    // Back from the anchor.
    for (let i = anchorAt - 1; i >= 0; i--) {
      const s = run[i]!
      const e = (s + 1) % n
      out[s] = sub(out[e]!, scale(dirOf(s), roundTo(dist(corners[s]!, corners[e]!))))
    }
  }
  for (let i = 0; i < n; i++) corners[i] = out[i]!
}

// ── The outline ──────────────────────────────────────────────────────────────────────────────────────

function outlineOf(segs: Seg[], corners: Vec2[], snap: boolean): Outline {
  const n = segs.length
  const bulge = segs.map((s, k) => {
    if (s.kind === 'line') return 0
    const a = corners[k]!
    const b = corners[(k + 1) % n]!
    const h = dist(a, b) / 2
    let r = snap ? Math.max(GRID, roundTo(s.r)) : s.r
    r = Math.max(r, h)
    if (s.major) return s.sign * (r + Math.sqrt(Math.max(0, r * r - h * h)))
    return bulgeForRadius(a, b, r, s.sign)
  })
  return { points: corners.slice(), bulge }
}

/** A sensible outline: corners apart, sides not crossing back over one another. */
function valid(o: Outline): boolean {
  const n = o.points.length
  if (n < 2) return false
  for (let i = 0; i < n; i++) {
    if (dist(o.points[i]!, o.points[(i + 1) % n]!) < 1) return false
    if (!Number.isFinite(o.points[i]!.x) || !Number.isFinite(o.bulge[i]!)) return false
  }
  const b = outlineBounds(o)
  return b.maxX - b.minX >= 1 && b.maxY - b.minY >= 1
}

/** What the outline is, for finding catalogue pieces like it (D-035). */
export function kindOf(o: Outline): OutlineKind {
  const n = o.points.length
  if (o.bulge.some((b) => b !== 0)) return 'other'
  const turns = o.points.map((_, i) => cornerTurn(o, i))
  const square = turns.every((t) => Math.abs(Math.abs(t) - 90) <= 10)
  if (!square) return 'other'
  const left = turns.filter((t) => t > 0).length
  if (n === 4 && left === 4) return 'rectangle'
  if (n === 6 && left === 5) return 'l'
  return 'other'
}

// ── A piece from a sketch ────────────────────────────────────────────────────────────────────────────

/** Where a piece made from an outline stands, and the outline in its own frame (x 0…width, y 0…depth). */
export interface Framed {
  x: number
  y: number
  rotation: number
  width: number
  depth: number
  shape: Outline
}

/** The rotation that turns a piece's back (frame +y) to look along `out`. */
export function rotationFacing(out: Vec2): number {
  return normalizeAngle((Math.atan2(-out.x, out.y) * 180) / Math.PI)
}

/** How far a rotation is from square to the page the usual way round (0°), degrees. */
export function offPage(rotation: number): number {
  const r = normalizeAngle(rotation)
  return Math.min(r, 360 - r) + (r > 180 ? 0.001 : 0)
}

/** The outline seen from a piece turned to `rotation`: its box, centre and the outline in its frame. */
export function frameOutline(o: Outline, rotation: number): Framed {
  const local = mapOutline(o, (q) => rotate(q, -rotation))
  const b = outlineBounds(local)
  const shape: Outline = {
    points: local.points.map((q) => ({ x: Math.round(q.x - b.minX), y: Math.round(q.y - b.minY) })),
    bulge: local.bulge.map((v) => Math.round(v * 100) / 100),
  }
  const centre = rotate({ x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }, rotation)
  return {
    x: centre.x,
    y: centre.y,
    rotation: normalizeAngle(rotation),
    width: Math.max(1, Math.round(b.maxX - b.minX)),
    depth: Math.max(1, Math.round(b.maxY - b.minY)),
    shape,
  }
}

/**
 * Which way a piece made from the sketch faces: its back to the longest side against a wall, else to
 * its longest straight side (of those nearly as long, the one nearest the page's usual way round); an
 * oval along its long axis; a circle square to the page.
 */
export function backRotation(sk: CleanSketch): number {
  const o = sk.shape
  const n = o.points.length
  const sides = o.points.map((a, i) => {
    const b = o.points[(i + 1) % n]!
    const d = norm(sub(b, a))
    return { length: dist(a, b), straight: o.bulge[i] === 0, flush: sk.flush[i] ?? false, out: { x: d.y, y: -d.x } }
  })
  const pick = (cands: typeof sides) => {
    const longest = Math.max(...cands.map((s) => s.length))
    const near = cands.filter((s) => s.length >= longest * 0.95)
    return near.map((s) => rotationFacing(s.out)).reduce((m, r) => (offPage(r) < offPage(m) ? r : m))
  }
  const flush = sides.filter((s) => s.straight && s.flush)
  if (flush.length > 0) return pick(flush)
  if (sk.axis) {
    const out = perpLeft(sk.axis)
    const a = rotationFacing(out)
    const b = rotationFacing(scale(out, -1))
    return offPage(a) <= offPage(b) ? a : b
  }
  const straight = sides.filter((s) => s.straight)
  if (straight.length > 0) return pick(straight)
  return 0
}
