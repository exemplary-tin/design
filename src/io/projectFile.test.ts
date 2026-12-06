import { describe, expect, it } from 'vitest'
import { addWallPath } from '../commands/walls'
import { normalize } from '../commands/normalize'
import { createProject } from '../model/project'
import { ProjectFileError, fileNameFor, nameFromFileName, parseProjectFile, serializeProject } from './projectFile'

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
    file.schemaVersion = 3
    expect(() => parseProjectFile(JSON.stringify(file))).toThrow(/newer version/)
  })

  it('upgrades a version 1 file (M1a) to version 2', () => {
    const v1 = JSON.parse(serializeProject(sample(), new Date(), 'x'))
    v1.schemaVersion = 1
    for (const k of ['openings', 'rooms', 'columns', 'dimensions', 'notes', 'underlay']) delete v1[k]
    const back = parseProjectFile(JSON.stringify(v1))
    expect(back.migratedFrom).toBe(1)
    expect(back.project.schemaVersion).toBe(2)
    expect(back.project.openings).toEqual({})
    expect(back.project.underlay).toBeNull()
    expect(Object.keys(back.project.walls)).toHaveLength(2)
  })

  it('makes safe file names and reads names back', () => {
    expect(fileNameFor('Study room')).toBe('Study room.design.json')
    expect(fileNameFor('a/b:c?')).toBe('a b c.design.json')
    expect(fileNameFor('   ')).toBe('Untitled.design.json')
    expect(nameFromFileName('Study room.design.json')).toBe('Study room')
    expect(nameFromFileName('flat.json')).toBe('flat')
  })
})
