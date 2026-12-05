import { useEffect } from 'react'
import { isTypingTarget } from '../input/navigation'
import { useEditor } from '../store/editor'
import { switchTool } from '../tools'
import { selectAll } from '../tools/selectTool'
import { requestOpen, save } from './fileActions'

/**
 * App-wide keys (physical keys, any layout): Ctrl+S save (Shift: save as), Ctrl+O open,
 * Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y undo and redo, Ctrl+A select all, V select, L wall, G snap.
 */
export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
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
        switchTool('select')
        selectAll()
      } else if (!mod && !e.altKey && !e.shiftKey) {
        if (e.code === 'KeyV') switchTool('select')
        else if (e.code === 'KeyL') switchTool('wall')
        else if (e.code === 'KeyG') s.setSnap(!s.snap)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
