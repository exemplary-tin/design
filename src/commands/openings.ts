import { closestOnSegment } from '../geometry/segment'
import { add, dist, norm, scale, sub } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import { newId } from '../model/ids'
import type { Id, Opening, OpeningKind, Project } from '../model/types'

/** Doors and windows (M1b). An opening sits on a wall at an offset from the wall's node a. */

export type NewOpening = Omit<Opening, 'id' | 'levelId'>

export function addOpening(p: Project, o: NewOpening): Id {
  const w = p.walls[o.wallId]
  if (!w) return ''
  const id = newId()
  p.openings[id] = { ...o, id, levelId: w.levelId, offset: Math.round(o.offset) }
  return id
}

export function updateOpening(p: Project, id: Id, props: Partial<Pick<Opening, 'kind' | 'width' | 'height' | 'sill' | 'side' | 'hinge' | 'offset'>>): void {
  const o = p.openings[id]
  if (!o) return
  Object.assign(o, props)
  o.offset = Math.round(o.offset)
}

export function setOpeningKind(p: Project, id: Id, kind: OpeningKind, defaults: { width: number; height: number; sill: number }): void {
  const o = p.openings[id]
  if (!o) return
  const wasWindow = o.kind === 'window'
  o.kind = kind
  if ((kind === 'window') !== wasWindow) {
    o.height = defaults.height
    o.sill = defaults.sill
  }
}

/** Where an opening's centre is on the plan (kept on its wall if the wall got shorter). */
export function openingCentre(p: Project, o: Opening): Vec2 | null {
  const w = p.walls[o.wallId]
  const a = w && p.nodes[w.a]
  const b = w && p.nodes[w.b]
  if (!a || !b) return null
  return add(a, scale(norm(sub(b, a)), Math.min(dist(a, b), Math.max(0, o.offset))))
}

/**
 * The span an opening may use on a wall: from the faces of the walls joined at each end (so a door
 * can't run into the wall around the corner), as distances from node a.
 */
export function clearSpan(p: Project, wallId: Id): { from: number; to: number } | null {
  const w = p.walls[wallId]
  const a = w && p.nodes[w.a]
  const b = w && p.nodes[w.b]
  if (!w || !a || !b) return null
  const margin = (nodeId: Id) =>
    Math.max(0, ...Object.values(p.walls).filter((v) => v.id !== w.id && v.kind !== 'separator' && (v.a === nodeId || v.b === nodeId)).map((v) => v.thickness / 2))
  return { from: margin(w.a), to: dist(a, b) - margin(w.b) }
}

/** Keeps an offset inside the wall's clear span for an opening of `width` (centred if it can't fit). */
export function clampOffset(p: Project, wallId: Id, offset: number, width: number): number {
  const span = clearSpan(p, wallId)
  if (!span) return offset
  const lo = span.from + width / 2
  const hi = span.to - width / 2
  if (lo > hi) return (span.from + span.to) / 2
  return Math.min(hi, Math.max(lo, offset))
}

/** Plan positions of every opening, taken before walls change shape (see `reattachOpenings`). */
export function openingPositions(p: Project): Map<Id, Vec2> {
  const out = new Map<Id, Vec2>()
  for (const o of Object.values(p.openings)) {
    const c = openingCentre(p, o)
    if (c) out.set(o.id, c)
  }
  return out
}

/**
 * After `normalize` has split, merged or removed walls: puts each opening back on the wall piece
 * under its old position, or removes it if no wall is left there; then keeps it inside its wall.
 */
export function reattachOpenings(p: Project, before: Map<Id, Vec2>): void {
  for (const o of Object.values(p.openings)) {
    const pos = before.get(o.id) ?? openingCentre(p, o)
    let best: { id: Id; t: number; d: number } | null = null
    for (const w of Object.values(p.walls)) {
      if (w.levelId !== o.levelId || w.kind === 'separator') continue
      const a = p.nodes[w.a]
      const b = p.nodes[w.b]
      if (!a || !b || !pos) continue
      const c = closestOnSegment(pos, a, b)
      const bias = w.id === o.wallId ? -0.5 : 0 // prefer staying on the same wall when tied
      if (c.dist + bias < (best?.d ?? 3) && c.dist <= 2) best = { id: w.id, t: c.t * dist(a, b), d: c.dist + bias }
    }
    if (!best) {
      delete p.openings[o.id]
      continue
    }
    o.wallId = best.id
    o.offset = Math.round(clampOffset(p, best.id, best.t, o.width))
  }
}

export function deleteOpenings(p: Project, ids: readonly Id[]): void {
  for (const id of ids) delete p.openings[id]
}
