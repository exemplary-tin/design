import * as v from 'valibot'
import type { Project } from '../model/types'

/**
 * The project file (D-010): plain JSON, saved by the owner into their own synced folder.
 *
 *   { "format": "design-project", "schemaVersion": 2, "savedAt": "…", "app": "<build>",
 *     "projectId": "…", "name": "…", "levels": […], "nodes": {…}, "walls": {…}, "openings": {…}, … }
 *
 * Files carry the schema version they were written with; `parseProjectFile` migrates older ones
 * forward, so a file saved today still opens years from now (D-003).
 *
 * Versions: 1 (M1a) — levels, nodes, walls. 2 (M1b) — adds openings, rooms, columns, dimensions,
 * notes, the plan image (underlay) and room dividers (walls with kind "separator").
 */
export const FILE_FORMAT = 'design-project'
export const FILE_EXTENSION = '.design.json'
export const SCHEMA_VERSION = 2

const mm = v.pipe(v.number(), v.finite())
const positiveMm = v.pipe(mm, v.minValue(1))
const id = v.pipe(v.string(), v.minLength(1), v.maxLength(64))
const point = v.object({ x: mm, y: mm })

const LevelSchema = v.object({ id, name: v.string(), elevation: mm, height: positiveMm })
const NodeSchema = v.object({ id, levelId: id, x: mm, y: mm })
const WallV1Schema = v.object({ id, levelId: id, a: id, b: id, thickness: positiveMm, height: positiveMm })
const WallSchema = v.object({
  id,
  levelId: id,
  a: id,
  b: id,
  thickness: v.pipe(mm, v.minValue(0)),
  height: positiveMm,
  kind: v.optional(v.literal('separator')),
})
const OpeningSchema = v.object({
  id,
  levelId: id,
  wallId: id,
  kind: v.picklist(['door', 'double-door', 'sliding-door', 'pocket-door', 'folding-door', 'window', 'opening']),
  offset: mm,
  width: positiveMm,
  height: positiveMm,
  sill: v.pipe(mm, v.minValue(0)),
  side: v.picklist([1, -1]),
  hinge: v.picklist(['a', 'b']),
})
const RoomSchema = v.object({ id, levelId: id, name: v.string(), anchor: point, area: v.pipe(mm, v.minValue(0)) })
const ColumnSchema = v.object({
  id,
  levelId: id,
  x: mm,
  y: mm,
  width: positiveMm,
  depth: positiveMm,
  round: v.boolean(),
  rotation: mm,
})
const DimensionSchema = v.object({ id, levelId: id, a: point, b: point, offset: mm })
const NoteSchema = v.object({
  id,
  levelId: id,
  kind: v.picklist(['stroke', 'arrow', 'text']),
  points: v.array(point),
  closed: v.optional(v.boolean()),
  text: v.optional(v.string()),
  color: v.picklist(['red', 'blue', 'ink']),
})
const UnderlaySchema = v.object({
  src: v.pipe(v.string(), v.regex(/^data:image\/(png|jpeg);base64,/)),
  pxWidth: positiveMm,
  pxHeight: positiveMm,
  x: mm,
  y: mm,
  mmPerPx: v.pipe(mm, v.minValue(1e-6)),
  rotation: mm,
  opacity: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
  locked: v.boolean(),
  visible: v.boolean(),
  fileName: v.string(),
})

const header = {
  format: v.literal(FILE_FORMAT),
  savedAt: v.optional(v.string()),
  app: v.optional(v.string()),
  projectId: id,
  name: v.string(),
  levels: v.pipe(v.array(LevelSchema), v.minLength(1)),
  nodes: v.record(v.string(), NodeSchema),
}

const FileV1Schema = v.object({ ...header, schemaVersion: v.literal(1), walls: v.record(v.string(), WallV1Schema) })
const FileV2Schema = v.object({
  ...header,
  schemaVersion: v.literal(2),
  walls: v.record(v.string(), WallSchema),
  openings: v.record(v.string(), OpeningSchema),
  rooms: v.record(v.string(), RoomSchema),
  columns: v.record(v.string(), ColumnSchema),
  dimensions: v.record(v.string(), DimensionSchema),
  notes: v.record(v.string(), NoteSchema),
  underlay: v.nullable(UnderlaySchema),
})

export interface SavedFile {
  project: Project
  /** When the file was saved (ms), if it says. */
  savedAt: number | null
  /** The file was written by an older version and has been upgraded. */
  migratedFrom: number | null
}

export function serializeProject(p: Project, savedAt: Date, app: string): string {
  const file = {
    format: FILE_FORMAT,
    schemaVersion: p.schemaVersion,
    savedAt: savedAt.toISOString(),
    app,
    projectId: p.projectId,
    name: p.name,
    levels: p.levels,
    nodes: p.nodes,
    walls: p.walls,
    openings: p.openings,
    rooms: p.rooms,
    columns: p.columns,
    dimensions: p.dimensions,
    notes: p.notes,
    underlay: p.underlay,
  }
  return `${JSON.stringify(file, null, 1)}\n`
}

export class ProjectFileError extends Error {}

function check<T extends v.GenericSchema>(schema: T, raw: unknown): v.InferOutput<T> {
  const result = v.safeParse(schema, raw)
  if (!result.success) {
    const issue = result.issues[0]
    const where = issue ? v.getDotPath(issue) : null
    throw new ProjectFileError(`This project file is damaged${where ? ` (at ${where})` : ''}.`)
  }
  return result.output
}

/** Reads a project file, checking every field and upgrading older versions. Throws ProjectFileError. */
export function parseProjectFile(text: string): SavedFile {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new ProjectFileError('This file is not a project file (it is not valid JSON).')
  }
  if (!raw || typeof raw !== 'object' || (raw as { format?: unknown }).format !== FILE_FORMAT) {
    throw new ProjectFileError('This file is not a Design project file.')
  }
  const version = (raw as { schemaVersion?: unknown }).schemaVersion
  if (typeof version === 'number' && version > SCHEMA_VERSION) {
    throw new ProjectFileError(`This file was saved by a newer version of the app (format ${version}). Reload the app to update it.`)
  }

  let project: Project
  let migratedFrom: number | null = null
  let savedAtText: string | undefined
  if (version === 1) {
    const f = check(FileV1Schema, raw)
    savedAtText = f.savedAt
    migratedFrom = 1
    project = {
      schemaVersion: 2,
      projectId: f.projectId,
      name: f.name,
      levels: f.levels,
      nodes: f.nodes,
      walls: f.walls,
      openings: {},
      rooms: {},
      columns: {},
      dimensions: {},
      notes: {},
      underlay: null,
    }
  } else {
    const f = check(FileV2Schema, raw)
    savedAtText = f.savedAt
    project = {
      schemaVersion: 2,
      projectId: f.projectId,
      name: f.name,
      levels: f.levels,
      nodes: f.nodes,
      walls: f.walls,
      openings: f.openings,
      rooms: f.rooms,
      columns: f.columns,
      dimensions: f.dimensions,
      notes: f.notes,
      underlay: f.underlay,
    }
  }

  for (const w of Object.values(project.walls)) {
    if (!project.nodes[w.a] || !project.nodes[w.b]) throw new ProjectFileError('This project file is damaged (a wall refers to a missing corner).')
  }
  for (const o of Object.values(project.openings)) {
    if (!project.walls[o.wallId]) throw new ProjectFileError('This project file is damaged (a door or window refers to a missing wall).')
  }
  const savedAt = savedAtText ? Date.parse(savedAtText) : NaN
  return { project, savedAt: Number.isNaN(savedAt) ? null : savedAt, migratedFrom }
}

/** A file name for the project: "Study room" → "Study room.design.json". */
export function fileNameFor(name: string): string {
  const safe = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 80) || 'Untitled'
  return `${safe}${FILE_EXTENSION}`
}

/** The project name from a file name: "Study room.design.json" → "Study room". */
export function nameFromFileName(fileName: string): string {
  return fileName.replace(/\.design\.json$/i, '').replace(/\.json$/i, '') || 'Untitled'
}
