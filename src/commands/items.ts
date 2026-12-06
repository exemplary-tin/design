import { apply, imageToPlan, invert } from '../geometry/affine'
import { add, rotate } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import { newId } from '../model/ids'
import type { Column, Dimension, Id, Note, Project, Underlay } from '../model/types'
import { deleteFurniture, moveFurniture } from './furniture'
import { deleteOpenings } from './openings'
import { deleteWalls } from './walls'

/** Columns, dimensions, notes, the plan image, and deleting any mix of selected things. */

export function addColumn(p: Project, c: Omit<Column, 'id' | 'levelId'>): Id {
  const id = newId()
  p.columns[id] = { ...c, id, levelId: p.levels[0]!.id, x: Math.round(c.x), y: Math.round(c.y) }
  return id
}

export function updateColumn(p: Project, id: Id, props: Partial<Omit<Column, 'id' | 'levelId'>>): void {
  const c = p.columns[id]
  if (!c) return
  Object.assign(c, props)
  c.x = Math.round(c.x)
  c.y = Math.round(c.y)
}

/** A column's outline (a circle is approximated by 32 sides). */
export function columnOutline(c: Column): Vec2[] {
  if (c.round) {
    const pts: Vec2[] = []
    for (let i = 0; i < 32; i++) {
      const t = (i / 32) * Math.PI * 2
      pts.push({ x: c.x + (Math.cos(t) * c.width) / 2, y: c.y + (Math.sin(t) * c.width) / 2 })
    }
    return pts
  }
  const hw = c.width / 2
  const hd = c.depth / 2
  return [
    { x: -hw, y: -hd },
    { x: hw, y: -hd },
    { x: hw, y: hd },
    { x: -hw, y: hd },
  ].map((q) => add({ x: c.x, y: c.y }, rotate(q, c.rotation)))
}

export function addDimension(p: Project, d: Omit<Dimension, 'id' | 'levelId'>): Id {
  const id = newId()
  p.dimensions[id] = { ...d, id, levelId: p.levels[0]!.id, offset: Math.round(d.offset) }
  return id
}

export function addNote(p: Project, n: Omit<Note, 'id' | 'levelId'>): Id {
  const id = newId()
  p.notes[id] = { ...n, id, levelId: p.levels[0]!.id, points: n.points.map((q) => ({ x: Math.round(q.x), y: Math.round(q.y) })) }
  return id
}

export function updateNote(p: Project, id: Id, props: Partial<Pick<Note, 'color' | 'text'>>): void {
  const n = p.notes[id]
  if (n) Object.assign(n, props)
}

/** Moves columns, furniture, dimensions, notes and room labels by the same amount (moving or nudging a selection). */
export function moveItems(p: Project, ids: readonly Id[], delta: Vec2): void {
  const dx = Math.round(delta.x)
  const dy = Math.round(delta.y)
  moveFurniture(p, ids.filter((id) => p.furniture[id]), { x: dx, y: dy })
  for (const id of ids) {
    const c = p.columns[id]
    if (c) {
      c.x += dx
      c.y += dy
    }
    const d = p.dimensions[id]
    if (d) {
      d.a = { x: d.a.x + dx, y: d.a.y + dy }
      d.b = { x: d.b.x + dx, y: d.b.y + dy }
    }
    const n = p.notes[id]
    if (n) n.points = n.points.map((q) => ({ x: q.x + dx, y: q.y + dy }))
    const r = p.rooms[id]
    if (r) {
      const o = { x: (r.labelOffset?.x ?? 0) + dx, y: (r.labelOffset?.y ?? 0) + dy }
      if (o.x === 0 && o.y === 0) delete r.labelOffset
      else r.labelOffset = o
    }
  }
}

export function setUnderlay(p: Project, u: Underlay | null): void {
  p.underlay = u
}

export function updateUnderlay(p: Project, props: Partial<Omit<Underlay, 'src' | 'pxWidth' | 'pxHeight'>>): void {
  if (p.underlay) Object.assign(p.underlay, props)
}

/** Deletes whatever is selected: walls (and their doors and windows), openings, columns, furniture, dimensions, notes. */
export function deleteItems(p: Project, ids: readonly Id[]): void {
  deleteWalls(p, ids.filter((id) => p.walls[id]))
  deleteOpenings(p, ids.filter((id) => p.openings[id]))
  deleteFurniture(p, ids.filter((id) => p.furniture[id]))
  for (const id of ids) {
    delete p.columns[id]
    delete p.dimensions[id]
    delete p.notes[id]
  }
}

/** What kind of thing an id is. */
export type ItemKind = 'wall' | 'opening' | 'room' | 'column' | 'furniture' | 'dimension' | 'note'
export function kindOf(p: Project, id: Id): ItemKind | null {
  if (p.walls[id]) return 'wall'
  if (p.openings[id]) return 'opening'
  if (p.rooms[id]) return 'room'
  if (p.columns[id]) return 'column'
  if (p.furniture[id]) return 'furniture'
  if (p.dimensions[id]) return 'dimension'
  if (p.notes[id]) return 'note'
  return null
}

/**
 * Set the plan image's scale from two points a known distance apart (D-011). The first point stays
 * where it is on the plan; with `straighten`, the image also turns so the line between the points is
 * exactly level or plumb.
 */
export function calibrateUnderlay(p: Project, a: Vec2, b: Vec2, realLength: number, straighten: boolean): void {
  const u = p.underlay
  if (!u || !(realLength > 0)) return
  const toImage = invert(imageToPlan(u))
  const pa = apply(toImage, a)
  const pb = apply(toImage, b)
  const px = Math.hypot(pb.x - pa.x, pb.y - pa.y)
  if (px === 0) return
  let rotation = u.rotation
  if (straighten) {
    const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
    rotation = u.rotation + (Math.round(angle / 90) * 90 - angle)
  }
  const mmPerPx = realLength / px
  const at = apply(imageToPlan({ x: 0, y: 0, mmPerPx, rotation }), pa)
  u.mmPerPx = mmPerPx
  u.rotation = Math.round(rotation * 1e6) / 1e6
  u.x = Math.round(a.x - at.x)
  u.y = Math.round(a.y - at.y)
}
