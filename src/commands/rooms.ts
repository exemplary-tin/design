import { inRoom, roomShapes } from '../geometry/rooms'
import { newId } from '../model/ids'
import type { Id, Project } from '../model/types'

/**
 * Keeps the stored rooms in step with the rooms the walls enclose (runs at the end of `normalize`).
 * Each room found keeps the stored room whose anchor lies inside it; if several do (walls between them
 * were removed), the larger one's name survives. A room found without one gets a new, unnamed room;
 * stored rooms no longer enclosed are removed. Anchors move to each room's label spot, so a split
 * keeps the name on the side where the label was.
 */
export function syncRooms(p: Project): void {
  if (!p.rooms) return
  for (const level of p.levels) {
    const shapes = roomShapes(p, level.id)
    const stored = Object.values(p.rooms).filter((r) => r.levelId === level.id)
    const kept = new Set<Id>()
    for (const shape of shapes) {
      const candidates = stored.filter((r) => !kept.has(r.id) && inRoom(r.anchor, shape))
      candidates.sort((a, b) => b.area - a.area)
      const winner = candidates[0]
      const area = Math.round(shape.netArea)
      const anchor = { x: Math.round(shape.label.x), y: Math.round(shape.label.y) }
      if (winner) {
        kept.add(winner.id)
        const r = p.rooms[winner.id]!
        if (r.anchor.x !== anchor.x || r.anchor.y !== anchor.y) r.anchor = anchor
        if (r.area !== area) r.area = area
      } else {
        const id = newId()
        p.rooms[id] = { id, levelId: level.id, name: '', anchor, area }
        kept.add(id)
      }
    }
    for (const r of stored) if (!kept.has(r.id)) delete p.rooms[r.id]
  }
}

export function setRoomName(p: Project, id: Id, name: string): void {
  const r = p.rooms[id]
  if (r) r.name = name.trim()
}
