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
import { CalibrateDialog, ImagePanel } from './ui/ImagePanel'
import { OptionsBar } from './ui/OptionsBar'
import { ViewMenu } from './ui/ViewMenu'

const coord = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

/** App shell: top bar, tools on the left, the plan, status bar. */
export function App() {
  const [cursor, setCursor] = useState<Vec2 | null>(null)
  const [help, setHelp] = useState(() => !helpWasClosed())
  const [panel, setPanel] = useState<'image' | 'view' | null>(null)
  const hasImage = useEditor((s) => s.project.underlay !== null)
  const tool = useEditor((s) => s.tool)
  const canUndo = useEditor((s) => s.past.length > 0)
  const canRedo = useEditor((s) => s.future.length > 0)
  const snap = useEditor((s) => s.snap)
  const snapping = useEditor(snapActive)
  const drawing = useEditor((s) => s.draft !== null)
  const { undo, redo, setSnap } = useEditor.getState()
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
        <div className="bar-group">
          <button type="button" className="bar-btn" aria-expanded={panel === 'image'} onClick={() => setPanel(panel === 'image' ? null : 'image')} title="Trace over a floor-plan picture">
            {hasImage ? 'Plan image' : 'Trace image'}
          </button>
          <button type="button" className="bar-btn" aria-expanded={panel === 'view'} onClick={() => setPanel(panel === 'view' ? null : 'view')}>
            Show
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
          <OptionsBar />
          <div className="plan-wrap">
            <PlanCanvas onCursor={setCursor} />
            {tool === 'select' && <PropertiesPanel />}
            <NoticeToast />
            {panel === 'image' && <ImagePanel onClose={() => setPanel(null)} />}
            {panel === 'view' && <ViewMenu onClose={() => setPanel(null)} />}
            <CalibrateDialog />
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
            M1b · build <code>{__BUILD_SHA__}</code>
          </span>
        </span>
      </footer>
    </div>
  )
}
