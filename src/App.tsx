import { useEffect, useState } from 'react'
import type { Vec2 } from './geometry/vec'
import { snapActive, useEditor } from './store/editor'
import { ControlsHelp, helpWasClosed, rememberHelpClosed } from './ui/ControlsHelp'
import { FileBar } from './ui/FileBar'
import { startAutosave } from './ui/fileActions'
import { NoticeToast } from './ui/NoticeToast'
import { PlanCanvas } from './ui/PlanCanvas'
import { PropertiesPanel } from './ui/PropertiesPanel'
import { ToolStrip } from './ui/ToolStrip'
import { useShortcuts } from './ui/useShortcuts'
import { CalibrateDialog } from './ui/PlanImageControls'
import { LayersPanel } from './ui/LayersPanel'
import { OptionsBar } from './ui/OptionsBar'
import { CataloguePanel } from './ui/CataloguePanel'
import { Views } from './ui/Views'

const coord = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

/** App shell: top bar, tools on the left, the plan, status bar. */
export function App() {
  const [cursor, setCursor] = useState<Vec2 | null>(null)
  const [help, setHelp] = useState(() => !helpWasClosed())
  const [layers, setLayers] = useState(false)
  const tool = useEditor((s) => s.tool)
  const canUndo = useEditor((s) => s.past.length > 0)
  const canRedo = useEditor((s) => s.future.length > 0)
  const snap = useEditor((s) => s.snap)
  const snapping = useEditor(snapActive)
  const drawing = useEditor((s) => s.draft !== null)
  const elevations = useEditor((s) => s.elevation.open)
  const { undo, redo, setSnap, setElevation } = useEditor.getState()
  useShortcuts()
  useEffect(() => {
    let stop: (() => void) | null = null
    let cancelled = false
    void startAutosave().then((s) => (cancelled ? s() : (stop = s)))
    return () => {
      cancelled = true
      stop?.()
    }
  }, [])

  return (
    <div className="app">
      <header className="bar">
        <span className="brand">Design</span>
        <FileBar />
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
        <button
          type="button"
          className="bar-btn"
          aria-expanded={layers}
          onClick={() => setLayers(!layers)}
          title="Show, hide and lock the plan image, walls, doors, furniture, dimensions, notes and grid; Drawing or Presentation style"
        >
          Layers
        </button>
        <button
          type="button"
          className="bar-btn"
          aria-pressed={elevations}
          onClick={() => setElevation(elevations ? { open: false, full: false } : { open: true })}
          title="The walls of a room, drawn flat, beside the plan"
        >
          Elevations
        </button>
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
          <OptionsBar />
          <Views
            overlays={
              <>
                {(tool === 'select' || tool === 'furniture') && <PropertiesPanel />}
                <NoticeToast />
                {layers && <LayersPanel onClose={() => setLayers(false)} />}
                {help && (
                  <ControlsHelp
                    onClose={() => {
                      rememberHelpClosed()
                      setHelp(false)
                    }}
                  />
                )}
              </>
            }
          >
            <PlanCanvas onCursor={setCursor} />
            {tool === 'furniture' && <CataloguePanel />}
            <CalibrateDialog />
          </Views>
        </main>
      </div>

      <footer className="status">
        <span className="coords" data-testid="coords">
          {cursor ? (
            <>
              X <b>{coord.format(cursor.x)}</b> Y <b>{coord.format(cursor.y)}</b> mm
            </>
          ) : (
            'Hover over the plan for coordinates'
          )}
        </span>
        <span className="status-hint" data-testid="hint">
          {tool === 'wall' && (
            <>
              {drawing
                ? 'Tap the first corner to close the room · Backspace removes a corner · Esc or Done stops'
                : 'Tap or click to start a wall — tap each corner, or drag one wall'}
            </>
          )}
        </span>
        <span className="status-right">
          {snap && !snapping ? <b className="free">Free drawing (Alt)</b> : null}
          <span className="build">
            M3 · build <code>{__BUILD_SHA__}</code>
          </span>
        </span>
      </footer>
    </div>
  )
}
