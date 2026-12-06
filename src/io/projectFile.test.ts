import { describe, expect, it } from 'vitest'
import { addWallPath } from '../commands/walls'
import { normalize } from '../commands/normalize'
import { addFurniture, newPiece } from '../commands/furniture'
import { setLayer } from '../commands/layers'
import { createProject, defaultView } from '../model/project'
import { ProjectFileError, SCHEMA_VERSION, fileNameFor, nameFromFileName, parseProjectFile, serializeProject } from './projectFile'

function sample() {
  const p = createProject('Study')
  addWallPath(p, [{ x: 0, y: 0 }, { x: 4200, y: 0 }, { x: 4200, y: 3400 }], false, {
    levelId: 'L1',
    thickness: 200,
    height: 2400,
    reference: 'centre',
    side: 'right',
  })
  normalize(p)
  return p
}

describe('project file', () => {
  it('round-trips a project', () => {
    const p = sample()
    const text = serializeProject(p, new Date('2026-12-06T05:00:00Z'), 'abc1234')
    const back = parseProjectFile(text)
    expect(back.project).toEqual(p)
    expect(back.savedAt).toBe(Date.parse('2026-12-06T05:00:00Z'))
  })

  it('rejects something that is not a project file', () => {
    expect(() => parseProjectFile('not json')).toThrow(ProjectFileError)
    expect(() => parseProjectFile('{"hello": 1}')).toThrow(/not a Design project file/)
  })

  it('says where a damaged file is damaged', () => {
    const file = JSON.parse(serializeProject(sample(), new Date(), 'x'))
    const wallId = Object.keys(file.walls)[0]!
    file.walls[wallId].thickness = -5
    expect(() => parseProjectFile(JSON.stringify(file))).toThrow(/damaged \(at walls\./)
  })

  it('rejects a wall whose corner is missing', () => {
    const file = JSON.parse(serializeProject(sample(), new Date(), 'x'))
    const nodeId = Object.keys(file.nodes)[0]!
    delete file.nodes[nodeId]
    expect(() => parseProjectFile(JSON.stringify(file))).toThrow(/missing corner/)
  })

  it('asks for an update when a file comes from a newer app', () => {
    const file = JSON.parse(serializeProject(sample(), new Date(), 'x'))
    file.schemaVersion = SCHEMA_VERSION + 1
    expect(() => parseProjectFile(JSON.stringify(file))).toThrow(/newer version/)
  })

  it('upgrades a version 1 file (M1a) to the current version', () => {
    const v1 = JSON.parse(serializeProject(sample(), new Date(), 'x'))
    v1.schemaVersion = 1
    for (const k of ['openings', 'rooms', 'columns', 'dimensions', 'notes', 'furniture', 'underlay', 'view']) delete v1[k]
    const back = parseProjectFile(JSON.stringify(v1))
    expect(back.migratedFrom).toBe(1)
    expect(back.project.schemaVersion).toBe(4)
    expect(back.project.furniture).toEqual({})
    expect(back.project.openings).toEqual({})
    expect(back.project.underlay).toBeNull()
    expect(back.project.view).toEqual(defaultView())
    expect(Object.keys(back.project.walls)).toHaveLength(2)
  })

  const underlay = {
    src: 'data:image/png;base64,AAAA',
    pxWidth: 800,
    pxHeight: 600,
    x: 0,
    y: 6000,
    mmPerPx: 10,
    rotation: 0,
    opacity: 0.5,
    fileName: 'plan.png',
  }

  it('upgrades a version 2 file: the plan image show and lock move to its layer (D-032)', () => {
    const v2 = JSON.parse(serializeProject(sample(), new Date(), 'x'))
    v2.schemaVersion = 2
    delete v2.view
    delete v2.furniture
    v2.underlay = { ...underlay, visible: false, locked: true }
    const back = parseProjectFile(JSON.stringify(v2))
    expect(back.migratedFrom).toBe(2)
    expect(back.project.schemaVersion).toBe(4)
    expect(back.project.underlay).toEqual(underlay)
    expect(back.project.view.layers.image).toEqual({ visible: false, locked: true })
    expect(back.project.view.layers.walls).toEqual({ visible: true, locked: false })
    expect(back.project.view.roomSizes).toBe(true)
  })

  it('upgrades a version 3 file: no furniture yet, the furniture layer shown, the Drawing style (D-045)', () => {
    const v3 = JSON.parse(serializeProject(sample(), new Date(), 'x'))
    v3.schemaVersion = 3
    delete v3.furniture
    delete v3.view.style
    delete v3.view.layers.furniture
    const back = parseProjectFile(JSON.stringify(v3))
    expect(back.migratedFrom).toBe(3)
    expect(back.project.schemaVersion).toBe(4)
    expect(back.project.furniture).toEqual({})
    expect(back.project.view.layers.furniture).toEqual({ visible: true, locked: false })
    expect(back.project.view.style).toBe('drawing')
  })

  it('round-trips furniture: sizes, materials, options, what sits on what, and the style', () => {
    const p = sample()
    const desk = addFurniture(p, newPiece('desk', { x: 2000, y: 1500, rotation: 90 }))
    p.furniture[desk]!.materials.main = 'dark-wood'
    p.furniture[desk]!.options.base = 'panels'
    addFurniture(p, newPiece('monitor', { x: 2000, y: 1500, rotation: 90 }))
    normalize(p)
    p.view.style = 'presentation'
    const back = parseProjectFile(serializeProject(p, new Date(), 'x')).project
    expect(back).toEqual(p)
    expect(Object.values(back.furniture).find((f) => f.type === 'monitor')!.on).toBe(desk)
  })

  it('rejects a piece of furniture with an unknown material; one sitting on a missing piece stands on the floor', () => {
    const p = sample()
    const desk = addFurniture(p, newPiece('desk', { x: 2000, y: 1500, rotation: 0 }))
    const lamp = addFurniture(p, newPiece('desk-lamp', { x: 2000, y: 1500, rotation: 0 }))
    const file = JSON.parse(serializeProject(p, new Date(), 'x'))
    file.furniture[desk].materials.main = 'gold'
    expect(() => parseProjectFile(JSON.stringify(file))).toThrow(/damaged \(at furniture\./)
    file.furniture[desk].materials.main = 'white'
    delete file.furniture[desk]
    expect(parseProjectFile(JSON.stringify(file)).project.furniture[lamp]!.on).toBeUndefined()
  })

  it('saves which layers are hidden and locked', () => {
    const p = sample()
    setLayer(p, 'walls', { locked: true })
    setLayer(p, 'grid', { visible: false })
    p.view.outsideDims = true
    const back = parseProjectFile(serializeProject(p, new Date(), 'x')).project
    expect(back.view).toEqual(p.view)
  })

  it('treats a layer missing from the file as shown and unlocked', () => {
    const file = JSON.parse(serializeProject(sample(), new Date(), 'x'))
    delete file.view.layers.notes
    expect(parseProjectFile(JSON.stringify(file)).project.view.layers.notes).toEqual({ visible: true, locked: false })
  })

  it('makes safe file names and reads names back', () => {
    expect(fileNameFor('Study room')).toBe('Study room.design.json')
    expect(fileNameFor('a/b:c?')).toBe('a b c.design.json')
    expect(fileNameFor('   ')).toBe('Untitled.design.json')
    expect(nameFromFileName('Study room.design.json')).toBe('Study room')
    expect(nameFromFileName('flat.json')).toBe('flat')
  })
})
