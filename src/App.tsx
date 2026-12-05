import { useState } from 'react'
import type { Vec2 } from './geometry/vec'
import { snapActive, useEditor } from './store/editor'
import { ControlsHelp, helpWasClosed, rememberHelpClosed } from './ui/ControlsHelp'
import { PlanCanvas } from './ui/PlanCanvas'
import { PropertiesPanel } from './ui/PropertiesPanel'
import { ToolStrip } from './ui/ToolStrip'
import { useShortcuts } from './ui/useShortcuts'
import { WallOptions } from './ui/WallOptions'

const coord = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

/** App shell: top bar, tools on the left, the plan, status bar. */
export function App() {
  const [cursor, setCursor] = useState<Vec2 | null>(null)
  const [help, setHelp] = useState(() => !helpWasClosed())
  const tool = useEditor((s) => s.tool)
  const canUndo = useEditor((s) => s.past.length > 0)
  const canRedo = useEditor((s) => s.future.length > 0)
  const snap = useEditor((s) => s.snap)
  const snapping = useEditor(snapActive)
  const drawing = useEditor((s) => s.draft !== null)
  const { undo, redo, setSnap } = useEditor.getState()
  useShortcuts()

  return (
    <div className="app">
      <header className="bar">
        <span className="brand">Design</span>
        <span className="bar-view">Plan</span>
        <div className="bar-group">
          <button type="button" className="bar-btn" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)">
            ↶ Undo
          </button>
          <button type="button" className="bar-btn" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)">
            ↷ Redo
          </button>
          <button
            type="button"
            className="bar-btn snap-btn"
            aria-pressed={snap}
            onClick={() => setSnap(!snap)}
            title="Snap to grid, angles and walls (G). Hold Alt to draw freely for a moment."
          >
            Snap {snap ? 'on' : 'off'}
          </button>
        </div>
        <span className="bar-spacer" />
        <button
          type="button"
          className="bar-btn"
          aria-expanded={help}
          onClick={() => {
            if (help) rememberHelpClosed()
            setHelp(!help)
          }}
        >
          Controls
        </button>
      </header>

      <div className="workspace">
        <ToolStrip />
        <main className="stage">
          {tool === 'wall' && <WallOptions />}
          <div className="plan-wrap">
            <PlanCanvas onCursor={setCursor} />
            {tool === 'select' && <PropertiesPanel />}
            {help && (
              <ControlsHelp
                onClose={() => {
                  rememberHelpClosed()
                  setHelp(false)
                }}
              />
            )}
          </div>
        </main>
      </div>

      <footer className="status">
        <span className="coords" data-testid="coords">
          {cursor ? (
            <>
              X <b>{coord.format(cursor.x)}</b> Y <b>{coord.format(cursor.y)}</b> mm
            </>
          ) : (
            'Hover the mouse or Pencil over the plan for coordinates'
          )}
        </span>
        {tool === 'wall' && (
          <span className="status-hint" data-testid="hint">
            {drawing
              ? 'Tap the first corner to close the room · Backspace removes a corner · Esc or Done stops'
              : 'Tap or click to start a wall — tap each corner, or drag one wall'}
          </span>
        )}
        <span className="status-right">
          {snap && !snapping ? <b className="free">Free drawing (Alt)</b> : null}
          <span className="build">
            M1a · steps 2–3 · build <code>{__BUILD_SHA__}</code>
          </span>
        </span>
      </footer>
    </div>
  )
}
