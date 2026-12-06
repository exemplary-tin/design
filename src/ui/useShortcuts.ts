import { useEffect } from 'react'
import { isTypingTarget } from '../input/navigation'
import { useEditor } from '../store/editor'
import { switchTool } from '../tools'
import { duplicateSelection } from '../tools/furnitureTool'
import { selectAll } from '../tools/selectTool'
import { requestOpen, save } from './fileActions'

/**
 * App-wide keys (physical keys, any layout): Ctrl+S save (Shift: save as), Ctrl+O open,
 * Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y undo and redo, Ctrl+A select all, Ctrl+D duplicate furniture, G snap,
 * and tools: V select, L wall, R room, O door/window, C column, P furniture, M measure, N note.
 */
export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return // the active tool used the key (e.g. "m" for metres while typing a length)
      const s = useEditor.getState()
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.code === 'KeyS') {
        e.preventDefault() // never the browser's "save page"
        void save(e.shiftKey)
        return
      }
      if (mod && e.code === 'KeyO') {
        e.preventDefault()
        requestOpen()
        return
      }
      if (isTypingTarget(e.target)) return
      if (mod && e.code === 'KeyZ') {
        e.preventDefault()
        if (e.shiftKey) s.redo()
        else s.undo()
      } else if (mod && e.code === 'KeyY') {
        e.preventDefault()
        s.redo()
      } else if (mod && e.code === 'KeyA') {
        e.preventDefault()
        if (s.tool !== 'furniture') switchTool('select')
        selectAll()
      } else if (mod && e.code === 'KeyD') {
        e.preventDefault() // never the browser's bookmark
        duplicateSelection()
      } else if (!mod && !e.altKey && !e.shiftKey) {
        const tools: Record<string, Parameters<typeof switchTool>[0]> = {
          KeyV: 'select',
          KeyL: 'wall',
          KeyR: 'room',
          KeyO: 'opening',
          KeyC: 'column',
          KeyP: 'furniture',
          KeyM: 'dimension',
          KeyN: 'note',
        }
        if (tools[e.code]) switchTool(tools[e.code]!)
        else if (e.code === 'KeyG') s.setSnap(!s.snap)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
