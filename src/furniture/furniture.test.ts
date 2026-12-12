import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { addFurniture, deleteFurniture, duplicateFurniture, moveFurniture, newPiece, resizeFurniture, resizeSide, setPose, turnItems, updateFurniture } from '../commands/furniture'
import { normalize } from '../commands/normalize'
import { addWallPath } from '../commands/walls'
import { planDrawing } from '../derive/drawing'
import { createProject } from '../model/project'
import { furnitureStackAt } from '../tools/common'
import type { Project } from '../model/types'
import { buildEntry } from './build'
import { CATALOGUE, entryOf, searchCatalogue } from './catalogue'
import { backTo, wallFaces, wallReach, wallSnap } from './place'
import { footprint, pieceSymbol, topView } from './symbol'

const parts = (type: string, w?: number, d?: number, h?: number, options: Record<string, string> = {}) => {
  const e = entryOf(type)
  return buildEntry(e, w ?? e.size.w, d ?? e.size.d, h ?? e.size.h, options)
}
const count = (type: string, role: string, ...size: [number?, number?, number?]) => parts(type, ...size).filter((p) => p.role === role).length

describe('the kit of parts and smart sizing (D-034)', () => {
  it('builds every catalogue piece inside its own box, at its default size', () => {
    for (const e of CATALOGUE) {
      const ps = buildEntry(e, e.size.w, e.size.d, e.size.h, {})
      expect(ps.length, e.type).toBeGreaterThan(0)
      for (const p of ps) {
        expect(p.x1 - p.x0, `${e.type} ${p.role}`).toBeGreaterThan(0)
        expect(p.z0, `${e.type} ${p.role}`).toBeGreaterThanOrEqual(0)
        expect(p.z1, `${e.type} ${p.role}`).toBeLessThanOrEqual(e.size.h + 0.001)
      }
      const views = topView(ps)
      for (const v of views) for (const q of v.outline) {
        expect(q.x, `${e.type} ${v.role}`).toBeGreaterThan(-60)
        expect(q.x, `${e.type} ${v.role}`).toBeLessThan(e.size.w + 60)
        expect(q.y, `${e.type} ${v.role}`).toBeGreaterThan(-60)
        expect(q.y, `${e.type} ${v.role}`).toBeLessThan(e.size.d + 60)
      }
    }
  })

  it('desk legs stay 50 mm square at the corners, however wide the desk', () => {
    for (const w of [800, 1400, 2400]) {
      const legs = parts('desk', w, 700, 740).filter((p) => p.role === 'leg')
      expect(legs).toHaveLength(4)
      for (const l of legs) {
        expect(l.x1 - l.x0).toBe(50)
        expect(l.y1 - l.y0).toBe(50)
        expect(l.z1).toBe(715) // up to the underside of the 25 mm top
      }
      expect(Math.min(...legs.map((l) => l.x0))).toBe(30)
      expect(Math.max(...legs.map((l) => l.x1))).toBe(w - 30)
    }
    expect(count('desk', 'leg', 1400, 700, 740)).toBe(4)
    expect(parts('desk', 1400, 700, 740, { base: 'panels' }).filter((p) => p.role === 'leg')).toHaveLength(0)
    expect(parts('desk', 1400, 700, 740, { base: 'panels' }).filter((p) => p.role === 'side')).toHaveLength(2)
  })

  it('a bookcase gets a shelf about every 350 mm of height', () => {
    expect(count('bookcase', 'shelf', 800, 300, 1800)).toBe(4)
    expect(count('bookcase', 'shelf', 800, 300, 900)).toBe(1)
    expect(count('bookcase', 'shelf', 800, 300, 2100)).toBe(5)
    // Evenly spaced: equal openings between the bottom, the shelves and the top.
    const shelves = parts('bookcase', 800, 300, 1800).filter((p) => p.role === 'shelf').sort((a, b) => a.z0 - b.z0)
    const gaps = [shelves[0]!.z0 - 78, ...shelves.slice(1).map((s, i) => s.z0 - shelves[i]!.z1), 1800 - 18 - shelves.at(-1)!.z1]
    for (const g of gaps) expect(g).toBeCloseTo(gaps[0]!, 6)
  })

  it('a cabinet gets a door for every 600 mm of width or less, each with a knob', () => {
    expect(count('cabinet', 'door', 600, 450, 750)).toBe(1)
    expect(count('cabinet', 'door', 800, 450, 750)).toBe(2)
    expect(count('cabinet', 'door', 1200, 450, 750)).toBe(2)
    expect(count('cabinet', 'door', 1300, 450, 750)).toBe(3)
    expect(count('cabinet', 'handle', 1300, 450, 750)).toBe(3)
    // The knob sits near the top of a low door and at hand height on a tall one.
    expect(parts('cabinet', 800, 450, 750).find((p) => p.role === 'handle')!.z1).toBeGreaterThan(600)
    const tall = parts('cabinet', 800, 450, 1800).find((p) => p.role === 'handle')!
    expect(tall.z1).toBeGreaterThan(900)
    expect(tall.z1).toBeLessThan(1100)
  })

  it('drawer fronts share the height', () => {
    expect(count('drawers', 'drawer front', 400, 500, 600)).toBe(3)
    expect(count('drawers', 'drawer front', 400, 500, 300)).toBe(2)
    expect(count('drawers', 'handle', 400, 500, 900)).toBe(4)
  })

  it('an office chair stands on five legs turned evenly around its column', () => {
    const legs = parts('office-chair').filter((p) => p.role === 'base leg')
    expect(legs.map((l) => l.turn?.deg)).toEqual([0, 72, 144, 216, 288])
    expect(count('office-chair', 'arm')).toBe(2)
    expect(parts('office-chair', undefined, undefined, undefined, { arms: 'no' }).filter((p) => p.role === 'arm')).toHaveLength(0)
  })

  it('an L-desk with its return on the right is the left one mirrored', () => {
    const left = topView(parts('l-desk')).find((v) => v.role === 'top')!.outline
    const right = topView(parts('l-desk', undefined, undefined, undefined, { side: 'right' })).find((v) => v.role === 'top')!.outline
    expect(left).toHaveLength(6)
    const w = entryOf('l-desk').size.w
    // The cut-out corner (in front of the main run) is on the right for "left", on the left for "right".
    expect(left.some((q) => q.x === 600 && q.y === 0)).toBe(true)
    expect(right.some((q) => q.x === w - 600 && q.y === 0)).toBe(true)
  })

  it('search finds pieces by name, category and other words', () => {
    expect(searchCatalogue('desk', null).map((e) => e.type)).toEqual(expect.arrayContaining(['desk', 'l-desk']))
    expect(searchCatalogue('sideboard', null).map((e) => e.type)).toEqual(['console'])
    expect(searchCatalogue('', 'desk-top').map((e) => e.type)).toEqual(['monitor', 'laptop', 'tower'])
    expect(searchCatalogue('LAMP', 'lighting')).toHaveLength(2)
  })
})

// ── In a project ─────────────────────────────────────────────────────────────────────────────

/** A 4 m × 3 m room (inside faces at x 100…3900, y 100…2900). */
function room(): Project {
  const p = createProject('Study')
  addWallPath(p, [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }], true, {
    levelId: 'L1',
    thickness: 200,
    height: 2400,
    reference: 'centre',
    side: 'right',
  })
  normalize(p)
  return p
}

const edit = (p: Project, recipe: (d: Project) => void) =>
  produce(p, (d) => {
    recipe(d)
    normalize(d, p)
  })

describe('placing against walls (D-040, D-049, D-050)', () => {
  const faces = wallFaces(room())
  const desk = { width: 1400, depth: 700 }

  it('turns the back to the nearest wall and sits flush, within 100 mm', () => {
    // North wall: inside face at y = 2900. A desk whose back would be 100 mm off it.
    expect(wallSnap(faces, desk, { x: 2000, y: 2900 - 350 - 100 })).toEqual({ x: 2000, y: 2550, rotation: 0 })
    // East wall (inside face x = 3900): the back turns east.
    const east = wallSnap(faces, desk, { x: 3900 - 350 - 80, y: 1500 })!
    expect(east.rotation).toBe(270)
    expect(east.x).toBeCloseTo(3550)
    expect(east.y).toBeCloseTo(1500)
    // South wall: the back turns south.
    expect(wallSnap(faces, desk, { x: 2000, y: 100 + 350 + 50 })!.rotation).toBe(180)
    // Too far from every wall: nothing.
    expect(wallSnap(faces, desk, { x: 2000, y: 1500 })).toBeNull()
    expect(wallSnap(faces, desk, { x: 2000, y: 2900 - 350 - 120 })).toBeNull()
  })

  it('reaches about 12 screen pixels, never more than 100 mm', () => {
    expect(wallReach(0.05)).toBe(100) // zoomed out: 12 px would be 240 mm
    expect(wallReach(0.24)).toBe(50) // zoomed in
    const near = { x: 2000, y: 2900 - 350 - 70 } // 70 mm off the wall
    expect(wallSnap(faces, desk, near, wallReach(0.1))).not.toBeNull()
    expect(wallSnap(faces, desk, near, wallReach(0.24))).toBeNull()
  })

  it('a piece being moved keeps its angle: it snaps only to a wall it is square to', () => {
    // Turned 30°: no wall snaps it.
    expect(wallSnap(faces, desk, { x: 2000, y: 2900 - 350 - 50 }, 100, 30)).toBeNull()
    // Back to the north wall already: flush.
    expect(wallSnap(faces, desk, { x: 2000, y: 2900 - 350 - 50 }, 100, 0)).toEqual({ x: 2000, y: 2550, rotation: 0 })
    // Front to the north wall (180°): flush too, still facing it.
    expect(wallSnap(faces, desk, { x: 2000, y: 2900 - 350 - 50 }, 100, 180)).toEqual({ x: 2000, y: 2550, rotation: 180 })
    // End-on to the east wall (rotation 0): its side goes flush, it isn't turned.
    const end = wallSnap(faces, desk, { x: 3900 - 700 - 60, y: 1500 }, 100, 0)!
    expect(end.rotation).toBe(0)
    expect(end.x).toBeCloseTo(3200)
    expect(end.y).toBeCloseTo(1500)
    // Side-on near the north wall (rotation 90: the desk's width runs north-south).
    const side = wallSnap(faces, desk, { x: 2000, y: 2900 - 700 - 40 }, 100, 90)!
    expect(side).toMatchObject({ x: 2000, rotation: 90 })
    expect(side.y).toBeCloseTo(2200)
  })

  it('a piece being moved into a corner goes flush against both walls', () => {
    // End-on to the east wall, near the north-east corner: its back (north) slides onto the north wall.
    const snapped = wallSnap(faces, desk, { x: 3900 - 700 - 30, y: 2900 - 350 - 60 }, 100, 0)!
    expect(snapped.rotation).toBe(0)
    expect(snapped.x).toBeCloseTo(3200)
    expect(snapped.y).toBeCloseTo(2550)
  })

  it('in a corner, also slides flush against the side wall', () => {
    const snapped = wallSnap(faces, desk, { x: 100 + 700 + 90, y: 2900 - 350 - 40 })!
    expect(snapped.rotation).toBe(0)
    expect(snapped.x).toBeCloseTo(800) // the left side on the west wall's face
    expect(snapped.y).toBeCloseTo(2550)
  })

  it('back-to-wall turns for every direction', () => {
    expect(backTo({ x: 0, y: -1 })).toBe(0)
    expect(backTo({ x: 1, y: 0 })).toBe(90)
    expect(backTo({ x: 0, y: 1 })).toBe(180)
    expect(backTo({ x: -1, y: 0 })).toBe(270)
  })

  it('no walls to snap to while the walls layer is hidden', () => {
    const p = room()
    p.view.layers.walls.visible = false
    expect(wallFaces(p)).toEqual([])
  })
})

describe('things on things (D-040)', () => {
  function deskWithMonitor() {
    let p = room()
    let desk = ''
    let monitor = ''
    p = edit(p, (d) => {
      desk = addFurniture(d, newPiece('desk', { x: 2000, y: 1500, rotation: 0 }))
    })
    p = edit(p, (d) => {
      monitor = addFurniture(d, newPiece('monitor', { x: 2000, y: 1700, rotation: 0 }))
    })
    return { p, desk, monitor }
  }

  it('a monitor dropped on a desk sits on its top', () => {
    const { p, desk, monitor } = deskWithMonitor()
    expect(p.furniture[monitor]!.on).toBe(desk)
    expect(p.furniture[monitor]!.elevation).toBe(740)
  })

  it('moves and turns with the desk, and its lift follows the desk height', () => {
    const { p, desk, monitor } = deskWithMonitor()
    const moved = edit(p, (d) => moveFurniture(d, [desk], { x: 300, y: -200 }))
    expect(moved.furniture[monitor]).toMatchObject({ x: 2300, y: 1500, on: desk })
    const turned = edit(moved, (d) => turnItems(d, [desk], 90))
    expect(turned.furniture[desk]!.rotation).toBe(90)
    expect(turned.furniture[monitor]!.rotation).toBe(90)
    expect(turned.furniture[monitor]!.x).toBe(2300 - 200) // 200 mm behind the desk's centre, now turned west
    expect(turned.furniture[monitor]!.y).toBe(1300)
    const posed = edit(turned, (d) => setPose(d, desk, { x: 1000, y: 1000, rotation: 0 }))
    expect(posed.furniture[monitor]).toMatchObject({ x: 1000, y: 1200, rotation: 0 })
    const taller = edit(posed, (d) => resizeFurniture(d, desk, { height: 760 }))
    expect(taller.furniture[monitor]!.elevation).toBe(760)
  })

  it('moved off the desk, it drops to the floor; a deleted desk takes it along (D-048)', () => {
    const { p, desk, monitor } = deskWithMonitor()
    const off = edit(p, (d) => moveFurniture(d, [monitor], { x: 0, y: -1200 }))
    expect(off.furniture[monitor]!.on).toBeUndefined()
    expect(off.furniture[monitor]!.elevation).toBe(0)
    const gone = edit(p, (d) => deleteFurniture(d, [desk]))
    expect(gone.furniture).toEqual({})
    // Deleting only the monitor leaves the desk.
    expect(Object.keys(edit(p, (d) => deleteFurniture(d, [monitor])).furniture)).toEqual([desk])
  })

  it('a lift typed by hand takes it off the desk', () => {
    const { p, monitor } = deskWithMonitor()
    const lifted = edit(p, (d) => updateFurniture(d, monitor, { elevation: 900 }))
    expect(lifted.furniture[monitor]!.on).toBeUndefined()
    expect(lifted.furniture[monitor]!.elevation).toBe(900)
  })

  it('duplicating the desk copies the monitor on it, beside them', () => {
    const { p, desk, monitor } = deskWithMonitor()
    let copies: string[] = []
    const after = edit(p, (d) => {
      copies = duplicateFurniture(d, [desk])
    })
    expect(Object.keys(after.furniture)).toHaveLength(4)
    const copy = after.furniture[copies[0]!]!
    expect(copy.x).toBe(2000 + 1400 + 100)
    const copiedMonitor = Object.values(after.furniture).find((f) => f.on === copy.id)!
    expect(copiedMonitor.type).toBe('monitor')
    expect(copiedMonitor.id).not.toBe(monitor)
  })

  it('a monitor dragged off the desk on its own drops to the floor', () => {
    const { p, monitor } = deskWithMonitor()
    const off = edit(p, (d) => setPose(d, monitor, { x: 2000, y: 600, rotation: 0 }))
    expect(off.furniture[monitor]!.on).toBeUndefined()
    expect(off.furniture[monitor]!.elevation).toBe(0)
  })

  function towerUnderDesk() {
    let p = room()
    let desk = ''
    let tower = ''
    p = edit(p, (d) => {
      desk = addFurniture(d, newPiece('desk', { x: 2000, y: 1500, rotation: 0 }))
    })
    p = edit(p, (d) => {
      tower = addFurniture(d, newPiece('tower', { x: 2400, y: 1500, rotation: 0 }))
    })
    expect(p.furniture[tower]!.on).toBe(desk) // dropped over the desk, it goes on top
    p = edit(p, (d) => updateFurniture(d, tower, { elevation: 0 }))
    return { p, desk, tower }
  }
  const onFloor = (p: Project, id: string) => p.furniture[id]!.on === undefined && p.furniture[id]!.elevation === 0

  it('a tower set under a desk (Lift 0) stays under it while moved about there (D-051)', () => {
    const { p, desk, tower } = towerUnderDesk()
    expect(onFloor(p, tower)).toBe(true)
    expect(onFloor(edit(p, (d) => moveFurniture(d, [tower], { x: -300, y: 100 })), tower)).toBe(true)
    expect(onFloor(edit(p, (d) => setPose(d, tower, { x: 1800, y: 1400, rotation: 0 })), tower)).toBe(true)
    expect(onFloor(edit(p, (d) => turnItems(d, [tower], 90)), tower)).toBe(true)
    // Moved together with the desk, it stays under it.
    const both = edit(p, (d) => moveFurniture(d, [desk, tower], { x: -500, y: 0 }))
    expect(onFloor(both, tower)).toBe(true)
    expect(both.furniture[tower]!.x).toBe(1900)
    // Copied together with the desk, the copy stands under the copied desk.
    let copies: string[] = []
    const copied = edit(p, (d) => {
      copies = duplicateFurniture(d, [desk, tower])
    })
    expect(onFloor(copied, copies[1]!)).toBe(true)
  })

  it('moved out from under the desk and then onto it, a tower sits on top again (D-051)', () => {
    const { p, desk, tower } = towerUnderDesk()
    const out = edit(p, (d) => moveFurniture(d, [tower], { x: 0, y: -1000 }))
    expect(onFloor(out, tower)).toBe(true)
    const back = edit(out, (d) => setPose(d, tower, { x: 2400, y: 1500, rotation: 0 }))
    expect(back.furniture[tower]).toMatchObject({ on: desk, elevation: 740 })
  })

  it('lists every piece under a point, topmost first (D-052)', () => {
    const { p, desk, tower } = towerUnderDesk()
    expect(furnitureStackAt(p, { x: 2400, y: 1500 }, 0.1)).toEqual([desk, tower])
    expect(furnitureStackAt(p, { x: 1600, y: 1500 }, 0.1)).toEqual([desk])
  })
})

describe('resizing', () => {
  it('a side handle moves one side; the other stays put', () => {
    let p = room()
    let id = ''
    p = edit(p, (d) => {
      id = addFurniture(d, newPiece('desk', { x: 2000, y: 1500, rotation: 90 }))
    })
    const before = footprint(p.furniture[id]!)
    // Turned 90°: the desk's right side is to the north.
    const wider = edit(p, (d) => resizeSide(d, id, 'right', 1600))
    const after = footprint(wider.furniture[id]!)
    expect(after[0]!.x).toBeCloseTo(before[0]!.x)
    expect(after[0]!.y).toBeCloseTo(before[0]!.y) // front left corner unchanged
    expect(wider.furniture[id]!.width).toBe(1600)
    expect(wider.furniture[id]!.y).toBe(1600)
    // Sizes keep within the piece's limits.
    const tiny = edit(wider, (d) => resizeSide(d, id, 'back', 10))
    expect(tiny.furniture[id]!.depth).toBe(entryOf('desk').min.d)
  })
})

describe('the plan symbol (D-044)', () => {
  it('draws lower parts first, so a desk top covers a chair seat tucked under it but not its back', () => {
    let p = room()
    p = edit(p, (d) => {
      addFurniture(d, newPiece('desk', { x: 2000, y: 2550, rotation: 0 }))
      addFurniture(d, newPiece('office-chair', { x: 2000, y: 2200, rotation: 180 }))
    })
    const all = Object.values(p.furniture)
      .flatMap((f) => pieceSymbol(f).parts.map((part) => ({ type: f.type, ...part })))
      .sort((a, b) => a.top - b.top)
    const seat = all.findIndex((x) => x.type === 'office-chair' && x.role === 'seat')
    const top = all.findIndex((x) => x.type === 'desk' && x.role === 'top')
    const back = all.findIndex((x) => x.type === 'office-chair' && x.role === 'back')
    expect(seat).toBeLessThan(top)
    expect(back).toBeGreaterThan(top)
  })

  it('a wall shelf above the cut plane is dashed', () => {
    let p = room()
    p = edit(p, (d) => {
      addFurniture(d, newPiece('wall-shelf', { x: 2000, y: 2775, rotation: 0 }))
      addFurniture(d, newPiece('bookcase', { x: 1000, y: 2750, rotation: 0 }))
    })
    const [shelf, bookcase] = ['wall-shelf', 'bookcase'].map((t) => pieceSymbol(Object.values(p.furniture).find((f) => f.type === t)!))
    expect(shelf!.dashed).toBe(true)
    expect(bookcase!.dashed).toBe(false)
  })
})

describe('what a desk hides shows through (D-053)', () => {
  /** A desk against the north wall with a tower and a drawer unit under it, a chair tucked in, a monitor on it, a rug and a wall shelf. */
  function study() {
    let p = room()
    const ids: Record<string, string> = {}
    const put = (type: string, x: number, y: number, rotation = 0) => {
      p = edit(p, (d) => {
        ids[type] = addFurniture(d, newPiece(type, { x, y, rotation }))
      })
    }
    put('rug', 2000, 2000)
    put('desk', 2000, 2550)
    // Clear of the chair's arms (x 1690…1750 and 2250…2310).
    put('tower', 2450, 2550)
    p = edit(p, (d) => updateFurniture(d, ids.tower!, { elevation: 0 }))
    put('drawers', 1450, 2550)
    put('office-chair', 2000, 2200, 180)
    put('monitor', 2000, 2750)
    put('wall-shelf', 2000, 2775)
    return { p, ids }
  }

  it('a tower and a drawer unit under the desk top show through it; the chair, the rug and the desk do not', () => {
    const { p, ids } = study()
    expect(p.furniture[ids.monitor!]!.on).toBe(ids.desk)
    const d = planDrawing(p)
    expect(new Set(d.hidden.map((h) => h.id))).toEqual(new Set([ids.tower, ids.drawers]))
    // Each is drawn right after the desk top, inside its outline.
    for (const h of d.hidden) {
      const cover = d.furniture[h.after]!
      expect(cover.id).toBe(ids.desk)
      expect(cover.top).toBe(740)
      expect(h.cover).toBe(cover.outline)
    }
    // The hatch comes before what stands on the desk, so the monitor stays clean.
    const monitorFirst = d.furniture.findIndex((part) => part.id === ids.monitor)
    expect(Math.max(...d.hidden.map((h) => h.after))).toBeLessThan(monitorFirst)
  })

  it('a tower on the desk, or out from under it, shows nothing through', () => {
    const { p, ids } = study()
    const lifted = edit(p, (d) => updateFurniture(d, ids.tower!, { elevation: 740, on: ids.desk }))
    expect(planDrawing(lifted).hidden.map((h) => h.id)).not.toContain(ids.tower)
    expect(planDrawing(lifted).hidden.map((h) => h.id)).not.toContain(ids.desk)
    const out = edit(p, (d) => moveFurniture(d, [ids.tower!], { x: 0, y: -900 }))
    expect(planDrawing(out).hidden.map((h) => h.id)).not.toContain(ids.tower)
  })

  it('pieces that only touch don’t hide each other; a low cabinet pushed into a desk shows the desk where they clash', () => {
    let p = room()
    let desk = ''
    p = edit(p, (d) => {
      desk = addFurniture(d, newPiece('desk', { x: 2000, y: 1500, rotation: 0 }))
      addFurniture(d, newPiece('cabinet', { x: 2700 + 400, y: 1500, rotation: 0 })) // its left side on the desk's right end
    })
    expect(planDrawing(p).hidden).toEqual([])
    const cabinet = Object.values(p.furniture).find((f) => f.type === 'cabinet')!.id
    const clash = edit(p, (d) => moveFurniture(d, [cabinet], { x: -200, y: 0 }))
    expect(new Set(planDrawing(clash).hidden.map((h) => h.id))).toEqual(new Set([desk]))
  })
})
