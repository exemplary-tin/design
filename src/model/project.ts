import { newId } from './ids'
import type { LayerId, MaterialId, OpeningKind, Project, ProjectView } from './types'

/** Wall thickness presets, mm: partition, light wall, concrete wall, exterior wall. */
export const WALL_THICKNESS_PRESETS = [100, 150, 200, 250] as const
export const DEFAULT_WALL_THICKNESS = 200
/** A common ceiling height in Korean apartments is 2.3–2.4 m. */
export const DEFAULT_WALL_HEIGHT = 2400

/** Room names offered in the list (D-029); any name can be typed. */
export const ROOM_NAMES = [
  'Living room',
  'Bedroom',
  'Study',
  'Kitchen',
  'Dining room',
  'Bathroom',
  'Entrance',
  'Balcony',
  'Dressing room',
  'Utility room',
] as const

/** Defaults and width presets for each kind of opening, mm (typical Korean apartment sizes). */
export const OPENING_TYPES: Record<OpeningKind, { label: string; width: number; height: number; sill: number; widths: number[] }> = {
  door: { label: 'Door', width: 900, height: 2100, sill: 0, widths: [700, 800, 900, 1000] },
  'double-door': { label: 'Double door', width: 1600, height: 2100, sill: 0, widths: [1200, 1400, 1600, 1800] },
  'sliding-door': { label: 'Sliding door', width: 1800, height: 2100, sill: 0, widths: [1200, 1500, 1800, 2400] },
  'pocket-door': { label: 'Pocket door', width: 900, height: 2100, sill: 0, widths: [700, 800, 900, 1000] },
  'folding-door': { label: 'Folding door', width: 1200, height: 2100, sill: 0, widths: [900, 1200, 1500, 1800] },
  window: { label: 'Window', width: 1500, height: 1200, sill: 900, widths: [600, 900, 1200, 1500, 1800, 2400] },
  opening: { label: 'Opening', width: 900, height: 2100, sill: 0, widths: [800, 900, 1200, 1500] },
}

/** The layers (D-032), in the order the Layers panel lists them. */
export const LAYER_IDS: readonly LayerId[] = ['image', 'walls', 'openings', 'furniture', 'dimensions', 'notes', 'grid']

export const LAYER_NAMES: Record<LayerId, string> = {
  image: 'Plan image',
  walls: 'Walls, rooms and columns',
  openings: 'Doors and windows',
  furniture: 'Furniture',
  dimensions: 'Dimensions',
  notes: 'Notes',
  grid: 'Grid',
}

/** A new drawing shows everything, with nothing locked. */
export function defaultView(): ProjectView {
  const layers = {} as ProjectView['layers']
  for (const id of LAYER_IDS) layers[id] = { visible: true, locked: false }
  return { layers, roomSizes: true, outsideDims: false, furnitureHeights: false, centreArea: false, style: 'drawing' }
}

export function createProject(name = 'Untitled'): Project {
  return {
    schemaVersion: 5,
    projectId: newId(),
    name,
    levels: [{ id: 'L1', name: 'Level 1', elevation: 0, height: 2700 }],
    nodes: {},
    walls: {},
    openings: {},
    rooms: {},
    columns: {},
    dimensions: {},
    notes: {},
    furniture: {},
    underlay: null,
    view: defaultView(),
  }
}

/** The materials (D-041): their names and the colour they tint the presentation view with. */
export const MATERIALS: { id: MaterialId; label: string; colour: string }[] = [
  { id: 'light-wood', label: 'Light wood', colour: '#d9bf94' },
  { id: 'dark-wood', label: 'Dark wood', colour: '#7a5638' },
  { id: 'white', label: 'White', colour: '#f6f5f1' },
  { id: 'black', label: 'Black', colour: '#2e2e2e' },
  { id: 'metal', label: 'Metal', colour: '#aeb3b9' },
  { id: 'grey', label: 'Grey fabric', colour: '#9b9c9e' },
  { id: 'beige', label: 'Beige fabric', colour: '#dccfb6' },
  { id: 'blue', label: 'Blue fabric', colour: '#6283a8' },
  { id: 'green', label: 'Green fabric', colour: '#748f6c' },
]

export const MATERIAL_IDS = MATERIALS.map((m) => m.id)
export const materialColour = (id: MaterialId): string => MATERIALS.find((m) => m.id === id)?.colour ?? '#cccccc'
