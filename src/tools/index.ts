import type { ToolId } from '../store/editor'
import { useEditor } from '../store/editor'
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
  dimension: dimensionTool,
  note: noteTool,
  calibrate: calibrateTool,
  'move-image': moveImageTool,
}

/** Switch tools, keeping any walls being drawn. */
export function switchTool(tool: ToolId) {
  finishWalls()
  useEditor.getState().setTool(tool)
}
