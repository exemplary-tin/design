import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { planDrawing } from '../derive/drawing'
import { createProject } from '../model/project'
import type { Project } from '../model/types'
import { labelHit } from '../tools/common'
import { moveItems } from './items'
import { moveNodes, moveWallParallel } from './move'
import { normalize } from './normalize'
import { setLabelOffset } from './rooms'
import { addWallPath } from './walls'

/** Moving a room's label (D-037). */

function room(): { p: Project; id: string } {
  const p = createProject('Study')
  addWallPath(p, [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }], true, {
    levelId: 'L1',
    thickness: 200,
    height: 2400,
    reference: 'centre',
    side: 'right',
  })
  normalize(p)
  return { p, id: Object.keys(p.rooms)[0]! }
}

/** One committed edit, as the editor makes it: a new project, normalized (the drawing is cached per project). */
const edit = (p: Project, recipe: (d: Project) => void) =>
  produce(p, (d) => {
    recipe(d)
    normalize(d, p)
  })

const label = (p: Project) => planDrawing(p).rooms[0]!.label
const auto = (p: Project) => planDrawing(p).rooms[0]!.shape.label

describe('room labels', () => {
  it('a moved label is drawn at its offset from the automatic spot', () => {
    const r = room()
    expect(label(r.p)).toEqual(auto(r.p))
    const p = edit(r.p, (d) => setLabelOffset(d, r.id, { x: 800, y: -500 }))
    expect(label(p).x - auto(p).x).toBeCloseTo(800)
    expect(label(p).y - auto(p).y).toBeCloseTo(-500)
  })

  it('travels with the room when the room moves, and the room keeps its name however far it goes', () => {
    const { p: start, id } = room()
    const moved = edit(start, (d) => {
      setLabelOffset(d, id, { x: 800, y: -500 })
      d.rooms[id]!.name = 'Study'
    })
    const before = label(moved)
    // 6 m away: the old anchor is far outside the room now.
    const p = edit(moved, (d) => moveNodes(d, Object.keys(d.nodes), { x: 6000, y: 2000 }))
    expect(p.rooms[id]!.name).toBe('Study')
    expect(p.rooms[id]!.labelOffset).toEqual({ x: 800, y: -500 })
    expect(label(p).x).toBeCloseTo(before.x + 6000)
    expect(label(p).y).toBeCloseTo(before.y + 2000)
  })

  it('goes back to the automatic spot when an edit leaves it off the floor', () => {
    const { p: start, id } = room()
    const moved = edit(start, (d) => setLabelOffset(d, id, { x: 1500, y: 0 })) // near the right-hand wall
    expect(label(moved).x).toBeCloseTo(auto(moved).x + 1500)
    // Pull the right-hand wall in by 1 m: the label would now be outside the room.
    const right = Object.values(moved.walls).find((w) => moved.nodes[w.a]!.x === 4000 && moved.nodes[w.b]!.x === 4000)!
    const a = moved.nodes[right.a]!
    const b = moved.nodes[right.b]!
    const inwards = b.y - a.y > 0 ? 1000 : -1000 // towards x = 0: the wall's left side when it runs upwards
    const p = edit(moved, (d) => moveWallParallel(d, right.id, inwards))
    expect(Math.max(...Object.values(p.nodes).map((n) => n.x))).toBe(3000)
    expect(p.rooms[id]).toBeDefined()
    expect(p.rooms[id]!.labelOffset).toBeUndefined()
    expect(label(p)).toEqual(auto(p))
  })

  it('putting it back (or a zero offset) clears the offset; nudging moves it', () => {
    const { p, id } = room()
    setLabelOffset(p, id, { x: 300, y: 0 })
    expect(p.rooms[id]!.labelOffset).toEqual({ x: 300, y: 0 })
    moveItems(p, [id], { x: -300, y: 0 })
    expect(p.rooms[id]!.labelOffset).toBeUndefined()
    moveItems(p, [id], { x: 0, y: 100 })
    expect(p.rooms[id]!.labelOffset).toEqual({ x: 0, y: 100 })
    setLabelOffset(p, id, null)
    expect(p.rooms[id]!.labelOffset).toBeUndefined()
  })

  it('a label is grabbed around its text, whatever the zoom', () => {
    const at = { x: 2000, y: 1500 }
    expect(labelHit({ x: 2000, y: 1500 }, at, 'Study', 0.1)).toBe(true)
    expect(labelHit({ x: 2500, y: 1500 }, at, 'Study', 0.1)).toBe(true) // 50 px to the side
    expect(labelHit({ x: 2800, y: 1500 }, at, 'Study', 0.1)).toBe(false) // 80 px: past the text
    expect(labelHit({ x: 2000, y: 1500 + 400 }, at, 'Study', 0.1)).toBe(false) // 40 px above
    // Right on its text only (where it wins over furniture under it).
    expect(labelHit({ x: 2000, y: 1500 }, at, 'Study', 0.1, true)).toBe(true)
    expect(labelHit({ x: 2400, y: 1500 - 200 }, at, 'Study', 0.1, true)).toBe(true) // on the size line
    expect(labelHit({ x: 2500, y: 1500 }, at, 'Study', 0.1, true)).toBe(false) // 50 px: beside the text
    expect(labelHit({ x: 2000, y: 1500 + 230 }, at, 'Study', 0.1, true)).toBe(false) // 23 px: above the name
  })
})
