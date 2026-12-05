import { useEffect, useState } from 'react'
import { supported as canSaveInPlace } from 'browser-fs-access'
import { isEmpty, useEditor } from '../store/editor'
import { newProject, openChosenFile, registerOpenInput, rename, requestOpen, save } from './fileActions'

const time = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })

/** Project name, save status and New / Open / Save (D-010, D-024). */
export function FileBar() {
  const name = useEditor((s) => s.project.name)
  const empty = useEditor((s) => isEmpty(s.project))
  const file = useEditor((s) => s.file)
  const unsavedSince = useEditor((s) => s.unsavedSince)
  const [text, setText] = useState(name)
  useEffect(() => setText(name), [name])

  const status =
    unsavedSince !== null
      ? file.name
        ? `Unsaved changes since ${time(unsavedSince)}`
        : 'Not saved to a file yet'
      : file.savedAt
        ? `Saved ${time(file.savedAt)}`
        : empty
          ? ''
          : 'Not saved to a file yet'

  return (
    <div className="file-bar">
      <input
        className="project-name"
        aria-label="Project name"
        data-testid="project-name"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => rename(text)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          if (e.key === 'Escape') {
            setText(name)
            ;(e.target as HTMLInputElement).blur()
          }
        }}
      />
      <span className={unsavedSince !== null && !empty ? 'save-status is-unsaved' : 'save-status'} data-testid="save-status" role="status">
        {status}
      </span>
      <button type="button" className="bar-btn" onClick={newProject} title="New project">
        New
      </button>
      <button type="button" className="bar-btn" onClick={requestOpen} title="Open a project file (Ctrl+O)">
        Open
      </button>
      <input
        ref={registerOpenInput}
        type="file"
        accept=".json,application/json"
        hidden
        data-testid="open-input"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void openChosenFile(file, null)
        }}
      />
      <button type="button" className="bar-btn" onClick={() => void save(false)} title="Save to a file (Ctrl+S)">
        Save
      </button>
      {canSaveInPlace && (
        <button type="button" className="bar-btn" onClick={() => void save(true)} title="Save as a new file (Ctrl+Shift+S)">
          Save as…
        </button>
      )}
    </div>
  )
}
