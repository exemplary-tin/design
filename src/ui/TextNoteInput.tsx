import { useEffect, useRef } from 'react'
import { useEditor } from '../store/editor'
import { placeTextNote } from '../tools/placeTools'

/** The box for typing a text note, placed where the owner tapped. */
export function TextNoteInput({ x, y }: { x: number; y: number }) {
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => field.current?.focus(), [])
  return (
    <input
      ref={field}
      className="note-input"
      data-testid="note-input"
      style={{ left: x, top: y - 18 }}
      type="text"
      enterKeyHint="done"
      placeholder="Note…"
      onKeyDown={(e) => {
        if (e.key === 'Enter') placeTextNote(e.currentTarget.value)
        if (e.key === 'Escape') useEditor.getState().setGhost(null)
        e.stopPropagation()
      }}
      onBlur={(e) => placeTextNote(e.currentTarget.value)}
    />
  )
}
