import { withChildren } from '../commands/furniture'
import { columnOutline } from '../commands/items'
import { isShown } from '../commands/layers'
import { planDrawing } from '../derive/drawing'
import type { RoomDrawing } from '../derive/drawing'
import { buildParts } from '../furniture/build'
import type { Part, Slot } from '../furniture/kit'
import { partPoints } from '../furniture/solid'
import { toPlan } from '../furniture/symbol'
import { convexHull } from '../geometry/clip'
import { viewFrame } from '../geometry/frames'
import type { Bounds, ViewFrame } from '../geometry/frames'
import { onFloor } from '../geometry/rooms'
import type { RoomSide } from '../geometry/rooms'
import { add, cross, dist, dot, mid, norm, perpLeft, scale, sub } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import { DEFAULT_WALL_HEIGHT } from '../model/project'
import type { Furniture, Id, Opening, Project, Wall } from '../model/types'
import { openingFigure } from './figures'
import type { ViewLine } from './figures'
import { paintOrder } from './paint'
import type { Box } from './paint'

/**
 * Interior elevations (M3, D-064 to D-078): made automatically from the model, one for each way a room's
 * walls face, and drawn flat (far things keep their true size) in view space — x along the drawing as
 * seen, y up. Everything here is derived and cached per project version, like the plan drawing.
 *
 * An elevation draws, looking one way from inside a room: every wall face turned towards the viewer
 * (the nearer in front), with its doors and windows; past a room divider or through a doorway with no
 * door, the room beyond up to its far wall (D-066, D-073); the side walls cut black at both ends; heavy
 * floor and ceiling lines (D-078); and the furniture in the half of the room nearer the wall, drawn
 * from its parts (D-072, D-076). Hidden layers aren't drawn (D-077).
 */

/** A direction gets its own elevation when the room's faces looking that way add up to this, mm (D-086). */
export const MIN_ELEVATION = 300
/** Faces within this many degrees look the same way. */
const SAME_LOOK = 0.1
/** A face is seen when it turns towards the viewer by more than this (cosine). */
const FACING = 0.01
/** Probes for the room beyond go this far past a divider or a wall, mm. */
const PROBE = 50

/** One elevation of a room: which way it looks, and what it is called. */
export interface ElevationRef {
  roomId: Id
  /** The way it looks, as a compass bearing: degrees clockwise from north (plan up), to 0.1°. */
  bearing: number
  /** The way it looks, a unit plan vector. */
  look: Vec2
  /** "north wall", "wall at 30°" (D-087). */
  title: string
  /** The faces it looks square at, longest first (highlighted on the plan, D-065). */
  faces: [Vec2, Vec2][]
}

interface PrimBase {
  /** Outline in the drawing (x along, y up). */
  poly: Vec2[]
  box: Box
  /** Outline in plan, convex (two points for a wall face). */
  ring: Vec2[]
  top: number
  far0: number
  far1: number
}

/** A part of a piece of furniture; `edges` are corners seen between two of its faces (a box turned to the view). */
export interface PartPrim extends PrimBase {
  kind: 'part'
  piece: Id
  /** What the part is (top, leg, shelf…). */
  role: string
  slot: Slot
  edges: [Vec2, Vec2][]
}

/** A column in the room, floor to ceiling (D-089). */
export interface ColumnPrim extends PrimBase {
  kind: 'column'
  id: Id
  edges: [Vec2, Vec2][]
}

/** A wall face (or a short connector face) seen from the room, with its doors and windows. */
export interface SurfacePrim extends PrimBase {
  kind: 'surface'
  walls: Id[]
  openings: OpeningView[]
  /** Doorless openings in it: the room beyond, seen through them. */
  throughs: Through[]
}

/** Past a room divider: the room beyond. */
export interface ThroughPrim extends PrimBase {
  kind: 'through'
  through: Through
}

export type Prim = PartPrim | ColumnPrim | SurfacePrim | ThroughPrim

export interface OpeningView {
  id: Id
  box: Box
  lines: ViewLine[]
  glass: Vec2[][]
}

/** The room beyond a divider or a doorless opening, drawn only inside `clip`. */
export interface Through {
  roomId: Id
  clip: Box
  prims: Prim[]
}

export interface ElevationDrawing {
  ref: ElevationRef
  frame: ViewFrame
  /** The ceiling line's height: the room's tallest wall (D-078). */
  ceiling: number
  /** Everything seen, in the order it is drawn. */
  prims: Prim[]
  /** The side walls cut at each end: solid black (D-074). */
  cuts: Vec2[][]
  /** Floor and ceiling lines. */
  lines: ViewLine[]
  /** The room's inside extent across the drawing: from corner to corner (D-079). */
  inside: { minX: number; maxX: number }
  bounds: Bounds
}

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']

/** The compass bearing of a plan direction, degrees clockwise from north. */
export const bearingOf = (v: Vec2): number => ((Math.atan2(v.x, v.y) * 180) / Math.PI + 360) % 360

/** How far apart two bearings are, degrees (0–180). */
export const angleGap = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 360
  return Math.min(d, 360 - d)
}

/** "north-east wall" within 1° of a compass point, otherwise "wall at 30°" (D-087). */
export function elevationTitle(bearing: number): string {
  const k = Math.round(bearing / 45)
  if (angleGap(bearing, k * 45) <= 1) return `${COMPASS[k % 8]} wall`
  return `wall at ${Math.round(bearing) % 360}°`
}

const allSides = (rd: RoomDrawing): RoomSide[] => [...rd.shape.sides, ...rd.shape.holes.flatMap((h) => h.sides)]
const rings = (rd: RoomDrawing): RoomSide[][] => [rd.shape.sides, ...rd.shape.holes.map((h) => h.sides)]

/** The way a side's face looks into the room, reversed: the look of the elevation that sees it square on. */
const lookAt = (s: RoomSide): Vec2 => scale(perpLeft(norm(sub(s.b, s.a))), -1)

function elevationsOf(rd: RoomDrawing): ElevationRef[] {
  const groups: { bearing: number; look: Vec2; length: number; longest: number; faces: [Vec2, Vec2][] }[] = []
  for (const s of allSides(rd)) {
    const length = dist(s.a, s.b)
    if (length < 1) continue
    const look = lookAt(s)
    const bearing = bearingOf(look)
    let g = groups.find((x) => angleGap(x.bearing, bearing) < SAME_LOOK)
    if (!g) {
      g = { bearing, look, length: 0, longest: 0, faces: [] }
      groups.push(g)
    }
    g.length += length
    g.faces.push([s.a, s.b])
    if (length > g.longest) Object.assign(g, { longest: length, bearing, look })
  }
  return groups
    .filter((g) => g.length >= MIN_ELEVATION)
    .map((g) => {
      const bearing = (Math.round(g.bearing * 10) / 10) % 360
      return { roomId: rd.room.id, bearing, look: g.look, title: elevationTitle(bearing), faces: g.faces.sort((a, b) => dist(b[0], b[1]) - dist(a[0], a[1])) }
    })
    .sort((a, b) => a.bearing - b.bearing)
}

const refsCache = new WeakMap<Project, Map<Id, ElevationRef[]>>()

/** Each room's elevations, clockwise from north (D-064, D-065). */
export function roomElevations(p: Project): Map<Id, ElevationRef[]> {
  let m = refsCache.get(p)
  if (!m) {
    m = new Map()
    for (const rd of planDrawing(p).rooms) m.set(rd.room.id, elevationsOf(rd))
    refsCache.set(p, m)
  }
  return m
}

/** A room's elevation looking nearest to `bearing` (its first, from north, when none is given). */
export function elevationOf(p: Project, roomId: Id | null, bearing: number | null): ElevationRef | null {
  if (!roomId) return null
  const refs = roomElevations(p).get(roomId)
  if (!refs || refs.length === 0) return null
  if (bearing === null) return refs[0]!
  return refs.reduce((best, r) => (angleGap(r.bearing, bearing) < angleGap(best.bearing, bearing) ? r : best))
}

// ── Drawing ─────────────────────────────────────────────────────────────────────────────────

interface Ctx {
  p: Project
  frame: ViewFrame
  rooms: RoomDrawing[]
  openingsByWall: Map<Id, Opening[]>
  show: { walls: boolean; openings: boolean; furniture: boolean }
}

const drawingCache = new WeakMap<Project, Map<string, ElevationDrawing | null>>()

/** The elevation of a room looking nearest to `bearing`, built once per project version. */
export function elevationDrawing(p: Project, roomId: Id, bearing: number): ElevationDrawing | null {
  let m = drawingCache.get(p)
  if (!m) {
    m = new Map()
    drawingCache.set(p, m)
  }
  const key = `${roomId}:${bearing}`
  if (!m.has(key)) m.set(key, build(p, roomId, bearing))
  return m.get(key)!
}

function build(p: Project, roomId: Id, bearing: number): ElevationDrawing | null {
  const ref = elevationOf(p, roomId, bearing)
  const rooms = planDrawing(p).rooms
  const rd = rooms.find((r) => r.room.id === roomId)
  if (!ref || !rd) return null
  const frame = viewFrame(ref.look)
  const openingsByWall = new Map<Id, Opening[]>()
  for (const o of Object.values(p.openings)) openingsByWall.set(o.wallId, [...(openingsByWall.get(o.wallId) ?? []), o])
  const ctx: Ctx = {
    p,
    frame,
    rooms,
    openingsByWall,
    show: { walls: isShown(p, 'walls'), openings: isShown(p, 'openings'), furniture: isShown(p, 'furniture') },
  }
  const { u, n } = frame
  const xs = rd.shape.net.map((q) => dot(q, u))
  const fs = rd.shape.net.map((q) => dot(q, n))
  const hMin = Math.min(...xs)
  const hMax = Math.max(...xs)
  // The half of the room nearer the wall in view (D-072).
  const fMid = (Math.min(...fs) + Math.max(...fs)) / 2
  const ceiling = ceilingOf(p, rd)

  const prims: Prim[] = [...(ctx.show.walls ? surfaces(ctx, rd, ceiling, true) : []), ...contents(ctx, rd, ceiling, fMid)]
  const ordered = paintOrder(prims, n)

  const cuts: Vec2[][] = []
  const lines: ViewLine[] = []
  let left = hMin
  let right = hMax
  if (ctx.show.walls) {
    for (const end of [-1, 1] as const) {
      const band = cutBand(ctx, rd, end < 0 ? hMin : hMax)
      if (!band) continue
      const x = end < 0 ? hMin : hMax
      const x2 = x + end * band.width
      cuts.push(rect({ minX: Math.min(x, x2), maxX: Math.max(x, x2), minY: 0, maxY: band.height }))
      if (end < 0) left = x2
      else right = x2
    }
    lines.push({ points: [{ x: left, y: 0 }, { x: right, y: 0 }], weight: 'heavy' }, { points: [{ x: left, y: ceiling }, { x: right, y: ceiling }], weight: 'heavy' })
  }

  const bounds = { minX: left, minY: 0, maxX: right, maxY: ceiling }
  const grow = (b: Box) => {
    bounds.minX = Math.min(bounds.minX, b.minX)
    bounds.minY = Math.min(bounds.minY, b.minY)
    bounds.maxX = Math.max(bounds.maxX, b.maxX)
    bounds.maxY = Math.max(bounds.maxY, b.maxY)
  }
  for (const q of ordered) grow(q.kind === 'through' ? q.through.clip : q.box)
  for (const c of cuts) grow(boxOf(c))
  return { ref, frame, ceiling, prims: ordered, cuts, lines, inside: { minX: hMin, maxX: hMax }, bounds }
}

/** The ceiling line: the height of the room's tallest wall (D-078). */
function ceilingOf(p: Project, rd: RoomDrawing): number {
  let h = 0
  for (const s of allSides(rd)) if (s.wallId && !s.separator) h = Math.max(h, p.walls[s.wallId]?.height ?? 0)
  return h || DEFAULT_WALL_HEIGHT
}

const solidWall = (p: Project, s: RoomSide): Wall | null => (s.wallId && !s.separator ? (p.walls[s.wallId] ?? null) : null)

/**
 * The wall faces of a room turned towards the viewer, each straight run of one wall height as one
 * surface (a wall split at a T-junction draws as one), with its doors and windows. Room dividers, and
 * with `deep` doorless openings, look through to the room beyond.
 */
function surfaces(ctx: Ctx, rd: RoomDrawing, ceiling: number, deep: boolean): Prim[] {
  const { p, frame } = ctx
  const { u, n } = frame
  const out: Prim[] = []
  for (const ring of rings(rd)) {
    const k = ring.length
    // A connector between two faces (a step, a free end) stands as high as the walls beside it.
    const heightAt = (i: number): number => {
      const s = ring[i]!
      if (s.separator) return ceiling
      const w = solidWall(p, s)
      if (w) return w.height
      const around = [ring[(i - 1 + k) % k]!, ring[(i + 1) % k]!].map((x) => solidWall(p, x)?.height ?? 0)
      return Math.max(...around) || ceiling
    }
    type Run = { a: Vec2; b: Vec2; dir: Vec2; walls: Id[]; kind: 'wall' | 'connector' | 'separator'; height: number }
    const joins = (r: Run, s: Run) => r.kind === s.kind && r.height === s.height && dist(r.b, s.a) < 0.5 && Math.abs(cross(r.dir, s.dir)) < 1e-3 && dot(r.dir, s.dir) > 0
    const runs: Run[] = []
    ring.forEach((s, i) => {
      const dir = norm(sub(s.b, s.a))
      if (dot(perpLeft(dir), n) >= -FACING) return // turned away, or seen edge on
      const run: Run = { a: s.a, b: s.b, dir, walls: s.wallId ? [s.wallId] : [], kind: s.separator ? 'separator' : s.wallId ? 'wall' : 'connector', height: heightAt(i) }
      const last = runs.at(-1)
      if (last && joins(last, run)) {
        last.b = run.b
        last.walls.push(...run.walls)
      } else runs.push(run)
    })
    if (runs.length > 1 && joins(runs.at(-1)!, runs[0]!)) {
      const first = runs.shift()!
      runs.at(-1)!.b = first.b
      runs.at(-1)!.walls.push(...first.walls)
    }

    for (const r of runs) {
      const x0 = dot(r.a, u)
      const x1 = dot(r.b, u)
      const box = { minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minY: 0, maxY: r.height }
      const base = { ring: [r.a, r.b], top: 0, far0: Math.min(dot(r.a, n), dot(r.b, n)), far1: Math.max(dot(r.a, n), dot(r.b, n)) }
      if (r.kind === 'separator') {
        if (!deep) continue
        const probe = add(mid(r.a, r.b), scale(perpLeft(r.dir), -PROBE))
        const through = throughAt(ctx, rd, probe, { ...box, maxY: ceiling })
        if (through) out.push({ kind: 'through', ...base, box: through.clip, poly: rect(through.clip), through })
        continue
      }
      const surface: SurfacePrim = { kind: 'surface', ...base, box, poly: rect(box), walls: r.walls, openings: [], throughs: [] }
      if (ctx.show.openings) {
        for (const id of r.walls) {
          const w = p.walls[id]
          for (const o of ctx.openingsByWall.get(id) ?? []) if (w) openingView(ctx, rd, surface, r.dir, w, o, deep)
        }
      }
      out.push(surface)
    }
  }
  return out
}

/** A door, window or opening on a surface; a doorless one also looks through to the room beyond. */
function openingView(ctx: Ctx, rd: RoomDrawing, surface: SurfacePrim, faceDir: Vec2, w: Wall, o: Opening, deep: boolean): void {
  const { p, frame } = ctx
  const A = p.nodes[w.a]
  const B = p.nodes[w.b]
  if (!A || !B) return
  const length = dist(A, B)
  const dirW = norm(sub(B, A))
  const at = Math.min(length, Math.max(0, o.offset))
  const ja = add(A, scale(dirW, at - o.width / 2))
  const jb = add(A, scale(dirW, at + o.width / 2))
  const xa = dot(ja, frame.u)
  const xb = dot(jb, frame.u)
  const left = Math.min(xa, xb)
  // A face seen at an angle is narrower in the drawing.
  const k = Math.abs(dot(dirW, frame.u))
  const figure = openingFigure(o, (o.hinge === 'a') === xa < xb)
  const place = (q: Vec2): Vec2 => ({ x: left + q.x * k, y: q.y })
  const box = { minX: left, maxX: left + o.width * k, minY: o.sill, maxY: o.sill + o.height }
  surface.openings.push({ id: o.id, box, lines: figure.lines.map((l) => ({ ...l, points: l.points.map(place) })), glass: figure.glass.map((g) => g.map(place)) })
  if (o.kind !== 'opening' || !deep) return
  const probe = add(add(A, scale(dirW, at)), scale(perpLeft(faceDir), -(w.thickness / 2 + PROBE)))
  const clip = { minX: Math.max(box.minX, surface.box.minX), maxX: Math.min(box.maxX, surface.box.maxX), minY: box.minY, maxY: Math.min(box.maxY, surface.box.maxY) }
  if (clip.maxX - clip.minX < 1 || clip.maxY - clip.minY < 1) return
  const through = throughAt(ctx, rd, probe, clip)
  if (through) surface.throughs.push(through)
}

/** The room beyond (the one whose floor `probe` is on), up to its far wall, with no further look-through. */
function throughAt(ctx: Ctx, from: RoomDrawing, probe: Vec2, clip: Box): Through | null {
  const beyond = ctx.rooms.find((r) => r.room.id !== from.room.id && onFloor(probe, r.shape))
  if (!beyond) return null
  const ceiling = ceilingOf(ctx.p, beyond)
  const prims = [...(ctx.show.walls ? surfaces(ctx, beyond, ceiling, false) : []), ...contents(ctx, beyond, ceiling, -Infinity)]
  return { roomId: beyond.room.id, clip, prims: paintOrder(prims, ctx.frame.n) }
}

/**
 * The furniture and columns of a room that reach `fMid` or beyond along the look (into the half of the
 * room nearer the wall in view): a piece is shown whole, and what sits on it whenever it is (D-072, D-089).
 */
function contents(ctx: Ctx, rd: RoomDrawing, ceiling: number, fMid: number): Prim[] {
  const { p, frame } = ctx
  const out: Prim[] = []
  if (ctx.show.furniture) {
    const here = Object.values(p.furniture).filter((f) => onFloor(f, rd.shape))
    const ids = new Set(here.map((f) => f.id))
    const shown = new Set<Id>()
    for (const f of here) {
      if (f.on && ids.has(f.on)) continue // goes with the piece it sits on
      if (projectPiece(f, frame).some((q) => q.far1 >= fMid)) for (const id of withChildren(p, [f.id])) shown.add(id)
    }
    for (const id of shown) {
      const f = p.furniture[id]
      if (f) for (const q of projectPiece(f, frame)) out.push({ kind: 'part', piece: id, ...q })
    }
  }
  if (ctx.show.walls) {
    for (const c of Object.values(p.columns)) {
      if (!onFloor(c, rd.shape)) continue
      const outline = columnOutline(c)
      if (Math.max(...outline.map((q) => dot(q, frame.n))) < fMid) continue
      const s = solidOf([...outline.map((q) => ({ p: q, z: 0 })), ...outline.map((q) => ({ p: q, z: ceiling }))], frame, true)
      out.push({ kind: 'column', id: c.id, ...s })
    }
  }
  return out
}

interface Solid extends PrimBase {
  edges: [Vec2, Vec2][]
}

/** A convex solid seen along the look: its outline, plan outline, extent, and the corners seen between its faces (`upright`: straight-sided). */
function solidOf(pts: { p: Vec2; z: number }[], frame: ViewFrame, upright: boolean): Solid {
  const { u, n } = frame
  const ring = convexHull(pts.map((q) => q.p))
  const poly = convexHull(pts.map((q) => ({ x: dot(q.p, u), y: q.z })))
  const fars = ring.map((q) => dot(q, n))
  const zs = pts.map((q) => q.z)
  const z0 = Math.min(...zs)
  const z1 = Math.max(...zs)
  const edges: [Vec2, Vec2][] = []
  if (upright && ring.length >= 3) {
    // A corner between two faces both turned to the viewer is seen as an upright line.
    const k = ring.length
    const facing = (i: number) => {
      const e = sub(ring[(i + 1) % k]!, ring[i]!)
      const l = Math.hypot(e.x, e.y)
      return l > 1e-6 && (e.y * n.x - e.x * n.y) / l < -FACING
    }
    for (let i = 0; i < k; i++) {
      if (!facing((i - 1 + k) % k) || !facing(i)) continue
      const x = dot(ring[i]!, u)
      edges.push([{ x, y: z0 }, { x, y: z1 }])
    }
  }
  return { poly, box: boxOf(poly), ring, top: z1, far0: Math.min(...fars), far1: Math.max(...fars), edges }
}

type Projected = Solid & { slot: Slot; role: string }

const projectionCache = new WeakMap<Furniture, Map<string, Projected[]>>()

/** A piece's parts seen along the look, built once per piece object and look (a drag only redoes the piece that moves). */
function projectPiece(f: Furniture, frame: ViewFrame): Projected[] {
  const key = `${frame.n.x},${frame.n.y}`
  let m = projectionCache.get(f)
  if (!m) {
    m = new Map()
    projectionCache.set(f, m)
  }
  let out = m.get(key)
  if (!out) {
    const at = toPlan(f)
    out = buildParts(f).map((part: Part) => {
      const pts = partPoints(part).map((q) => ({ p: at(q), z: q.z + f.elevation }))
      const upright = !part.tilt && (part.shape === 'box' || part.shape === 'prism')
      return { ...solidOf(pts, frame, upright), slot: part.slot, role: part.role }
    })
    m.set(key, out)
  }
  return out
}

/**
 * The side wall cut at one end of the drawing (at x = `x`): the solid wall through the room's extreme
 * point there that runs most nearly along the look, as wide as its thickness seen across (D-074).
 */
function cutBand(ctx: Ctx, rd: RoomDrawing, x: number): { width: number; height: number } | null {
  const { p, frame } = ctx
  let best: { w: Wall; along: number } | null = null
  for (const s of rd.shape.sides) {
    const w = solidWall(p, s)
    if (!w) continue
    if (Math.abs(dot(s.a, frame.u) - x) > 1 && Math.abs(dot(s.b, frame.u) - x) > 1) continue
    const along = Math.abs(dot(norm(sub(s.b, s.a)), frame.n))
    if (along > 0.05 && (!best || along > best.along)) best = { w, along }
  }
  if (!best) return null
  return { width: Math.min(3 * best.w.thickness, best.w.thickness / best.along), height: best.w.height }
}

export function rect(b: Box): Vec2[] {
  return [
    { x: b.minX, y: b.minY },
    { x: b.maxX, y: b.minY },
    { x: b.maxX, y: b.maxY },
    { x: b.minX, y: b.maxY },
  ]
}

function boxOf(pts: readonly Vec2[]): Box {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const q of pts) {
    minX = Math.min(minX, q.x)
    minY = Math.min(minY, q.y)
    maxX = Math.max(maxX, q.x)
    maxY = Math.max(maxY, q.y)
  }
  return { minX, minY, maxX, maxY }
}
