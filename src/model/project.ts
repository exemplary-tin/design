import { newId } from './ids'
import type { Project } from './types'

/** Wall thickness presets, mm: partition, light wall, concrete wall, exterior wall. */
export const WALL_THICKNESS_PRESETS = [100, 150, 200, 250] as const
export const DEFAULT_WALL_THICKNESS = 200
/** A common ceiling height in Korean apartments is 2.3–2.4 m. */
export const DEFAULT_WALL_HEIGHT = 2400

export function createProject(name = 'Untitled'): Project {
  return {
    schemaVersion: 1,
    projectId: newId(),
    name,
    levels: [{ id: 'L1', name: 'Level 1', elevation: 0, height: 2700 }],
    nodes: {},
    walls: {},
  }
}
