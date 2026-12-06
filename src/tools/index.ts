import { isShown, setLayer } from '../commands/layers'
import { LAYER_NAMES } from '../model/project'
import type { LayerId, Project } from '../model/types'
import type { ToolId } from '../store/editor'
import { useEditor } from '../store/editor'
import { furnitureTool } from './furnitureTool'
import { calibrateTool, columnTool, dimensionTool, moveImageTool, noteTool, openingTool } from './placeTools'
import { roomTool } from './roomTool'
import { selectTool } from './selectTool'
import type { Tool } from './types'
import { finishWalls, wallTool } from './wallTool'

export const tools: Record<ToolId, Tool> = {
  select: selectTool,
  wall: wallTool,
  room: roomTool,
  opening: openingTool,
  column: columnTool,
  furniture: furnitureTool,
  dimension: dimensionTool,
  note: noteTool,
  calibrate: calibrateTool,
  'move-image': moveImageTool,
}

/** The layer each tool changes, and another it needs to see (doors and windows go in walls). */
const TOOL_LAYERS: Partial<Record<ToolId, { edits: LayerId; needs?: LayerId }>> = {
  wall: { edits: 'walls' },
  room: { edits: 'walls' },
  column: { edits: 'walls' },
  opening: { edits: 'openings', needs: 'walls' },
  furniture: { edits: 'furniture' },
  dimension: { edits: 'dimensions' },
  note: { edits: 'notes' },
  calibrate: { edits: 'image' },
  'move-image': { edits: 'image' },
}

/** Why a tool can't be used right now: a layer it changes is hidden or locked, or one it needs is hidden (D-032). */
export function toolBlocked(p: Project, tool: ToolId): { layer: LayerId; reason: 'hidden' | 'locked' } | null {
  const t = TOOL_LAYERS[tool]
  if (!t) return null
  if (!isShown(p, t.edits)) return { layer: t.edits, reason: 'hidden' }
  if (p.view.layers[t.edits].locked) return { layer: t.edits, reason: 'locked' }
  if (t.needs && !isShown(p, t.needs)) return { layer: t.needs, reason: 'hidden' }
  return null
}

/** Switch tools, keeping any walls being drawn. A tool whose layer is hidden or locked offers to show or unlock it instead. */
export function switchTool(tool: ToolId) {
  const s = useEditor.getState()
  const blocked = toolBlocked(s.project, tool)
  if (blocked) {
    const { layer, reason } = blocked
    s.notify({
      text: `The ${LAYER_NAMES[layer]} layer is ${reason}.`,
      kind: 'info',
      action: {
        label: reason === 'hidden' ? 'Show it' : 'Unlock it',
        run: () => {
          useEditor.getState().setDisplay((p) => setLayer(p, layer, reason === 'hidden' ? { visible: true } : { locked: false }))
          useEditor.getState().notify(null)
          switchTool(tool)
        },
      },
    })
    return
  }
  finishWalls()
  s.setTool(tool)
}

/** After a layer is hidden or locked: leave a tool that can no longer be used. */
export function leaveBlockedTool() {
  const s = useEditor.getState()
  if (!toolBlocked(s.project, s.tool)) return
  finishWalls()
  s.setTool('select')
}
