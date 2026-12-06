import { inRoom, onFloor, roomShapes } from '../geometry/rooms'
import type { RoomShape } from '../geometry/rooms'
import { add } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import { newId } from '../model/ids'
import type { Id, Project, Room } from '../model/types'

/**
 * Keeps the stored rooms in step with the rooms the walls enclose (runs at the end of `normalize`).
 * A room found keeps the stored room that was enclosed by the very same walls before the edit (given
 * `before`), so a room keeps its name however far it is moved; otherwise the stored room whose anchor
 * lies inside it. If several qualify (walls between them were removed), the larger one's name survives.
 * A room found without one gets a new, unnamed room; stored rooms no longer enclosed are removed.
 * Anchors move to each room's label spot, so a split keeps the name on the side where the label was.
 * A moved label that an edit left off the floor goes back to the automatic spot (D-037).
 */
export function syncRooms(p: Project, before?: Project): void {
  if (!p.rooms) return
  for (const level of p.levels) {
    const shapes = roomShapes(p, level.id)
    const stored = Object.values(p.rooms).filter((r) => r.levelId === level.id)
    // Which walls (as the face's key) enclosed each stored room before the edit.
    const keyBefore = new Map<Id, string>()
    if (before) {
      const old = roomShapes(before, level.id)
      for (const r of stored) {
        const s = old.find((o) => inRoom(r.anchor, o))
        if (s) keyBefore.set(r.id, s.key)
      }
    }
    const kept = new Set<Id>()
    const owner = new Map<RoomShape, Room>()
    const claim = (shape: RoomShape, candidates: Room[]) => {
      const winner = candidates.sort((a, b) => b.area - a.area)[0]
      if (!winner) return
      owner.set(shape, winner)
      kept.add(winner.id)
    }
    for (const shape of shapes) claim(shape, stored.filter((r) => !kept.has(r.id) && keyBefore.get(r.id) === shape.key))
    for (const shape of shapes) {
      if (!owner.has(shape)) claim(shape, stored.filter((r) => !kept.has(r.id) && inRoom(r.anchor, shape)))
    }
    for (const shape of shapes) {
      const winner = owner.get(shape)
      const area = Math.round(shape.netArea)
      const anchor = { x: Math.round(shape.label.x), y: Math.round(shape.label.y) }
      if (winner) {
        const r = p.rooms[winner.id]!
        if (r.anchor.x !== anchor.x || r.anchor.y !== anchor.y) r.anchor = anchor
        if (r.area !== area) r.area = area
        if (r.labelOffset && !onFloor(add(shape.label, r.labelOffset), shape)) delete r.labelOffset
      } else {
        const id = newId()
        p.rooms[id] = { id, levelId: level.id, name: '', anchor, area }
        kept.add(id)
      }
    }
    for (const r of stored) if (!kept.has(r.id)) delete p.rooms[r.id]
  }
}

/** Move a room's label to `offset` mm from its automatic spot; null (or no offset) puts it back there. */
export function setLabelOffset(p: Project, id: Id, offset: Vec2 | null): void {
  const r = p.rooms[id]
  if (!r) return
  if (!offset || (Math.round(offset.x) === 0 && Math.round(offset.y) === 0)) delete r.labelOffset
  else r.labelOffset = { x: Math.round(offset.x), y: Math.round(offset.y) }
}

export function setRoomName(p: Project, id: Id, name: string): void {
  const r = p.rooms[id]
  if (r) r.name = name.trim()
}
