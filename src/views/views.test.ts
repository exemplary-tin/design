import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { addFurniture, newPiece } from '../commands/furniture'
import { setLayer } from '../commands/layers'
import { normalize } from '../commands/normalize'
import { addOpening } from '../commands/openings'
import { setRoomName } from '../commands/rooms'
import { addWallPath, setWallProps } from '../commands/walls'
import { planDrawing } from '../derive/drawing'
import { viewFrame } from '../geometry/frames'
import { onFloor, roomShapes } from '../geometry/rooms'
import type { RoomSide } from '../geometry/rooms'
import { dist, dot, mid, perpLeft, sub } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import { createProject } from '../model/project'
import type { Id, Opening, OpeningKind, Project } from '../model/types'
import { elevationDims } from './dims'
import type { DimRow } from './dims'
import { draggable, elevationMove } from './drag'
import { elevationDrawing, elevationOf, elevationTitle, roomElevations } from './elevation'
import type { ElevationDrawing, PartPrim, Prim, SurfacePrim } from './elevation'
import { openingFigure } from './figures'
import { elevationStackAt, pickFromStack } from './hit'
import { paintOrder } from './paint'
import type { Orderable } from './paint'

const opts = { levelId: 'L1', thickness: 200, height: 2400, reference: 'centre' as const, side: 'right' as const }
const pts = (list: [number, number][]) => list.map(([x, y]) => ({ x, y }))

/** A room drawn along its centre lines (200 mm walls, 2400 high). */
function loop(points: [number, number][]): Project {
  const p = createProject()
  addWallPath(p, pts(points), true, opts)
  normalize(p)
  return p
}

/** 4 m × 3 m on centre lines: inside faces at x 100…3900, y 100…2900. */
const study = () => loop([[0, 0], [4000, 0], [4000, 3000], [0, 3000]])

function wall(p: Project, a: [number, number], b: [number, number], extra: Partial<typeof opts> & { separator?: boolean } = {}) {
  addWallPath(p, pts([a, b]), false, { ...opts, ...extra })
  normalize(p)
}

/** The room whose floor a point is on. */
function roomAt(p: Project, x: number, y: number): Id {
  const rd = planDrawing(p).rooms.find((r) => onFloor({ x, y }, r.shape))
  if (!rd) throw new Error(`no room at ${x}, ${y}`)
  return rd.room.id
}

function place(p: Project, type: string, x: number, y: number, rotation = 0): Id {
  const id = addFurniture(p, newPiece(type, { x, y, rotation }))
  normalize(p)
  return id
}

/** The wall whose centre line runs between two points (either way round). */
function wallBetween(p: Project, a: Vec2, b: Vec2): Id {
  const w = Object.values(p.walls).find((x) => {
    const na = p.nodes[x.a]!
    const nb = p.nodes[x.b]!
    return (dist(na, a) < 1 && dist(nb, b) < 1) || (dist(na, b) < 1 && dist(nb, a) < 1)
  })
  if (!w) throw new Error('no such wall')
  return w.id
}

function opening(p: Project, wallId: Id, kind: OpeningKind, props: Partial<Opening> = {}): Id {
  const w = p.walls[wallId]!
  const length = dist(p.nodes[w.a]!, p.nodes[w.b]!)
  const id = addOpening(p, { wallId, kind, offset: length / 2, width: 900, height: 2100, sill: 0, side: 1, hinge: 'a', ...props })
  normalize(p)
  return id
}

/** A room's elevation looking at `bearing`. */
function view(p: Project, roomId: Id, bearing: number): ElevationDrawing {
  const d = elevationDrawing(p, roomId, bearing)
  if (!d) throw new Error('no elevation')
  expect(d.ref.bearing).toBe(bearing)
  return d
}

const surfacesOf = (d: { prims: Prim[] }) => d.prims.filter((q): q is SurfacePrim => q.kind === 'surface')
const partsOf = (d: { prims: Prim[] }) => d.prims.filter((q): q is PartPrim => q.kind === 'part')
const piecesIn = (d: { prims: Prim[] }) => new Set(partsOf(d).map((q) => q.piece))
const into = (s: RoomSide) => perpLeft(sub(s.b, s.a))

describe('room sides', () => {
  it('a rectangle has four sides along its walls, the room on their left', () => {
    const [shape] = roomShapes(study())
    expect(shape!.sides).toHaveLength(4)
    for (const s of shape!.sides) {
      expect(s.wallId).not.toBeNull()
      expect(s.separator).toBe(false)
      // The normal into the room points at the room's middle.
      expect(dot(into(s), sub({ x: 2000, y: 1500 }, mid(s.a, s.b)))).toBeGreaterThan(0)
    }
    expect(shape!.sides.map((s) => Math.round(dist(s.a, s.b))).sort()).toEqual([2800, 2800, 3800, 3800])
  })

  it('a wall split at a T-junction gives two sides in a line, with no connector', () => {
    const p = study()
    wall(p, [2000, 3000], [2000, 4500]) // outside the room, on the north wall
    const [shape] = roomShapes(p).filter((r) => onFloor({ x: 2000, y: 1500 }, r))
    const north = shape!.sides.filter((s) => Math.abs(s.a.y - 2900) < 1 && Math.abs(s.b.y - 2900) < 1)
    expect(north).toHaveLength(2)
    expect(new Set(north.map((s) => s.wallId)).size).toBe(2)
    expect(shape!.sides.every((s) => s.wallId !== null)).toBe(true)
  })

  it('a room divider is a side marked as a separator', () => {
    const p = loop([[0, 0], [6000, 0], [6000, 3000], [0, 3000]])
    wall(p, [3000, 0], [3000, 3000], { separator: true })
    for (const shape of roomShapes(p)) expect(shape.sides.filter((s) => s.separator)).toHaveLength(1)
  })

  it('a free-standing wall is a hole with two faces and two end caps', () => {
    const p = loop([[0, 0], [6000, 0], [6000, 4000], [0, 4000]])
    wall(p, [2000, 2000], [4000, 2000])
    const [shape] = roomShapes(p)
    const hole = shape!.holes[0]!.sides
    expect(hole.map((s) => Math.round(dist(s.a, s.b))).sort((a, b) => a - b)).toEqual([200, 200, 2000, 2000])
    expect(hole.filter((s) => s.wallId === null)).toHaveLength(2)
    // Round a hole too, the room is on the left of each side: the south face's normal points south.
    const south = hole.find((s) => s.wallId && s.a.y < 2000)!
    expect(into(south).y).toBeLessThan(0)
  })

  it('a wall that gets thicker partway leaves a step, joined by a connector', () => {
    const p = study()
    wall(p, [2000, 3000], [2000, 4500])
    const east = wallBetween(p, { x: 2000, y: 3000 }, { x: 4000, y: 3000 })
    setWallProps(p, [east], { thickness: 300 })
    normalize(p)
    const shape = roomShapes(p).find((r) => onFloor({ x: 2000, y: 1500 }, r))!
    const step = shape.sides.filter((s) => s.wallId === null)
    expect(step).toHaveLength(1)
    expect(dist(step[0]!.a, step[0]!.b)).toBeCloseTo(50, 6)
    // It faces back along the thinner wall (west).
    expect(into(step[0]!).x).toBeLessThan(0)
  })
})

describe('which elevations a room has (D-064, D-086, D-087)', () => {
  it('a rectangle has four, clockwise from north, titled by the compass', () => {
    const p = study()
    const refs = roomElevations(p).get(Object.keys(p.rooms)[0]!)!
    expect(refs.map((r) => r.bearing)).toEqual([0, 90, 180, 270])
    expect(refs.map((r) => r.title)).toEqual(['north wall', 'east wall', 'south wall', 'west wall'])
  })

  it('titles: eight compass names within 1°, otherwise the bearing', () => {
    expect(elevationTitle(45)).toBe('north-east wall')
    expect(elevationTitle(359.4)).toBe('north wall')
    expect(elevationTitle(225.8)).toBe('south-west wall')
    expect(elevationTitle(30)).toBe('wall at 30°')
    expect(elevationTitle(46.5)).toBe('wall at 47°')
  })

  it('a 300 mm step for a pipe shaft still makes four, with two surfaces 300 apart', () => {
    const p = loop([[0, 0], [4000, 0], [4000, 2700], [3400, 2700], [3400, 3000], [0, 3000]])
    const id = Object.keys(p.rooms)[0]!
    expect(roomElevations(p).get(id)!.map((r) => r.bearing)).toEqual([0, 90, 180, 270])
    const north = surfacesOf(view(p, id, 0)).filter((s) => s.far1 - s.far0 < 1)
    expect(north).toHaveLength(2)
    expect(Math.abs(north[0]!.far0 - north[1]!.far0)).toBeCloseTo(300, 6)
  })

  it('a 45° corner wall gets its own elevation, looking square at it', () => {
    const p = loop([[0, 0], [4000, 0], [4000, 2000], [3000, 3000], [0, 3000]])
    const refs = roomElevations(p).get(Object.keys(p.rooms)[0]!)!
    expect(refs.map((r) => r.bearing)).toEqual([0, 45, 90, 180, 270])
    expect(refs[1]!.title).toBe('north-east wall')
  })

  it('a sliver left by a small corner adds none', () => {
    const p = loop([[0, 0], [4000, 0], [4000, 2800], [3800, 3000], [0, 3000]])
    expect(roomElevations(p).get(Object.keys(p.rooms)[0]!)!).toHaveLength(4)
  })

  it('a wall direction that changes a little still finds its elevation', () => {
    const p = study()
    const id = Object.keys(p.rooms)[0]!
    expect(elevationOf(p, id, 3)!.bearing).toBe(0)
    expect(elevationOf(p, id, 358)!.bearing).toBe(0)
    expect(elevationOf(p, id, null)!.bearing).toBe(0)
    expect(elevationOf(p, 'nope', 0)).toBeNull()
  })
})

describe('what an elevation draws (D-066, D-072 to D-078)', () => {
  it('cuts the side walls black at their thickness, with floor and ceiling lines between', () => {
    const p = study()
    const d = view(p, Object.keys(p.rooms)[0]!, 0)
    expect(d.cuts).toHaveLength(2)
    const xs = d.cuts.map((c) => [Math.min(...c.map((q) => q.x)), Math.max(...c.map((q) => q.x))])
    expect(xs).toEqual([[-100, 100], [3900, 4100]])
    expect(d.cuts.every((c) => Math.max(...c.map((q) => q.y)) === 2400)).toBe(true)
    expect(d.lines.map((l) => l.points.map((q) => [q.x, q.y]))).toEqual([[[-100, 0], [4100, 0]], [[-100, 2400], [4100, 2400]]])
    // The wall in view: one surface, the inside width, full height.
    const [s] = surfacesOf(d)
    expect(s!.box).toEqual({ minX: 100, maxX: 3900, minY: 0, maxY: 2400 })
  })

  it('draws the ceiling at the tallest wall, and a lower wall to its own height', () => {
    const p = study()
    const north = wallBetween(p, { x: 4000, y: 3000 }, { x: 0, y: 3000 })
    setWallProps(p, [north], { height: 1200 })
    const east = wallBetween(p, { x: 4000, y: 0 }, { x: 4000, y: 3000 })
    setWallProps(p, [east], { height: 2700 })
    normalize(p)
    const d = view(p, Object.keys(p.rooms)[0]!, 0)
    expect(d.ceiling).toBe(2700)
    expect(surfacesOf(d)[0]!.box.maxY).toBe(1200) // a half-height wall (D-094)
  })

  it('a wall split at a T-junction draws as one surface', () => {
    const p = study()
    wall(p, [2000, 3000], [2000, 4500])
    const d = view(p, roomAt(p, 2000, 1500), 0)
    expect(surfacesOf(d)).toHaveLength(1)
    expect(surfacesOf(d)[0]!.walls).toHaveLength(2)
  })

  it('looks past a room divider into the room beyond, up to its far wall', () => {
    const p = loop([[0, 0], [6000, 0], [6000, 3000], [0, 3000]])
    wall(p, [3000, 0], [3000, 3000], { separator: true })
    const living = roomAt(p, 1500, 1500)
    const kitchen = roomAt(p, 4500, 1500)
    setRoomName(p, living, 'Living room')
    const fridge = place(p, 'cabinet', 5600, 1500, 270)
    const d = view(p, living, 90)
    const through = d.prims.find((q) => q.kind === 'through')
    expect(through?.kind === 'through' && through.through.roomId).toBe(kitchen)
    if (through?.kind !== 'through') return
    expect(through.through.clip).toMatchObject({ minX: -2900, maxX: -100, minY: 0, maxY: 2400 })
    const far = surfacesOf(through.through).map((s) => s.far0)
    expect(far.some((f) => Math.abs(f - 5900) < 0.01)).toBe(true)
    expect(piecesIn(through.through)).toEqual(new Set([fridge]))
    // The kitchen's cabinet isn't part of the living room's own furniture.
    expect(piecesIn(d).has(fridge)).toBe(false)
  })

  it('looks through a doorway with no door, clipped to it; a door is drawn closed', () => {
    const p = loop([[0, 0], [6000, 0], [6000, 3000], [0, 3000]])
    wall(p, [3000, 0], [3000, 3000])
    const partition = wallBetween(p, { x: 3000, y: 0 }, { x: 3000, y: 3000 })
    const west = roomAt(p, 1500, 1500)
    const gap = opening(p, partition, 'opening', { width: 1200, offset: 1500 })
    let s = surfacesOf(view(p, west, 90)).find((x) => x.walls.includes(partition))!
    expect(s.throughs).toHaveLength(1)
    expect(s.throughs[0]!.clip).toEqual({ minX: -2100, maxX: -900, minY: 0, maxY: 2100 })
    expect(s.throughs[0]!.roomId).toBe(roomAt(p, 4500, 1500))
    expect(s.openings.map((o) => o.id)).toEqual([gap])

    p.openings[gap]!.kind = 'door'
    s = surfacesOf(view(structuredClone(p), west, 90)).find((x) => x.walls.includes(partition))!
    expect(s.throughs).toHaveLength(0)
    expect(s.openings).toHaveLength(1)
  })

  it('furniture in the half of the room nearer the wall, whole; what sits on a piece goes with it', () => {
    const p = study()
    const id = Object.keys(p.rooms)[0]!
    const desk = place(p, 'desk', 2000, 2550)
    const monitor = place(p, 'monitor', 2000, 2700)
    expect(p.furniture[monitor]!.on).toBe(desk)
    const chair = place(p, 'office-chair', 2000, 2000, 180)
    const armchair = place(p, 'armchair', 1000, 525, 180)
    const table = place(p, 'side-table', 2000, 1500)
    expect(piecesIn(view(p, id, 0))).toEqual(new Set([desk, monitor, chair, table]))
    expect(piecesIn(view(p, id, 180))).toEqual(new Set([armchair, table]))
    expect(piecesIn(view(p, id, 90)).has(table)).toBe(true)
    expect(piecesIn(view(p, id, 270)).has(table)).toBe(true)
  })

  it('a door’s hinge is on its own side as seen from either room', () => {
    const p = loop([[0, 0], [6000, 0], [6000, 3000], [0, 3000]])
    wall(p, [3000, 0], [3000, 3000])
    const partition = wallBetween(p, { x: 3000, y: 0 }, { x: 3000, y: 3000 })
    const w = p.walls[partition]!
    const aIsSouth = p.nodes[w.a]!.y < p.nodes[w.b]!.y
    const door = opening(p, partition, 'door', { hinge: 'a' })
    /** Is the swing mark's point (the hinge side) on the left of the opening? */
    const hingeLeft = (room: Id, bearing: number) => {
      const o = surfacesOf(view(p, room, bearing)).flatMap((s) => s.openings).find((x) => x.id === door)!
      const mark = o.lines.find((l) => l.dashed)!
      return mark.points[1]!.x < (o.box.minX + o.box.maxX) / 2
    }
    // Looking east from the west room, south is on the right; looking west, on the left.
    expect(hingeLeft(roomAt(p, 1500, 1500), 90)).toBe(!aIsSouth)
    expect(hingeLeft(roomAt(p, 4500, 1500), 270)).toBe(aIsSouth)
  })

  it('a window wider than 1200 mm has two sashes (D-075)', () => {
    const closedFine = (w: number) => openingFigure({ kind: 'window', width: w, height: 1200, sill: 900 }, true).lines.filter((l) => l.weight === 'fine' && l.closed).length
    expect(closedFine(1500)).toBe(3) // the frame and two sashes
    expect(closedFine(1200)).toBe(1)
    const fig = openingFigure({ kind: 'window', width: 1500, height: 1200, sill: 900 }, true)
    expect(fig.lines[0]).toMatchObject({ weight: 'medium', closed: true })
    expect(fig.glass).toHaveLength(1)
  })

  it('door figures: a frame 40 mm in, the swing mark, a folding door marked per pair', () => {
    const door = openingFigure({ kind: 'door', width: 900, height: 2100, sill: 0 }, true)
    expect(door.lines[1]!.points[0]).toEqual({ x: 40, y: 0 })
    expect(door.lines.find((l) => l.dashed)!.points.map((q) => q.x)).toEqual([860, 40, 860])
    const folding = openingFigure({ kind: 'folding-door', width: 1880, height: 2100, sill: 0 }, true)
    expect(folding.lines.filter((l) => l.dashed)).toHaveLength(2) // four panels, two pairs
    expect(openingFigure({ kind: 'pocket-door', width: 900, height: 2100, sill: 0 }, true).lines.some((l) => l.dashed)).toBe(false)
  })

  it('hidden layers aren’t drawn (D-077)', () => {
    const p = study()
    const id = Object.keys(p.rooms)[0]!
    opening(p, wallBetween(p, { x: 4000, y: 3000 }, { x: 0, y: 3000 }), 'window', { width: 1500, height: 1200, sill: 900 })
    place(p, 'desk', 2000, 2550)
    const hidden = (layer: 'walls' | 'openings' | 'furniture') => {
      const q = structuredClone(p)
      setLayer(q, layer, { visible: false })
      return view(q, id, 0)
    }
    let d = hidden('furniture')
    expect(partsOf(d)).toHaveLength(0)
    expect(surfacesOf(d)[0]!.openings).toHaveLength(1)
    d = hidden('openings')
    expect(surfacesOf(d)[0]!.openings).toHaveLength(0)
    expect(partsOf(d).length).toBeGreaterThan(0)
    d = hidden('walls')
    expect(surfacesOf(d)).toHaveLength(0)
    expect(d.cuts).toHaveLength(0)
    expect(d.lines).toHaveLength(0)
    expect(partsOf(d).length).toBeGreaterThan(0)
  })
})

describe('what covers what (D-076)', () => {
  const index = (d: ElevationDrawing, piece: Id, role: string) => d.prims.findIndex((q) => q.kind === 'part' && q.piece === piece && q.role === role)

  it('the back of a chair tucked under the desk covers the desk top', () => {
    const p = study()
    const desk = place(p, 'desk', 2000, 2550)
    const chair = place(p, 'office-chair', 2000, 2200, 180) // its seat under the desk, its back clear of it
    const d = view(p, Object.keys(p.rooms)[0]!, 0)
    expect(index(d, chair, 'back')).toBeGreaterThan(index(d, desk, 'top'))
    // Its seat, lower than the top, sits in front of the desk's legs behind it.
    for (let i = 0; i < d.prims.length; i++) {
      const q = d.prims[i]!
      if (q.kind === 'part' && q.piece === desk && q.role === 'leg' && q.far0 > 2700) expect(i).toBeLessThan(index(d, chair, 'seat'))
    }
  })

  it('a rug is under the legs standing on it', () => {
    const p = study()
    const rug = place(p, 'rug', 2000, 1800)
    const table = place(p, 'side-table', 2000, 1800)
    const d = view(p, Object.keys(p.rooms)[0]!, 0)
    const legs = d.prims.flatMap((q, i) => (q.kind === 'part' && q.piece === table && q.role === 'leg' ? [i] : []))
    expect(legs).toHaveLength(4)
    for (const i of legs) expect(i).toBeGreaterThan(index(d, rug, 'rug'))
  })

  it('a bookcase stands in front of the 45° wall it is against', () => {
    const p = loop([[0, 0], [4000, 0], [4000, 2000], [3000, 3000], [0, 3000]])
    // Its back to the corner wall (facing south-west), in the corner.
    const book = place(p, 'bookcase', 3323, 2323, 315)
    const d = view(p, Object.keys(p.rooms)[0]!, 0)
    const corner = d.prims.findIndex((q) => q.kind === 'surface' && q.far1 - q.far0 > 500)
    expect(corner).toBeGreaterThanOrEqual(0)
    const parts = d.prims.flatMap((q, i) => (q.kind === 'part' && q.piece === book ? [i] : []))
    expect(parts.length).toBeGreaterThan(0)
    for (const i of parts) expect(i).toBeGreaterThan(corner)
  })

  it('a nearer wall face covers a piece behind it (in the arm of a U-shaped room)', () => {
    const n = { x: 0, y: 1 }
    const thing = (ring: Vec2[], z1: number, top: number): Orderable & { name: string } => ({
      name: '',
      ring,
      top,
      box: { minX: Math.min(...ring.map((q) => q.x)), maxX: Math.max(...ring.map((q) => q.x)), minY: 0, maxY: z1 },
      far0: Math.min(...ring.map((q) => q.y)),
      far1: Math.max(...ring.map((q) => q.y)),
    })
    // A face at y = 1000 seen square on from the south, and a piece just behind it, overlapping it in x.
    const face = { ...thing([{ x: 0, y: 1000 }, { x: 2000, y: 1000 }], 2400, 0), name: 'face' }
    const piece = { ...thing(pts([[1500, 1100], [2500, 1100], [2500, 1600], [1500, 1600]]), 800, 800), name: 'piece' }
    expect(paintOrder([face, piece], n).map((q) => q.name)).toEqual(['piece', 'face'])
    expect(paintOrder([piece, face], n).map((q) => q.name)).toEqual(['piece', 'face'])
  })

  it('a chair turned 30° shows the corners between its faces; one square on shows none', () => {
    const p = study()
    const square = place(p, 'drawers', 1000, 2000)
    const turned = place(p, 'drawers', 3000, 2000, 30)
    const d = view(p, Object.keys(p.rooms)[0]!, 0)
    const body = (piece: Id) => partsOf(d).find((q) => q.piece === piece && q.role === 'body')!
    expect(body(square).edges).toHaveLength(0)
    expect(body(turned).edges).toHaveLength(1)
    // A turned chair still sorts against the desk it stands at.
    const desk = place(p, 'desk', 2000, 2550)
    const chair = place(p, 'office-chair', 2000, 2100, 210)
    const e = view(structuredClone(p), Object.keys(p.rooms)[0]!, 0) // a new version: drawings are cached per version
    expect(index(e, chair, 'back')).toBeGreaterThan(index(e, desk, 'top'))
  })
})

describe('picking in an elevation (D-081, D-052)', () => {
  it('lists what is under a point, topmost first, and a tap again picks the next', () => {
    const p = study()
    const id = Object.keys(p.rooms)[0]!
    const desk = place(p, 'desk', 2000, 2550)
    const tower = place(p, 'tower', 2400, 2550)
    p.furniture[tower]!.elevation = 0
    delete p.furniture[tower]!.on
    normalize(p)
    const d = view(p, id, 0)
    // Between the desk's legs, 300 high: the tower standing under the desk.
    const stack = elevationStackAt(d, { x: 2400, y: 300 }, p)
    expect(stack).toEqual([tower])
    const top = elevationStackAt(d, { x: 2400, y: 730 }, p)
    expect(top).toEqual([desk])
    expect(pickFromStack([desk, tower], [])).toBe(desk)
    expect(pickFromStack([desk, tower], [desk])).toBe(tower)
    expect(pickFromStack([desk, tower], [tower])).toBe(desk)
    expect(pickFromStack([], [desk])).toBeNull()
  })

  it('picks a window, and nothing on a locked layer', () => {
    const p = study()
    const id = Object.keys(p.rooms)[0]!
    const win = opening(p, wallBetween(p, { x: 4000, y: 3000 }, { x: 0, y: 3000 }), 'window', { width: 1500, height: 1200, sill: 900 })
    const shelf = place(p, 'wall-shelf', 2000, 2775)
    const d = view(p, id, 0)
    expect(elevationStackAt(d, { x: 2000, y: 1500 }, p)).toEqual([win])
    expect(elevationStackAt(d, { x: 2000, y: 1590 }, p)).toEqual([shelf, win])
    expect(elevationStackAt(d, { x: 600, y: 1500 }, p)).toEqual([]) // the bare wall
    setLayer(p, 'furniture', { locked: true })
    expect(elevationStackAt(d, { x: 2000, y: 1590 }, p)).toEqual([win])
  })
})

it('the view frame looks along n with x to the viewer’s right', () => {
  expect(viewFrame({ x: 0, y: 1 }).u).toEqual({ x: 1, y: -0 })
  expect(viewFrame({ x: 1, y: 0 }).u).toEqual({ x: 0, y: -1 })
})

// ── M3 round 2a ─────────────────────────────────────────────────────────────────────────────

const xsOf = (r: DimRow | undefined) => r?.points.map((q) => Math.round(q.x))
const ysOf = (r: DimRow | undefined) => r?.points.map((q) => Math.round(q.y))
const row = (rows: DimRow[], kind: DimRow['kind']) => rows.find((r) => r.kind === kind)
const northWall = (p: Project) => wallBetween(p, { x: 4000, y: 3000 }, { x: 0, y: 3000 })
/** The study's window: 1500 wide in the middle of the north wall, sill 900, head 2100. */
const studyWindow = (p: Project) => opening(p, northWall(p), 'window', { width: 1500, height: 1200, sill: 900 })

describe('dimensions on an elevation (D-079, D-100, D-101)', () => {
  it('the study looking north: corner, window, corner below the floor, the inside width under it, and the heights up the left', () => {
    const p = study()
    studyWindow(p)
    const d = view(p, Object.keys(p.rooms)[0]!, 0)
    const rows = elevationDims(d, p, false)
    expect(xsOf(row(rows, 'chain'))).toEqual([100, 1250, 2750, 3900])
    expect(xsOf(row(rows, 'overall'))).toEqual([100, 3900])
    expect(ysOf(row(rows, 'height'))).toEqual([0, 900, 2100, 2400])
    // Below the floor, the chain nearer the drawing; the heights left of the cut wall.
    expect(row(rows, 'chain')!.offsetPx).toBeLessThan(row(rows, 'overall')!.offsetPx)
    expect(row(rows, 'height')!.points.every((q) => q.x === d.bounds.minX)).toBe(true)
  })

  it('with no door or window there is only the width; a door adds its head and nothing else', () => {
    const p = study()
    expect(elevationDims(view(structuredClone(p), Object.keys(p.rooms)[0]!, 0), p, false).map((r) => r.kind)).toEqual(['overall', 'height'])
    opening(p, northWall(p), 'door', { offset: 1000 })
    const rows = elevationDims(view(p, Object.keys(p.rooms)[0]!, 0), p, false)
    expect(ysOf(row(rows, 'height'))).toEqual([0, 2100, 2400])
    expect(row(rows, 'chain')!.points).toHaveLength(4)
  })

  it('a window on a 45° wall is dimensioned in that wall’s own elevation, not the north one', () => {
    const p = loop([[0, 0], [4000, 0], [4000, 2000], [3000, 3000], [0, 3000]])
    opening(p, wallBetween(p, { x: 4000, y: 2000 }, { x: 3000, y: 3000 }), 'window', { width: 600, height: 1200, sill: 900 })
    const id = Object.keys(p.rooms)[0]!
    const north = elevationDims(view(p, id, 0), p, false)
    expect(row(north, 'chain')).toBeUndefined()
    expect(ysOf(row(north, 'height'))).toEqual([0, 2400])
    const corner = elevationDims(view(p, id, 45), p, false)
    expect(row(corner, 'chain')!.points).toHaveLength(4)
    expect(ysOf(row(corner, 'height'))).toEqual([0, 900, 2100, 2400])
  })

  it('the top of a half-height wall is in the height chain', () => {
    const p = study()
    setWallProps(p, [northWall(p)], { height: 1200 })
    normalize(p)
    expect(ysOf(row(elevationDims(view(p, Object.keys(p.rooms)[0]!, 0), p, false), 'height'))).toEqual([0, 1200, 2400])
  })

  it('nothing is dimensioned in the room seen past a divider', () => {
    const p = loop([[0, 0], [6000, 0], [6000, 3000], [0, 3000]])
    wall(p, [3000, 0], [3000, 3000], { separator: true })
    opening(p, wallBetween(p, { x: 6000, y: 0 }, { x: 6000, y: 3000 }), 'window', { width: 1200, height: 1200, sill: 900 })
    const fridge = place(p, 'cabinet', 5600, 1500, 270)
    p.view.furnitureHeights = true
    const rows = elevationDims(view(p, roomAt(p, 1500, 1500), 90), p, true)
    expect(row(rows, 'chain')).toBeUndefined()
    expect(ysOf(row(rows, 'height'))).toEqual([0, 2400])
    expect(rows.some((r) => r.piece === fridge)).toBe(false)
  })
})

describe('furniture heights (D-080, D-102, D-103)', () => {
  it('off in a new drawing; when on, the desk’s top beside its right edge, and the shelf’s underside and top', () => {
    expect(createProject().view.furnitureHeights).toBe(false)
    const p = study()
    const desk = place(p, 'desk', 2000, 2550)
    const shelf = place(p, 'wall-shelf', 3400, 2775)
    const d = view(p, Object.keys(p.rooms)[0]!, 0)
    expect(elevationDims(d, p, false).some((r) => r.kind === 'piece')).toBe(false)
    const rows = elevationDims(d, p, true)
    const of = (id: Id) => rows.filter((r) => r.piece === id)
    expect(of(desk).map(ysOf)).toEqual([[0, 740]])
    expect(of(desk)[0]!.points.every((q) => q.x === 2700)).toBe(true)
    expect(of(shelf).map(ysOf)).toEqual([[0, 1400], [0, 1600]])
    expect(of(shelf)[0]!.offsetPx).toBeLessThan(of(shelf)[1]!.offsetPx)
  })

  it('heights that would fall on one another stand further out; a piece against the right wall has them on its left', () => {
    const p = study()
    const desk = place(p, 'desk', 1500, 2550)
    const monitor = place(p, 'monitor', 1500, 2750)
    const chair = place(p, 'office-chair', 1500, 1900, 180)
    const shelf = place(p, 'wall-shelf', 3500, 2775)
    const rows = elevationDims(view(p, Object.keys(p.rooms)[0]!, 0), p, true)
    const of = (id: Id) => rows.filter((r) => r.piece === id)
    expect(of(desk).map(ysOf)).toEqual([[0, 740]])
    expect(of(monitor).map(ysOf)).toEqual([[0, 1190]])
    expect(of(chair).map(ysOf)).toEqual([[0, 1000]])
    // The monitor's right edge (1800) and the chair's (1825) are side by side: one stands out further.
    expect(of(monitor)[0]!.offsetPx).not.toBe(of(chair)[0]!.offsetPx)
    // The shelf's right end is at the wall (3900): its heights go beside its left end, outwards.
    expect(of(shelf).every((r) => r.side.x === -1 && r.points.every((q) => q.x === 3100))).toBe(true)
  })
})

/** Applies a move as a committed edit would: the recipe, then normalize. */
const apply = (p: Project, recipe: (d: Project) => void) =>
  produce(p, (d) => {
    recipe(d)
    normalize(d, p)
  })

describe('dragging in an elevation (D-096, D-099)', () => {
  it('which ways things can be dragged, and nothing on a locked layer', () => {
    const p = study()
    const win = studyWindow(p)
    const door = opening(p, wallBetween(p, { x: 0, y: 0 }, { x: 4000, y: 0 }), 'door')
    const desk = place(p, 'desk', 2000, 2550)
    const monitor = place(p, 'monitor', 2000, 2700)
    const shelf = place(p, 'wall-shelf', 3400, 2775)
    expect(p.furniture[monitor]!.on).toBe(desk)
    expect(draggable(p, desk, 'select')).toEqual({ x: true, y: false })
    expect(draggable(p, shelf, 'select')).toEqual({ x: true, y: true })
    expect(draggable(p, monitor, 'select')).toEqual({ x: true, y: false })
    expect(draggable(p, win, 'select')).toEqual({ x: true, y: true })
    expect(draggable(p, door, 'select')).toEqual({ x: true, y: false })
    // Furniture moves pieces only; drawing tools move nothing.
    expect(draggable(p, desk, 'furniture')).toEqual({ x: true, y: false })
    expect(draggable(p, win, 'furniture')).toBeNull()
    expect(draggable(p, desk, 'wall')).toBeNull()
    setLayer(p, 'furniture', { locked: true })
    setLayer(p, 'openings', { locked: true })
    expect(draggable(p, desk, 'select')).toBeNull()
    expect(draggable(p, win, 'select')).toBeNull()
  })

  it('the desk slides along the wall in 10 mm steps with Snap on, freely with it off', () => {
    const p = study()
    const desk = place(p, 'desk', 2000, 2550)
    const d = view(p, Object.keys(p.rooms)[0]!, 0)
    const drag = (snap: boolean) => elevationMove(p, d, desk, { x: 2000, y: 500 }, { x: 2333, y: 520 }, snap, 0.1)!
    expect(drag(true).label).toBe('Move')
    expect(apply(p, drag(true).recipe).furniture[desk]).toMatchObject({ x: 2330, y: 2550, elevation: 0 })
    expect(apply(p, drag(false).recipe).furniture[desk]!.x).toBe(2333)
    // Never through the side wall.
    expect(apply(p, elevationMove(p, d, desk, { x: 2000, y: 500 }, { x: 9000, y: 500 }, true, 0.1)!.recipe).furniture[desk]!.x).toBe(3200)
    expect(elevationMove(p, d, desk, { x: 2000, y: 500 }, { x: 2002, y: 500 }, true, 0.1)).toBeNull()
  })

  it('the desk’s middle snaps to the window’s middle within 8 px, with a guide there', () => {
    const p = study()
    studyWindow(p)
    const desk = place(p, 'desk', 1500, 2550)
    const d = view(p, Object.keys(p.rooms)[0]!, 0)
    const m = elevationMove(p, d, desk, { x: 1500, y: 500 }, { x: 1990, y: 500 }, true, 0.1)!
    expect(m.guide).toBe(2000)
    expect(apply(p, m.recipe).furniture[desk]!.x).toBe(2000)
    // Too far at this zoom (20 mm is 2 px at 0.1, 16 px at 0.8): steps instead.
    const far = elevationMove(p, d, desk, { x: 1500, y: 500 }, { x: 1980, y: 500 }, true, 0.8)!
    expect(far.guide).toBeNull()
    expect(apply(p, far.recipe).furniture[desk]!.x).toBe(1980)
  })

  it('the monitor goes with the desk and stays on it; slid on its own it keeps to the desk top', () => {
    const p = study()
    const desk = place(p, 'desk', 2000, 2550)
    const monitor = place(p, 'monitor', 2000, 2700)
    const d = view(p, Object.keys(p.rooms)[0]!, 0)
    let next = apply(p, elevationMove(p, d, desk, { x: 2000, y: 500 }, { x: 2300, y: 500 }, true, 0.1)!.recipe)
    expect(next.furniture[monitor]).toMatchObject({ x: 2300, on: desk, elevation: 740 })
    next = apply(p, elevationMove(p, d, monitor, { x: 2000, y: 900 }, { x: 2200, y: 1300 }, true, 0.1)!.recipe)
    expect(next.furniture[monitor]).toMatchObject({ x: 2200, on: desk, elevation: 740 })
  })

  it('the shelf moves up and down too, changing its Lift', () => {
    const p = study()
    const shelf = place(p, 'wall-shelf', 2000, 2775)
    const d = view(p, Object.keys(p.rooms)[0]!, 0)
    const m = elevationMove(p, d, shelf, { x: 2000, y: 1500 }, { x: 2000, y: 1833 }, true, 0.1)!
    expect(m.label).toBe('Lift')
    expect(apply(p, m.recipe).furniture[shelf]).toMatchObject({ x: 2000, elevation: 1730 })
    // Not below the floor, nor through the ceiling.
    expect(apply(p, elevationMove(p, d, shelf, { x: 2000, y: 1500 }, { x: 2000, y: -5000 }, true, 0.1)!.recipe).furniture[shelf]!.elevation).toBe(0)
    expect(apply(p, elevationMove(p, d, shelf, { x: 2000, y: 1500 }, { x: 2000, y: 9000 }, true, 0.1)!.recipe).furniture[shelf]!.elevation).toBe(2200)
  })

  it('a window slides and moves up and down within the wall; a door only slides', () => {
    const p = study()
    const win = studyWindow(p)
    const door = opening(p, northWall(p), 'door', { offset: 3000 })
    p.openings[win]!.offset = 1500
    p.openings[win]!.width = 900
    normalize(p)
    const id = Object.keys(p.rooms)[0]!
    const d = view(p, id, 0)
    const boxOf = (q: Project, oid: Id) => surfacesOf(view(q, id, 0)).flatMap((s) => s.openings).find((o) => o.id === oid)!.box
    const before = boxOf(p, win)
    let next = apply(p, elevationMove(p, d, win, { x: 1500, y: 1500 }, { x: 1700, y: 1800 }, true, 0.1)!.recipe)
    expect(boxOf(next, win).minX - before.minX).toBe(200)
    expect(next.openings[win]!.sill).toBe(1200)
    // The sill stays in the wall (2400 high, the window 1200), and the window at the wall's end.
    next = apply(p, elevationMove(p, d, win, { x: 1500, y: 1500 }, { x: -9000, y: 9000 }, true, 0.1)!.recipe)
    expect(next.openings[win]!.sill).toBe(1200)
    expect(boxOf(next, win).minX).toBe(100)
    next = apply(p, elevationMove(p, d, win, { x: 1500, y: 1500 }, { x: 1500, y: -9000 }, true, 0.1)!.recipe)
    expect(next.openings[win]!.sill).toBe(0)
    // A door ignores up and down.
    expect(elevationMove(p, d, door, { x: 3000, y: 1000 }, { x: 3000, y: 1500 }, true, 0.1)).toBeNull()
    next = apply(p, elevationMove(p, d, door, { x: 3000, y: 1000 }, { x: 2800, y: 1500 }, true, 0.1)!.recipe)
    expect(next.openings[door]).toMatchObject({ sill: 0 })
    expect(boxOf(next, door).minX - boxOf(p, door).minX).toBe(-200)
  })

  it('a door slides the way it is dragged from either side of its wall', () => {
    const p = loop([[0, 0], [6000, 0], [6000, 3000], [0, 3000]])
    wall(p, [3000, 0], [3000, 3000])
    const partition = wallBetween(p, { x: 3000, y: 0 }, { x: 3000, y: 3000 })
    const door = opening(p, partition, 'door', { offset: 1500 })
    for (const [room, bearing] of [[roomAt(p, 1500, 1500), 90], [roomAt(p, 4500, 1500), 270]] as const) {
      const d = view(p, room, bearing)
      const box = surfacesOf(d).flatMap((s) => s.openings).find((o) => o.id === door)!.box
      const next = apply(p, elevationMove(p, d, door, { x: box.minX, y: 1000 }, { x: box.minX + 300, y: 1000 }, true, 0.1)!.recipe)
      const after = surfacesOf(view(next, room, bearing)).flatMap((s) => s.openings).find((o) => o.id === door)!.box
      expect(after.minX - box.minX).toBeCloseTo(300, 5)
    }
  })
})
