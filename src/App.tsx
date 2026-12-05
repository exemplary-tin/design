import { useState } from 'react'
import type { Vec2 } from './geometry/vec'
import { ControlsHelp } from './ui/ControlsHelp'
import { PlanCanvas } from './ui/PlanCanvas'

const coord = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

/** App shell: top bar, the plan, status bar. Tools and panels arrive with the next steps. */
export function App() {
  const [cursor, setCursor] = useState<Vec2 | null>(null)
  const [help, setHelp] = useState(true)

  return (
    <div className="app">
      <header className="bar">
        <span className="brand">Design</span>
        <span className="bar-view">Plan</span>
        <span className="bar-spacer" />
        <button type="button" className="bar-btn" aria-expanded={help} onClick={() => setHelp((h) => !h)}>
          Controls
        </button>
      </header>

      <main className="stage">
        <PlanCanvas onCursor={setCursor} />
        {help && <ControlsHelp onClose={() => setHelp(false)} />}
      </main>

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
        <span className="build">
          M1a · step 1 · build <code>{__BUILD_SHA__}</code>
        </span>
      </footer>
    </div>
  )
}
