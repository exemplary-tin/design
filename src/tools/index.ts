import type { ToolId } from '../store/editor'
import { useEditor } from '../store/editor'
import { selectTool } from './selectTool'
import type { Tool } from './types'
import { finishWalls, wallTool } from './wallTool'

export const tools: Record<ToolId, Tool> = { select: selectTool, wall: wallTool }

/** Switch tools, keeping any walls being drawn. */
export function switchTool(tool: ToolId) {
  finishWalls()
  useEditor.getState().setTool(tool)
}
