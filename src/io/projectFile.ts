import * as v from 'valibot'
import { LAYER_IDS, MATERIAL_IDS, defaultView } from '../model/project'
import type { Project, ProjectView, Underlay } from '../model/types'

/**
 * The project file (D-010): plain JSON, saved by the owner into their own synced folder.
 *
 *   { "format": "design-project", "schemaVersion": 3, "savedAt": "…", "app": "<build>",
 *     "projectId": "…", "name": "…", "levels": […], "nodes": {…}, "walls": {…}, "openings": {…}, … }
 *
 * Files carry the schema version they were written with; `parseProjectFile` migrates older ones
 * forward, so a file saved today still opens years from now (D-003).
 *
 * Versions: 1 (M1a) — levels, nodes, walls. 2 (M1b) — adds openings, rooms, columns, dimensions,
 * notes, the plan image (underlay) and room dividers (walls with kind "separator"). 3 (M1b) — adds `view`:
 * the layers' show and lock state and the dimension options (D-032); the plan image's own show and
 * lock move there. 4 (M2) — adds `furniture`, the Furniture layer and the drawing style (D-045). 5 (M2 round 2)
 * — a custom piece (type "custom") carries its outline, `shape` (D-039).
 */
export const FILE_FORMAT = 'design-project'
export const FILE_EXTENSION = '.design.json'
export const SCHEMA_VERSION = 5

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
const RoomSchema = v.object({ id, levelId: id, name: v.string(), anchor: point, area: v.pipe(mm, v.minValue(0)), labelOffset: v.optional(point) })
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
const FurnitureSchema = v.object({
  id,
  levelId: id,
  type: v.pipe(v.string(), v.minLength(1), v.maxLength(64)),
  name: v.string(),
  x: mm,
  y: mm,
  rotation: mm,
  elevation: mm,
  width: positiveMm,
  depth: positiveMm,
  height: positiveMm,
  materials: v.record(v.picklist(['main', 'frame', 'fabric']), v.picklist(MATERIAL_IDS)),
  options: v.record(v.string(), v.string()),
  on: v.optional(id),
})
const OutlineSchema = v.pipe(
  v.object({ points: v.pipe(v.array(point), v.minLength(2), v.maxLength(2000)), bulge: v.array(mm) }),
  v.check((o) => o.bulge.length === o.points.length, 'one bulge per side'),
)
// Version 5: a custom piece's outline.
const FurnitureV5Schema = v.object({ ...FurnitureSchema.entries, shape: v.optional(OutlineSchema) })
const underlayFields = {
  src: v.pipe(v.string(), v.regex(/^data:image\/(png|jpeg);base64,/)),
  pxWidth: positiveMm,
  pxHeight: positiveMm,
  x: mm,
  y: mm,
  mmPerPx: v.pipe(mm, v.minValue(1e-6)),
  rotation: mm,
  opacity: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
  fileName: v.string(),
}
const UnderlayV2Schema = v.object({ ...underlayFields, locked: v.boolean(), visible: v.boolean() })
const UnderlaySchema = v.object(underlayFields)
// A layer missing from a file (one added in a later milestone, such as furniture) is shown and unlocked.
const LayerSchema = v.optional(v.object({ visible: v.boolean(), locked: v.boolean() }), { visible: true, locked: false })
const ViewSchema = v.object({
  layers: v.object(Object.fromEntries(LAYER_IDS.map((id) => [id, LayerSchema])) as Record<(typeof LAYER_IDS)[number], typeof LayerSchema>),
  roomSizes: v.boolean(),
  outsideDims: v.boolean(),
  // Added in M3 round 2a with no change of version: a file without it opens with it off (D-103).
  furnitureHeights: v.optional(v.boolean(), false),
  centreArea: v.boolean(),
  // Added in version 4; a version 3 file is drawn in the Drawing style.
  style: v.optional(v.picklist(['drawing', 'presentation']), 'drawing'),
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
const m1bFields = {
  walls: v.record(v.string(), WallSchema),
  openings: v.record(v.string(), OpeningSchema),
  rooms: v.record(v.string(), RoomSchema),
  columns: v.record(v.string(), ColumnSchema),
  dimensions: v.record(v.string(), DimensionSchema),
  notes: v.record(v.string(), NoteSchema),
}
const FileV2Schema = v.object({ ...header, ...m1bFields, schemaVersion: v.literal(2), underlay: v.nullable(UnderlayV2Schema) })
const FileV3Schema = v.object({ ...header, ...m1bFields, schemaVersion: v.literal(3), underlay: v.nullable(UnderlaySchema), view: ViewSchema })
const FileV4Schema = v.object({
  ...header,
  ...m1bFields,
  schemaVersion: v.literal(4),
  furniture: v.record(v.string(), FurnitureSchema),
  underlay: v.nullable(UnderlaySchema),
  view: ViewSchema,
})
const FileV5Schema = v.object({
  ...header,
  ...m1bFields,
  schemaVersion: v.literal(5),
  furniture: v.record(v.string(), FurnitureV5Schema),
  underlay: v.nullable(UnderlaySchema),
  view: ViewSchema,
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
    furniture: p.furniture,
    underlay: p.underlay,
    view: p.view,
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
      schemaVersion: 5,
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
      furniture: {},
      underlay: null,
      view: defaultView(),
    }
  } else if (version === 2) {
    const f = check(FileV2Schema, raw)
    savedAtText = f.savedAt
    migratedFrom = 2
    // The plan image's own show and lock become the Plan image layer's (D-032).
    let underlay: Underlay | null = null
    const view: ProjectView = defaultView()
    if (f.underlay) {
      const { visible, locked, ...rest } = f.underlay
      underlay = rest
      view.layers.image = { visible, locked }
    }
    project = {
      schemaVersion: 5,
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
      furniture: {},
      underlay,
      view,
    }
  } else if (version === 3) {
    const f = check(FileV3Schema, raw)
    savedAtText = f.savedAt
    migratedFrom = 3
    project = {
      schemaVersion: 5,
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
      furniture: {},
      underlay: f.underlay,
      view: f.view,
    }
  } else if (version === 4) {
    const f = check(FileV4Schema, raw)
    savedAtText = f.savedAt
    migratedFrom = 4
    project = {
      schemaVersion: 5,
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
      furniture: f.furniture,
      underlay: f.underlay,
      view: f.view,
    }
  } else {
    const f = check(FileV5Schema, raw)
    savedAtText = f.savedAt
    project = {
      schemaVersion: 5,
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
      furniture: f.furniture,
      underlay: f.underlay,
      view: f.view,
    }
  }

  for (const w of Object.values(project.walls)) {
    if (!project.nodes[w.a] || !project.nodes[w.b]) throw new ProjectFileError('This project file is damaged (a wall refers to a missing corner).')
  }
  for (const o of Object.values(project.openings)) {
    if (!project.walls[o.wallId]) throw new ProjectFileError('This project file is damaged (a door or window refers to a missing wall).')
  }
  // A piece that sat on one that is gone stands on the floor.
  for (const f of Object.values(project.furniture)) if (f.on && !project.furniture[f.on]) delete f.on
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
