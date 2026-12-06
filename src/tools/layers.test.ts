import { beforeEach, describe, expect, it } from 'vitest'
import { addFurniture, newPiece } from '../commands/furniture'
import { addColumn } from '../commands/items'
import { setLayer } from '../commands/layers'
import { normalize } from '../commands/normalize'
import { addWallPath } from '../commands/walls'
import { createProject } from '../model/project'
import type { Project } from '../model/types'
import { useEditor } from '../store/editor'
import { drawSnapTargets, gridStepFor, itemAt, wallNear } from './common'
import { toolBlocked } from './index'

/** Layers (D-032): hidden layers aren't selected or snapped to; locked ones are snapped to but not selected. */

function room(): Project {
  const p = createProject('Study')
  addWallPath(p, [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }], true, {
    levelId: 'L1',
    thickness: 200,
    height: 2400,
    reference: 'centre',
    side: 'right',
  })
  addColumn(p, { x: 1000, y: 1000, width: 400, depth: 400, round: false, rotation: 0 })
  normalize(p)
  return p
}

const onWall = { x: 2000, y: 0 }
const zoom = 0.1

describe('layers', () => {
  it('a locked layer is passed over when picking, but still snapped to', () => {
    const p = room()
    expect(itemAt(p, onWall, zoom, { rooms: false })?.kind).toBe('wall')
    setLayer(p, 'walls', { locked: true })
    expect(itemAt(p, onWall, zoom, { rooms: false })).toBeNull()
    expect(itemAt(p, { x: 1000, y: 1000 }, zoom, { rooms: true })).toBeNull() // the column, then the room
    expect(drawSnapTargets(p, 'centre').nodes.length).toBeGreaterThan(0)
    expect(wallNear(p, onWall, 50)).not.toBeNull()
  })

  it('a hidden layer is neither picked nor snapped to', () => {
    const p = room()
    setLayer(p, 'walls', { visible: false })
    expect(itemAt(p, onWall, zoom, { rooms: true })).toBeNull()
    expect(drawSnapTargets(p, 'centre')).toEqual({ nodes: [], walls: [] })
    expect(drawSnapTargets(p, 'inside')).toEqual({ nodes: [], walls: [] })
    expect(wallNear(p, onWall, 50)).toBeNull()
  })

  it('furniture on a hidden or locked layer is not picked; the Furniture tool picks only furniture', () => {
    const p = room()
    const table = addFurniture(p, newPiece('side-table', { x: 3000, y: 2200, rotation: 0 }))
    normalize(p)
    expect(itemAt(p, { x: 3000, y: 2200 }, zoom, { rooms: true })).toEqual({ kind: 'furniture', id: table })
    expect(itemAt(p, onWall, zoom, { rooms: false, only: 'furniture' })).toBeNull()
    setLayer(p, 'furniture', { locked: true })
    expect(itemAt(p, { x: 3000, y: 2200 }, zoom, { rooms: false })).toBeNull()
    expect(toolBlocked(p, 'furniture')).toEqual({ layer: 'furniture', reason: 'locked' })
    setLayer(p, 'furniture', { locked: false, visible: false })
    expect(itemAt(p, { x: 3000, y: 2200 }, zoom, { rooms: false })).toBeNull()
    expect(toolBlocked(p, 'furniture')).toEqual({ layer: 'furniture', reason: 'hidden' })
  })

  it('a hidden grid is not snapped to', () => {
    const p = room()
    expect(gridStepFor(p, zoom)).toBeGreaterThan(0)
    setLayer(p, 'grid', { visible: false })
    expect(gridStepFor(p, zoom)).toBe(0)
  })

  it('a tool is blocked while the layer it changes is hidden or locked', () => {
    const p = room()
    expect(toolBlocked(p, 'wall')).toBeNull()
    setLayer(p, 'walls', { locked: true })
    expect(toolBlocked(p, 'wall')).toEqual({ layer: 'walls', reason: 'locked' })
    expect(toolBlocked(p, 'column')).toEqual({ layer: 'walls', reason: 'locked' })
    // Doors go in walls: locked walls are fine, hidden ones are not.
    expect(toolBlocked(p, 'opening')).toBeNull()
    setLayer(p, 'walls', { visible: false })
    expect(toolBlocked(p, 'opening')).toEqual({ layer: 'walls', reason: 'hidden' })
    setLayer(p, 'notes', { visible: false })
    expect(toolBlocked(p, 'note')).toEqual({ layer: 'notes', reason: 'hidden' })
    expect(toolBlocked(p, 'select')).toBeNull()
  })
})

describe('changing layers in the editor', () => {
  beforeEach(() => {
    useEditor.getState().loadProject(room(), { file: { name: null, handle: null, savedAt: null }, unsavedSince: null })
  })

  it('is saved with the drawing but is not an undo step', () => {
    const s = useEditor.getState()
    s.commit('Add column', (p) => void addColumn(p, { x: 2000, y: 2000, width: 300, depth: 300, round: true, rotation: 0 }))
    s.setDisplay((p) => setLayer(p, 'image', { visible: false }))
    expect(useEditor.getState().unsavedSince).not.toBeNull()
    expect(useEditor.getState().past).toHaveLength(1)
    useEditor.getState().undo()
    const after = useEditor.getState().project
    expect(Object.keys(after.columns)).toHaveLength(1) // the column is undone…
    expect(after.view.layers.image.visible).toBe(false) // …the hidden picture stays hidden
  })

  it('drops what was selected on a layer that is locked', () => {
    const s = useEditor.getState()
    const wall = Object.keys(s.project.walls)[0]!
    s.select([wall])
    s.setDisplay((p) => setLayer(p, 'walls', { locked: true }))
    expect(useEditor.getState().selection).toEqual([])
  })
})
