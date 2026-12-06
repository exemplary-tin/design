import type { Id, LayerId, LayerState, Project } from '../model/types'

/**
 * Layers (D-032): one per kind of thing. A hidden layer isn't drawn, selected or snapped to; a locked
 * one is drawn and snapped to, but can't be selected or changed.
 */

export const isShown = (p: Project, layer: LayerId): boolean => p.view.layers[layer].visible

/** Can things on this layer be selected and changed (shown and not locked)? */
export const isEditable = (p: Project, layer: LayerId): boolean => p.view.layers[layer].visible && !p.view.layers[layer].locked

/** The layer a wall, room, column, opening, piece of furniture, dimension or note is on. */
export function layerOf(p: Project, id: Id): LayerId | null {
  if (p.walls[id] || p.rooms[id] || p.columns[id]) return 'walls'
  if (p.openings[id]) return 'openings'
  if (p.furniture[id]) return 'furniture'
  if (p.dimensions[id]) return 'dimensions'
  if (p.notes[id]) return 'notes'
  return null
}

export function setLayer(p: Project, layer: LayerId, state: Partial<LayerState>): void {
  Object.assign(p.view.layers[layer], state)
}
