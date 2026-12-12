import { withChildren } from '../commands/furniture'
import { columnOutline } from '../commands/items'
import { entryOf } from '../furniture/catalogue'
import { pieceSymbol } from '../furniture/symbol'
import type { Slot } from '../furniture/kit'
import { clipToSlab, overlapArea } from '../geometry/clip'
import { components, findFaces } from '../geometry/graph/faces'
import { rectangleSize, roomShapes, simplify } from '../geometry/rooms'
import type { RoomShape } from '../geometry/rooms'
import { inRoom, onFloor } from '../geometry/rooms'
import { pointInPolygon, signedArea } from '../geometry/segment'
import { add, dist, norm, perpLeft, scale, sub } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import { polygonPath } from '../geometry/walls/joins'
import type { Id, Opening, Project, Room } from '../model/types'
import { wallGeometry } from './plan'

/**
 * Everything the floor plan draws, derived from the model (D-004) and cached per project version.
 * Plan conventions: walls cut at about 1.2 m as solid poché; doors with leaf and swing; windows with
 * glass lines (dashed when above the cut); room labels with name, area and inside size (D-027).
 */

/** Windows whose sill is above this height are not cut by the plan's cut plane: drawn dashed. */
export const CUT_HEIGHT = 1200

export interface Polyline {
  points: Vec2[]
  closed?: boolean
  dashed?: boolean
}

export interface OpeningSymbol {
  id: Id
  lines: Polyline[]
  /** The opening's footprint, for hit testing and highlighting. */
  outline: Vec2[]
}

export interface RoomDrawing {
  room: Room
  shape: RoomShape
  /** Inside width × depth if the room is a rectangle. */
  size: { width: number; depth: number } | null
  /** Inside faces to dimension (both directions for a rectangle; every edge otherwise). */
  dims: [Vec2, Vec2][]
  /** Where the label goes: the automatic spot, or where it was moved to if that is on the floor (D-037). */
  label: Vec2
}

export interface DimLine {
  a: Vec2
  b: Vec2
  /** Which side the line is drawn on, as a unit normal (plan). */
  side: Vec2
  /** Offset from the measured line, mm, before the screen offset is added. */
  offset: number
}

/** One part of a piece of furniture seen from above (D-044). */
export interface FurniturePart {
  /** The piece. */
  id: Id
  outline: Vec2[]
  /** Height of the part's top above the floor: parts are drawn lowest first. */
  top: number
  slot: Slot
  /** The piece is above the cut plane. */
  dashed: boolean
}

/**
 * A piece hidden under a higher part of another piece (D-053): a tower under a desk top. It is drawn
 * hatched inside that part's outline, right after the part, so what stands higher still covers it.
 */
export interface HiddenPiece {
  /** The hidden piece. */
  id: Id
  /** Its own top view: its parts' outlines, lowest top first. */
  view: Vec2[][]
  /** The part over it (of another piece): the hatch is drawn inside this outline. */
  cover: Vec2[]
  /** That part's index in `furniture`. */
  after: number
}

export interface PlanDrawing {
  poche: string
  openings: OpeningSymbol[]
  rooms: RoomDrawing[]
  columns: { id: Id; outline: Vec2[] }[]
  outside: DimLine[]
  /** Every part of every piece of furniture, lowest top first (so higher parts cover lower ones). */
  furniture: FurniturePart[]
  /** Pieces that show through what covers them, each once per covering part (D-053). */
  hidden: HiddenPiece[]
}

const cache = new WeakMap<Project, PlanDrawing>()

export function planDrawing(p: Project): PlanDrawing {
  let d = cache.get(p)
  if (!d) {
    d = build(p)
    cache.set(p, d)
  }
  return d
}

function build(p: Project): PlanDrawing {
  const geometry = wallGeometry(p)
  const openingsByWall = new Map<Id, Opening[]>()
  for (const o of Object.values(p.openings)) openingsByWall.set(o.wallId, [...(openingsByWall.get(o.wallId) ?? []), o])

  // Poché: every wall outline, cut where doors and windows pass through the cut plane.
  const pieces: string[] = []
  for (const g of geometry.values()) {
    const cuts = (openingsByWall.get(g.id) ?? [])
      .filter((o) => o.sill < CUT_HEIGHT)
      .map((o) => [o.offset - o.width / 2, o.offset + o.width / 2] as const)
      .sort((x, y) => x[0] - y[0])
    if (cuts.length === 0) {
      pieces.push(polygonPath(g.polygon))
      continue
    }
    let from = -Infinity
    for (const [s, e] of cuts) {
      const part = clipToSlab(g.polygon, g.a, g.dir, from, s)
      if (part.length >= 3) pieces.push(polygonPath(part))
      from = Math.max(from, e)
    }
    const last = clipToSlab(g.polygon, g.a, g.dir, from, Infinity)
    if (last.length >= 3) pieces.push(polygonPath(last))
  }

  const openings: OpeningSymbol[] = []
  for (const o of Object.values(p.openings)) {
    const g = geometry.get(o.wallId)
    if (g) openings.push(openingSymbol(o, g.a, g.dir, g.thickness / 2))
  }

  const shapes = roomShapes(p)
  const rooms: RoomDrawing[] = []
  for (const shape of shapes) {
    const room = Object.values(p.rooms).find((r) => inRoom(r.anchor, shape))
    if (!room) continue
    const size = rectangleSize(shape.net)
    rooms.push({ room, shape, size, dims: insideDims(shape, size), label: labelSpot(room, shape) })
  }

  const columns = Object.values(p.columns).map((c) => ({ id: c.id, outline: columnOutline(c) }))
  for (const c of columns) pieces.push(polygonPath(c.outline))

  const furniture = furnitureParts(p)
  return { poche: pieces.join(''), openings, rooms, columns, outside: outsideDims(p), furniture, hidden: hiddenPieces(p, furniture) }
}

/** Every furniture part, sorted by the height of its top; the ones above the cut plane last. */
function furnitureParts(p: Project): FurniturePart[] {
  const out: FurniturePart[] = []
  for (const f of Object.values(p.furniture ?? {})) {
    const s = pieceSymbol(f)
    for (const part of s.parts) out.push({ id: f.id, outline: part.outline, top: part.top, slot: part.slot, dashed: s.dashed })
  }
  return out.sort((a, b) => Number(a.dashed) - Number(b.dashed) || a.top - b.top)
}

/** Pieces that only touch don't hide each other: they have to overlap by more than this, mm². */
const MIN_OVERLAP = 400

/**
 * What shows through (D-053): every piece drawn as a top view, except a rug, under each higher part of
 * another piece that covers it — but not under what sits on it (a desk under its monitor). Parts above
 * the cut plane cover nothing.
 */
function hiddenPieces(p: Project, parts: readonly FurniturePart[]): HiddenPiece[] {
  const out: HiddenPiece[] = []
  for (const f of Object.values(p.furniture ?? {})) {
    const s = pieceSymbol(f)
    if (s.dashed || s.parts.length === 0 || entryOf(f.type).category === 'rugs') continue
    const view = s.parts.map((o) => o.outline)
    const top = Math.max(...s.parts.map((o) => o.top))
    const box = boundsOf(view.flat())
    const carried = new Set(withChildren(p, [f.id]))
    parts.forEach((part, i) => {
      if (part.dashed || part.top <= top + 0.5 || carried.has(part.id)) return
      if (!boundsMeet(box, boundsOf(part.outline))) return
      if (view.every((o) => overlapArea(o, part.outline) < MIN_OVERLAP)) return
      out.push({ id: f.id, view, cover: part.outline, after: i })
    })
  }
  return out
}

function boundsOf(pts: readonly Vec2[]) {
  const xs = pts.map((q) => q.x)
  const ys = pts.map((q) => q.y)
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) }
}

const boundsMeet = (a: ReturnType<typeof boundsOf>, b: ReturnType<typeof boundsOf>) =>
  a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY

/** The automatic label spot moved by the room's label offset, if it is still on the floor (D-037). */
export function labelSpot(room: Room, shape: RoomShape): Vec2 {
  if (!room.labelOffset) return shape.label
  const at = add(shape.label, room.labelOffset)
  return onFloor(at, shape) ? at : shape.label
}

/** Edges to dimension inside a room: for a rectangle one width and one depth, otherwise every side. */
function insideDims(shape: RoomShape, size: { width: number; depth: number } | null): [Vec2, Vec2][] {
  const pts = simplify(shape.net)
  const edges: [Vec2, Vec2][] = pts.map((q, i) => [q, pts[(i + 1) % pts.length]!])
  const long = edges.filter(([a, b]) => dist(a, b) >= 300)
  if (!size) return long
  // Bottom-most near-horizontal edge and left-most near-vertical edge.
  const horiz = long.filter(([a, b]) => Math.abs(b.x - a.x) >= Math.abs(b.y - a.y)).sort((e, f) => Math.min(e[0].y, e[1].y) - Math.min(f[0].y, f[1].y))
  const vert = long.filter(([a, b]) => Math.abs(b.x - a.x) < Math.abs(b.y - a.y)).sort((e, f) => Math.min(e[0].x, e[1].x) - Math.min(f[0].x, f[1].x))
  return [horiz[0], vert[0]].filter((e): e is [Vec2, Vec2] => e !== undefined)
}

/** Architect-style dimensions around the outside: each outer wall's centre-line length. */
function outsideDims(p: Project): DimLine[] {
  const walls = Object.values(p.walls).filter((w) => w.kind !== 'separator' && p.nodes[w.a] && p.nodes[w.b])
  const nodes: Record<string, Vec2> = {}
  for (const n of Object.values(p.nodes)) nodes[n.id] = n
  const edges = walls.map((w) => ({ id: w.id, a: w.a, b: w.b }))
  const faces = findFaces(nodes, edges)
  const group = components(edges)
  const thick = new Map(walls.map((w) => [w.id, w.thickness]))
  // The outside of each wall group is its face with negative area that isn't inside another group.
  const enclosed = faces.filter((f) => f.area > 0)
  const out: DimLine[] = []
  for (const f of faces) {
    if (f.area >= 0) continue
    const g = group.get(f.halfEdges[0]!.from)
    if (enclosed.some((r) => group.get(r.halfEdges[0]!.from) !== g && pointInPolygon(f.polygon[0]!, r.polygon))) continue
    for (const h of f.halfEdges) {
      const a = nodes[h.from]!
      const b = nodes[h.to]!
      if (dist(a, b) < 300) continue
      const side = perpLeft(norm(sub(b, a))) // the outside is on the left when walking the outer face
      out.push({ a, b, side, offset: (thick.get(h.edge) ?? 0) / 2 + 300 })
    }
  }
  return out
}

function arc(centre: Vec2, from: Vec2, to: Vec2, steps = 14): Vec2[] {
  const r = dist(centre, from)
  const a0 = Math.atan2(from.y - centre.y, from.x - centre.x)
  let a1 = Math.atan2(to.y - centre.y, to.x - centre.x)
  let delta = a1 - a0
  while (delta > Math.PI) delta -= 2 * Math.PI
  while (delta < -Math.PI) delta += 2 * Math.PI
  a1 = a0 + delta
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = a0 + ((a1 - a0) * i) / steps
    return { x: centre.x + Math.cos(t) * r, y: centre.y + Math.sin(t) * r }
  })
}

/** The plan symbol of a door, window or opening on a wall from `a` along `dir`, half thickness `h`. */
export function openingSymbol(o: Opening, a: Vec2, dir: Vec2, h: number): OpeningSymbol {
  const n = perpLeft(dir)
  const c = add(a, scale(dir, o.offset))
  const half = o.width / 2
  const s = add(c, scale(dir, -half))
  const e = add(c, scale(dir, half))
  const at = (base: Vec2, across: number) => add(base, scale(n, across))
  const outline = [at(s, -h), at(e, -h), at(e, h), at(s, h)]
  const side = o.side
  const face = h * side
  const lines: Polyline[] = []
  const hingeAt = o.hinge === 'a' ? s : e
  const freeAt = o.hinge === 'a' ? e : s

  switch (o.kind) {
    case 'door': {
      const hinge = at(hingeAt, face)
      const leaf = at(hingeAt, face + side * o.width)
      lines.push({ points: [hinge, leaf] }, { points: arc(hinge, leaf, at(freeAt, face)) })
      break
    }
    case 'double-door': {
      for (const [hingeEnd, mid] of [
        [s, c],
        [e, c],
      ] as const) {
        const hinge = at(hingeEnd, face)
        const leaf = at(hingeEnd, face + side * half)
        lines.push({ points: [hinge, leaf] }, { points: arc(hinge, leaf, at(mid, face)) })
      }
      break
    }
    case 'sliding-door': {
      const k = h * 0.35
      const overlap = o.width * 0.05
      const fixedFirst = o.hinge === 'a'
      const p1 = [s, add(c, scale(dir, overlap))] as const
      const p2 = [add(c, scale(dir, -overlap)), e] as const
      lines.push({ points: [at(p1[0], fixedFirst ? -k : k), at(p1[1], fixedFirst ? -k : k)] })
      lines.push({ points: [at(p2[0], fixedFirst ? k : -k), at(p2[1], fixedFirst ? k : -k)] })
      break
    }
    case 'pocket-door': {
      const into = o.hinge === 'a' ? -1 : 1 // the leaf slides into the wall beyond the hinge jamb
      const jamb = o.hinge === 'a' ? s : e
      lines.push({ points: [at(jamb, 0), at(add(jamb, scale(dir, into * o.width)), 0)], dashed: true })
      lines.push({ points: [at(s, 0), at(e, 0)] })
      break
    }
    case 'folding-door': {
      const folds = 4
      const pts: Vec2[] = []
      for (let i = 0; i <= folds; i++) pts.push(at(add(s, scale(dir, (o.width * i) / folds)), face + (i % 2 === 1 ? side * o.width * 0.18 : 0)))
      lines.push({ points: pts })
      break
    }
    case 'window': {
      const dashed = o.sill >= CUT_HEIGHT
      for (const k of [-h * 0.45, 0, h * 0.45]) lines.push({ points: [at(s, k), at(e, k)], dashed })
      if (dashed) lines.push({ points: [at(s, -h), at(s, h)], dashed }, { points: [at(e, -h), at(e, h)], dashed })
      break
    }
    case 'opening': {
      lines.push({ points: [at(s, -h), at(e, -h)], dashed: true }, { points: [at(s, h), at(e, h)], dashed: true })
      break
    }
  }
  return { id: o.id, lines, outline }
}

/** SVG path data for polylines. */
export function polylinePath(lines: readonly Polyline[]): string {
  return lines
    .map((l) => `M${l.points.map((q) => `${Math.round(q.x * 10) / 10} ${Math.round(q.y * 10) / 10}`).join('L')}${l.closed ? 'Z' : ''}`)
    .join('')
}

/** Net area shown on a room's label (D-016): inside faces, or centre lines when asked. */
export function roomArea(r: RoomDrawing, centre: boolean, columns: { outline: Vec2[] }[]): number {
  if (centre) return r.shape.centreArea
  // Free-standing columns inside the room take floor area too.
  const inside = columns.filter((c) => pointInPolygon(c.outline[0]!, r.shape.net))
  return Math.max(0, r.shape.netArea - inside.reduce((s, c) => s + Math.abs(signedArea(c.outline)), 0))
}

export { polygonPath }
