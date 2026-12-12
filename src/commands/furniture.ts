import { entryOf, optionsFor } from '../furniture/catalogue'
import { normalizeAngle, supportAt } from '../furniture/place'
import { add, rotate, sub } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import { newId } from '../model/ids'
import type { Furniture, Id, MaterialId, MaterialSlot, Outline, Project } from '../model/types'

/** Furniture (M2): placing, moving, turning, resizing, copying and removing pieces. */

/** A new piece of a catalogue type at its default size, materials and options. */
export function newPiece(type: string, pose: { x: number; y: number; rotation: number }): Omit<Furniture, 'id' | 'levelId'> {
  const e = entryOf(type)
  const materials: Partial<Record<MaterialSlot, MaterialId>> = {}
  for (const [slot, s] of Object.entries(e.slots) as [MaterialSlot, { default: MaterialId }][]) materials[slot] = s.default
  return {
    type: e.type,
    name: e.label,
    x: pose.x,
    y: pose.y,
    rotation: normalizeAngle(pose.rotation),
    elevation: e.lift ?? 0,
    width: e.size.w,
    depth: e.size.d,
    height: e.size.h,
    materials,
    options: optionsFor(e),
  }
}

export function addFurniture(p: Project, piece: Omit<Furniture, 'id' | 'levelId'>): Id {
  const id = newId()
  const f: Furniture = { ...piece, id, levelId: p.levels[0]!.id, materials: { ...piece.materials }, options: { ...piece.options } }
  if (piece.shape) f.shape = copyOutline(piece.shape, true)
  else delete f.shape
  p.furniture[id] = f
  settle(p, [id])
  return id
}

/** A custom piece's outline, copied (corners in whole mm when `round`). */
export function copyOutline(o: Outline, round = false): Outline {
  const r = (v: number) => (round ? Math.round(v) : v)
  return { points: o.points.map((q) => ({ x: r(q.x), y: r(q.y) })), bulge: [...o.bulge] }
}

export function updateFurniture(p: Project, id: Id, props: Partial<Omit<Furniture, 'id' | 'levelId'>>): void {
  const f = p.furniture[id]
  if (!f) return
  Object.assign(f, props)
  // A lift typed by hand takes it off whatever it sat on.
  if (props.elevation !== undefined && props.on === undefined) delete f.on
}

/** The pieces and everything sitting on them (what moves when they move). */
export function withChildren(p: Project, ids: readonly Id[]): Id[] {
  const out = new Set(ids.filter((id) => p.furniture[id]))
  let grew = true
  while (grew) {
    grew = false
    for (const f of Object.values(p.furniture)) {
      if (f.on && out.has(f.on) && !out.has(f.id)) {
        out.add(f.id)
        grew = true
      }
    }
  }
  return [...out]
}

/** Before a move: the piece with a top over each small piece standing on the floor (or lifted by hand). */
function topsOver(p: Project, ids: readonly Id[]): Map<Id, Id | null> {
  const out = new Map<Id, Id | null>()
  for (const id of ids) {
    const f = p.furniture[id]
    if (f && !f.on && entryOf(f.type).small) out.set(id, supportAt(p, f, new Set([id]))?.id ?? null)
  }
  return out
}

/**
 * Small pieces (D-040) find what they sit on now: the topmost piece with a top under their centre, or
 * the floor if they were sitting on something and aren't any more. With `before` (from `topsOver`), a
 * piece standing under a desk stays at its height while it moves about under that same desk; it goes on
 * top only when it comes onto a piece from outside it (D-051).
 */
export function settle(p: Project, ids: readonly Id[], before?: ReadonlyMap<Id, Id | null>): void {
  for (const id of ids) {
    const f = p.furniture[id]
    if (!f || !entryOf(f.type).small) continue
    const under = supportAt(p, f, new Set([id]))
    if (!f.on && under && before?.get(id) === under.id) continue
    if (under) {
      f.on = under.id
      f.elevation = under.elevation + under.height
    } else if (f.on) {
      delete f.on
      f.elevation = 0
    }
  }
}

/** Moves pieces (and what sits on them) by `delta`; small pieces moved without their support find a new one. */
export function moveFurniture(p: Project, ids: readonly Id[], delta: Vec2): void {
  const moved = withChildren(p, ids)
  const set = new Set(moved)
  const loose = moved.filter((id) => !set.has(p.furniture[id]!.on ?? ''))
  const before = topsOver(p, loose)
  for (const id of moved) {
    const f = p.furniture[id]!
    f.x += delta.x
    f.y += delta.y
  }
  settle(p, loose, before)
}

/** Puts a piece at a new place and rotation; what sits on it moves and turns with it. */
export function setPose(p: Project, id: Id, pose: { x: number; y: number; rotation: number }): void {
  const f = p.furniture[id]
  if (!f) return
  const before = topsOver(p, [id])
  const turn = pose.rotation - f.rotation
  const from = { x: f.x, y: f.y }
  for (const cid of withChildren(p, [id])) {
    const c = p.furniture[cid]!
    if (cid !== id) {
      const at = add(pose, rotate(sub(c, from), turn))
      c.x = at.x
      c.y = at.y
      c.rotation = normalizeAngle(c.rotation + turn)
    }
  }
  f.x = pose.x
  f.y = pose.y
  f.rotation = normalizeAngle(pose.rotation)
  settle(p, [id], before)
}

/**
 * Turns pieces and columns by `deg` (counter-clockwise): one about its own centre, several about
 * the middle of them all, so an arrangement turns as one (D-046). What sits on a piece turns with it.
 */
export function turnItems(p: Project, ids: readonly Id[], deg: number): void {
  const pieces = withChildren(p, ids)
  const columns = ids.filter((id) => p.columns[id])
  const roots = pieces.filter((id) => !pieces.includes(p.furniture[id]!.on ?? ''))
  const centres: Vec2[] = [...roots.map((id) => p.furniture[id]!), ...columns.map((id) => p.columns[id]!)]
  if (centres.length === 0) return
  const before = topsOver(p, roots)
  const xs = centres.map((c) => c.x)
  const ys = centres.map((c) => c.y)
  const about = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }
  for (const id of pieces) {
    const f = p.furniture[id]!
    const at = add(about, rotate(sub(f, about), deg))
    f.x = at.x
    f.y = at.y
    f.rotation = normalizeAngle(f.rotation + deg)
  }
  for (const id of columns) {
    const c = p.columns[id]!
    const at = add(about, rotate(sub(c, about), deg))
    c.x = Math.round(at.x)
    c.y = Math.round(at.y)
    c.rotation = normalizeAngle(c.rotation + deg)
  }
  settle(p, roots, before)
}

export type Side = 'left' | 'right' | 'front' | 'back'

/** Keeps a size within the piece's limits (mm, whole). */
export function clampSize(type: string, dim: 'w' | 'd' | 'h', v: number): number {
  const e = entryOf(type)
  return Math.round(Math.min(e.max[dim], Math.max(e.min[dim], v)))
}

/** Sets a piece's width or depth by moving one side; the opposite side stays where it is. */
export function resizeSide(p: Project, id: Id, side: Side, size: number): void {
  const f = p.furniture[id]
  if (!f) return
  const across = side === 'left' || side === 'right'
  const now = across ? f.width : f.depth
  const next = clampSize(f.type, across ? 'w' : 'd', size)
  const grow = next - now
  if (grow === 0) return
  // The centre moves half the change towards the side that moves (frame x right, y back).
  const dir = { left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, front: { x: 0, y: -1 }, back: { x: 0, y: 1 } }[side]
  const shift = rotate({ x: (dir.x * grow) / 2, y: (dir.y * grow) / 2 }, f.rotation)
  if (across) f.width = next
  else f.depth = next
  f.x += shift.x
  f.y += shift.y
}

/**
 * Sets sizes from the Properties panel: the width about the centre, the depth keeping the back where it
 * is (pieces usually stand against a wall), the height upwards.
 */
export function resizeFurniture(p: Project, id: Id, size: { width?: number; depth?: number; height?: number }): void {
  const f = p.furniture[id]
  if (!f) return
  if (size.width !== undefined) f.width = clampSize(f.type, 'w', size.width)
  if (size.depth !== undefined) resizeSide(p, id, 'front', size.depth)
  if (size.height !== undefined) f.height = clampSize(f.type, 'h', size.height)
}

/** Copies pieces (with what sits on them) beside the originals; returns the copies' ids. */
export function duplicateFurniture(p: Project, ids: readonly Id[]): Id[] {
  const all = withChildren(p, ids)
  if (all.length === 0) return []
  const first = p.furniture[all[0]!]!
  let offset: Vec2
  if (all.filter((id) => !all.includes(p.furniture[id]!.on ?? '')).length === 1) {
    offset = rotate({ x: first.width + 100, y: 0 }, first.rotation)
  } else {
    const xs = all.flatMap((id) => {
      const f = p.furniture[id]!
      return [f.x - Math.max(f.width, f.depth) / 2, f.x + Math.max(f.width, f.depth) / 2]
    })
    offset = { x: Math.max(...xs) - Math.min(...xs) + 100, y: 0 }
  }
  const copies = new Map<Id, Id>()
  for (const id of all) copies.set(id, newId())
  // A copy of a tower standing under a desk stands under that desk (or its copy) too (D-051).
  const before = new Map<Id, Id | null>()
  for (const [id, top] of topsOver(p, all)) before.set(copies.get(id)!, top === null ? null : (copies.get(top) ?? top))
  for (const id of all) {
    const f = p.furniture[id]!
    const copy: Furniture = {
      ...f,
      id: copies.get(id)!,
      x: Math.round(f.x + offset.x),
      y: Math.round(f.y + offset.y),
      materials: { ...f.materials },
      options: { ...f.options },
    }
    if (f.shape) copy.shape = copyOutline(f.shape)
    if (f.on) {
      const parent = copies.get(f.on)
      if (parent) copy.on = parent
      else delete copy.on
    }
    p.furniture[copy.id] = copy
  }
  const made = [...copies.values()]
  settle(p, made.filter((id) => !p.furniture[id]!.on), before)
  return ids.filter((id) => p.furniture[id]).map((id) => copies.get(id)!)
}

/** Removes pieces and what sits on them (D-048), as moving, turning and copying take it along. */
export function deleteFurniture(p: Project, ids: readonly Id[]): void {
  for (const id of withChildren(p, ids)) delete p.furniture[id]
}

/**
 * Part of `normalize`: sizes and places in whole millimetres, angles kept in 0–360°, and a piece that
 * sits on another keeps to that piece's top (D-040); if that piece is gone it stands on the floor.
 */
export function syncFurniture(p: Project): void {
  if (!p.furniture) return
  const all = Object.values(p.furniture)
  for (const f of all) {
    f.x = Math.round(f.x)
    f.y = Math.round(f.y)
    f.width = Math.max(1, Math.round(f.width))
    f.depth = Math.max(1, Math.round(f.depth))
    f.height = Math.max(1, Math.round(f.height))
    f.elevation = Math.max(0, Math.round(f.elevation))
    const r = normalizeAngle(f.rotation)
    if (r !== f.rotation) f.rotation = r
  }
  for (let pass = 0; pass < 3; pass++) {
    for (const f of all) {
      if (!f.on) continue
      const under = p.furniture[f.on]
      if (!under || under.id === f.id) {
        delete f.on
        f.elevation = 0
        continue
      }
      const top = under.elevation + under.height
      if (f.elevation !== top) f.elevation = top
    }
  }
}
