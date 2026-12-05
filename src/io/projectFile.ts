import * as v from 'valibot'
import type { Project } from '../model/types'

/**
 * The project file (D-010): plain JSON, saved by the owner into their own synced folder.
 *
 *   { "format": "design-project", "schemaVersion": 1, "savedAt": "…", "app": "<build>",
 *     "projectId": "…", "name": "…", "levels": […], "nodes": {…}, "walls": {…} }
 *
 * Files carry the schema version they were written with; `parseProjectFile` migrates older ones
 * forward, so a file saved today still opens years from now (D-003).
 */
export const FILE_FORMAT = 'design-project'
export const FILE_EXTENSION = '.design.json'

const mm = v.pipe(v.number(), v.finite())
const positiveMm = v.pipe(mm, v.minValue(1))
const id = v.pipe(v.string(), v.minLength(1), v.maxLength(64))

const LevelSchema = v.object({ id, name: v.string(), elevation: mm, height: positiveMm })
const NodeSchema = v.object({ id, levelId: id, x: mm, y: mm })
const WallSchema = v.object({ id, levelId: id, a: id, b: id, thickness: positiveMm, height: positiveMm })

const FileV1Schema = v.object({
  format: v.literal(FILE_FORMAT),
  schemaVersion: v.literal(1),
  savedAt: v.optional(v.string()),
  app: v.optional(v.string()),
  projectId: id,
  name: v.string(),
  levels: v.pipe(v.array(LevelSchema), v.minLength(1)),
  nodes: v.record(v.string(), NodeSchema),
  walls: v.record(v.string(), WallSchema),
})

export interface SavedFile {
  project: Project
  /** When the file was saved (ms), if it says. */
  savedAt: number | null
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
  }
  return `${JSON.stringify(file, null, 1)}\n`
}

export class ProjectFileError extends Error {}

/** Reads a project file, checking every field. Throws ProjectFileError with a readable message. */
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
  if (typeof version === 'number' && version > 1) {
    throw new ProjectFileError(`This file was saved by a newer version of the app (format ${version}). Reload the app to update it.`)
  }
  const result = v.safeParse(FileV1Schema, raw)
  if (!result.success) {
    const issue = result.issues[0]
    const where = issue ? v.getDotPath(issue) : null
    throw new ProjectFileError(`This project file is damaged${where ? ` (at ${where})` : ''}.`)
  }
  const f = result.output
  for (const w of Object.values(f.walls)) {
    if (!f.nodes[w.a] || !f.nodes[w.b]) throw new ProjectFileError('This project file is damaged (a wall refers to a missing corner).')
  }
  const savedAt = f.savedAt ? Date.parse(f.savedAt) : NaN
  return {
    project: { schemaVersion: 1, projectId: f.projectId, name: f.name, levels: f.levels, nodes: f.nodes, walls: f.walls },
    savedAt: Number.isNaN(savedAt) ? null : savedAt,
  }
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
