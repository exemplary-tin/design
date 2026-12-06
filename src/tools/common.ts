import { isEditable, isShown } from '../commands/layers'
import { openingCentre } from '../commands/openings'
import { planDrawing } from '../derive/drawing'
import { separatorLines, wallGeometry } from '../derive/plan'
import { gridLevel } from '../geometry/grid'
import { inRoom } from '../geometry/rooms'
import { closestOnSegment, pointInPolygon } from '../geometry/segment'
import type { SnapTarget, SnapWall } from '../geometry/snap'
import { add, dist, norm, perpLeft, scale, sub } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import type { Id, Project } from '../model/types'
import type { WallReference } from '../commands/walls'

/**
 * What drawing snaps to. Drawing along centre lines: wall corners and centre lines. Drawing along
 * inside faces (tape-measure sizes, D-016): the corners and faces of the walls, which is where a tape
 * measure starts. Room dividers count either way. Nothing while the walls layer is hidden (D-032).
 */
export function drawSnapTargets(p: Project, reference: WallReference): { nodes: SnapTarget[]; walls: SnapWall[] } {
  if (!isShown(p, 'walls')) return { nodes: [], walls: [] }
  const geometry = [...wallGeometry(p).values()]
  const seps = separatorLines(p)
  const nodes: SnapTarget[] = []
  const walls: SnapWall[] = seps.map((s) => ({ id: s.id, a: s.a, b: s.b }))
  for (const s of seps) nodes.push({ id: `${s.id}:a`, p: s.a }, { id: `${s.id}:b`, p: s.b })
  if (reference === 'centre') {
    for (const n of Object.values(p.nodes)) nodes.push({ id: n.id, p: { x: n.x, y: n.y } })
    for (const g of geometry) walls.push({ id: g.id, a: g.a, b: g.b })
  } else {
    for (const g of geometry) {
      g.polygon.forEach((q, i) => {
        // Skip the outline points that are the wall's own centre-line ends (they sit inside the junction).
        if (dist(q, g.a) > 0.5 && dist(q, g.b) > 0.5) nodes.push({ id: `${g.id}:${i}`, p: q })
      })
      const h = g.thickness / 2
      const n = perpLeft(g.dir)
      for (const side of [1, -1]) walls.push({ id: g.id, a: add(g.a, scale(n, side * h)), b: add(g.b, scale(n, side * h)) })
    }
  }
  return { nodes, walls }
}

/** The grid step a first corner snaps to, or 0 (no grid) while the grid is hidden (D-032). */
export function gridStepFor(p: Project, zoom: number): number {
  return isShown(p, 'grid') ? gridLevel(zoom).minor : 0
}

/** The wall id a snap reference points at ("abc", "abc:3" or "abc:a"), if it is a wall. */
export function wallOfRef(p: Project, ref: string | undefined): Id | null {
  if (!ref) return null
  const id = ref.split(':')[0]!
  return p.walls[id] ? id : null
}

/** `label`: a room's label (the id is the room's), which can be dragged (D-037). */
export type Hit =
  | { kind: 'opening' | 'column' | 'furniture' | 'dimension' | 'note' | 'label' | 'wall' | 'room'; id: Id }

/**
 * Where a room label can be grabbed, in plan mm: its name, area and size lines (drawn at a fixed screen
 * size, so the box is worked out in screen pixels around the label spot). `tight`: only right on its
 * text — there it wins over furniture under it; around it, the furniture does.
 */
export function labelHit(at: Vec2, label: Vec2, name: string, zoom: number, tight = false): boolean {
  if (tight) {
    const half = Math.max(name.length * 9, 90) / 2 / zoom
    return Math.abs(at.x - label.x) <= half && at.y <= label.y + 21 / zoom && at.y >= label.y - 27 / zoom
  }
  const halfWidth = Math.max(name.length * 9, 130) / 2 / zoom
  return Math.abs(at.x - label.x) <= halfWidth && at.y <= label.y + 24 / zoom && at.y >= label.y - 30 / zoom
}

/**
 * Every piece of furniture under the pointer, topmost first (D-052): those with a part right under it,
 * then those with the edge of a thin part (a leg, a lamp's pole) near it. Only on a layer that can be
 * changed.
 */
export function furnitureStackAt(p: Project, at: Vec2, zoom: number): Id[] {
  if (!isEditable(p, 'furniture')) return []
  const parts = planDrawing(p).furniture
  const out: Id[] = []
  for (let i = parts.length - 1; i >= 0; i--) {
    const part = parts[i]!
    if (!out.includes(part.id) && pointInPolygon(at, part.outline)) out.push(part.id)
  }
  const reach = 5 / zoom
  for (let i = parts.length - 1; i >= 0; i--) {
    const { id, outline: o } = parts[i]!
    if (!out.includes(id) && o.some((q, k) => closestOnSegment(at, q, o[(k + 1) % o.length]!).dist <= reach)) out.push(id)
  }
  return out
}

/** The piece of furniture whose part (the topmost one) is under the pointer, on a layer that can be changed. */
export function furnitureAt(p: Project, at: Vec2, zoom: number): Id | null {
  return furnitureStackAt(p, at, zoom)[0] ?? null
}

/**
 * The thing under the pointer, in order: doors and windows, columns, dimensions, notes, room labels
 * (right on their text), furniture, the rest of a room label's box, walls and room dividers, then rooms
 * (only when `rooms` is true: a room is picked by a tap, not by a drag). Things on hidden or locked
 * layers are passed over (D-032). With `only: 'furniture'` (the Furniture tool, D-043), nothing else
 * is picked.
 */
export function itemAt(p: Project, at: Vec2, zoom: number, opts: { rooms: boolean; only?: 'furniture' }): Hit | null {
  if (opts.only === 'furniture') {
    const id = furnitureAt(p, at, zoom)
    return id ? { kind: 'furniture', id } : null
  }
  const px = (n: number) => n / zoom
  const drawing = planDrawing(p)
  const geometry = wallGeometry(p)
  const walls = isEditable(p, 'walls')

  for (const o of isEditable(p, 'openings') ? Object.values(p.openings) : []) {
    const g = geometry.get(o.wallId)
    const c = openingCentre(p, o)
    if (!g || !c) continue
    const rel = sub(at, c)
    const along = rel.x * g.dir.x + rel.y * g.dir.y
    const across = rel.x * -g.dir.y + rel.y * g.dir.x
    if (Math.abs(along) <= o.width / 2 && Math.abs(across) <= Math.max(g.thickness / 2, px(10))) return { kind: 'opening', id: o.id }
  }
  for (const c of walls ? drawing.columns : []) {
    if (pointInPolygon(at, c.outline) || c.outline.some((q, i) => closestOnSegment(at, q, c.outline[(i + 1) % c.outline.length]!).dist <= px(6))) {
      return { kind: 'column', id: c.id }
    }
  }
  for (const d of isEditable(p, 'dimensions') ? Object.values(p.dimensions) : []) {
    const n = perpLeft(norm(sub(d.b, d.a)))
    const a = add(d.a, scale(n, d.offset))
    const b = add(d.b, scale(n, d.offset))
    if (closestOnSegment(at, a, b).dist <= px(8)) return { kind: 'dimension', id: d.id }
  }
  if (isEditable(p, 'notes')) {
    for (const note of Object.values(p.notes)) {
      if (note.kind === 'text') {
        const q = note.points[0]
        const w = px(((note.text ?? '').length + 1) * 8)
        if (q && at.x >= q.x - px(4) && at.x <= q.x + w && at.y <= q.y + px(6) && at.y >= q.y - px(18)) return { kind: 'note', id: note.id }
        continue
      }
      const pts = note.closed ? [...note.points, note.points[0]!] : note.points
      for (let i = 1; i < pts.length; i++) if (closestOnSegment(at, pts[i - 1]!, pts[i]!).dist <= px(8)) return { kind: 'note', id: note.id }
    }
  }
  if (walls) for (const r of drawing.rooms) if (labelHit(at, r.label, r.room.name || 'Room', zoom, true)) return { kind: 'label', id: r.room.id }
  const piece = furnitureAt(p, at, zoom)
  if (piece) return { kind: 'furniture', id: piece }
  if (!walls) return null
  for (const r of drawing.rooms) if (labelHit(at, r.label, r.room.name || 'Room', zoom)) return { kind: 'label', id: r.room.id }
  let best: { id: Id; d: number } | null = null
  for (const g of geometry.values()) {
    const c = closestOnSegment(at, g.a, g.b)
    if (c.dist <= Math.max(g.thickness / 2, px(8)) && (!best || c.dist < best.d)) best = { id: g.id, d: c.dist }
  }
  for (const s of separatorLines(p)) {
    const c = closestOnSegment(at, s.a, s.b)
    if (c.dist <= px(8) && (!best || c.dist < best.d)) best = { id: s.id, d: c.dist }
  }
  if (best) return { kind: 'wall', id: best.id }
  if (opts.rooms) {
    const r = drawing.rooms.find((rd) => inRoom(at, rd.shape))
    if (r) return { kind: 'room', id: r.room.id }
  }
  return null
}

/** The nearest solid wall to a point within `reach` mm, with the distance along it from node a (none while walls are hidden). */
export function wallNear(p: Project, at: Vec2, reach: number): { id: Id; along: number; across: number } | null {
  if (!isShown(p, 'walls')) return null
  let best: { id: Id; along: number; across: number; d: number } | null = null
  for (const g of wallGeometry(p).values()) {
    const c = closestOnSegment(at, g.a, g.b)
    if (c.dist <= Math.max(reach, g.thickness / 2) && (!best || c.dist < best.d)) {
      const rel = sub(at, g.a)
      best = { id: g.id, along: c.t * g.length, across: rel.x * -g.dir.y + rel.y * g.dir.x, d: c.dist }
    }
  }
  return best ? { id: best.id, along: best.along, across: best.across } : null
}

export { dist }
