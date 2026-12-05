import { useEffect } from 'react'
import { isTypingTarget } from '../input/navigation'
import { useEditor } from '../store/editor'
import { switchTool } from '../tools'

/** App-wide keys: undo/redo, tools (V select, L wall), G toggles Snap. Physical keys, any layout. */
export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return
      const s = useEditor.getState()
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.code === 'KeyZ') {
        e.preventDefault()
        if (e.shiftKey) s.redo()
        else s.undo()
      } else if (mod && e.code === 'KeyY') {
        e.preventDefault()
        s.redo()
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
