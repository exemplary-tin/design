import { setLayer } from '../commands/layers'
import { LAYER_IDS, LAYER_NAMES } from '../model/project'
import type { LayerId, Project, ProjectView } from '../model/types'
import { useEditor } from '../store/editor'
import { leaveBlockedTool } from '../tools'
import { PlanImageControls } from './PlanImageControls'

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

function EyeIcon({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" {...stroke} />
      <circle cx="12" cy="12" r="3" {...stroke} />
      {!open && <path d="M4 4l16 16" {...stroke} />}
    </svg>
  )
}

function LockIcon({ closed }: { closed: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="11" width="14" height="10" rx="2" {...stroke} />
      <path d={closed ? 'M8 11V7a4 4 0 0 1 8 0v4' : 'M8 11V7a4 4 0 0 1 7.6-1.7'} {...stroke} />
    </svg>
  )
}

/**
 * Layers (D-032): one row per kind of thing, each with an eye (show or hide) and a lock (shown, but it
 * can't be selected or changed). Saved with the drawing, not undo steps. The Plan image row holds the
 * picture's own controls; the Walls and Dimensions rows hold what their labels show. Above them, the
 * Drawing / Presentation style (D-045).
 */
export function LayersPanel({ onClose }: { onClose: () => void }) {
  const view = useEditor((s) => s.project.view)
  const hasImage = useEditor((s) => s.project.underlay !== null)
  const change = (recipe: (p: Project) => void) => {
    useEditor.getState().setDisplay(recipe)
    leaveBlockedTool()
  }
  const option = (key: 'roomSizes' | 'outsideDims' | 'furnitureHeights' | 'centreArea', label: string, hint?: string) => (
    <label className="check">
      <input
        type="checkbox"
        checked={view[key]}
        onChange={(e) => {
          const on = e.target.checked
          change((p) => void (p.view[key] = on))
        }}
      />
      <span>
        {label}
        {hint && <span className="check-hint"> — {hint}</span>}
      </span>
    </label>
  )

  return (
    <aside className="popover layers-panel" aria-label="Layers" data-testid="layers-panel">
      <div className="popover-head">
        <h2>Layers</h2>
        <button type="button" className="help-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="opt-group style-switch" role="group" aria-label="Style">
        <span className="opt-label">Style</span>
        <button type="button" className="chip" aria-pressed={view.style === 'drawing'} title="Black lines on white, for printing" onClick={() => change((p) => void (p.view.style = 'drawing'))}>
          Drawing
        </button>
        <button type="button" className="chip" aria-pressed={view.style === 'presentation'} title="Furniture in its material colours" onClick={() => change((p) => void (p.view.style = 'presentation'))}>
          Presentation
        </button>
      </div>
      <ul className="layer-list">
        {LAYER_IDS.map((id) => (
          <li key={id} className={view.layers[id].visible ? 'layer' : 'layer is-hidden'} data-testid={`layer-${id}`}>
            <LayerRow id={id} state={view.layers[id]} disabled={id === 'image' && !hasImage} onChange={change} />
            {id === 'image' && <PlanImageControls onClose={onClose} />}
            {id === 'walls' && <div className="layer-body">{option('centreArea', 'Room areas to centre lines', 'like a listing’s 전용면적')}</div>}
            {id === 'dimensions' && (
              <div className="layer-body">
                {option('roomSizes', 'Room inside sizes')}
                {option('outsideDims', 'Outside dimensions', 'wall by wall, to centre lines')}
                {option('furnitureHeights', 'Furniture heights', 'in elevations')}
              </div>
            )}
          </li>
        ))}
      </ul>
    </aside>
  )
}

function LayerRow(props: { id: LayerId; state: ProjectView['layers'][LayerId]; disabled: boolean; onChange: (recipe: (p: Project) => void) => void }) {
  const { id, state, disabled, onChange } = props
  const name = LAYER_NAMES[id]
  return (
    <div className="layer-row">
      <button
        type="button"
        className="layer-toggle"
        aria-label={`Show ${name}`}
        aria-pressed={state.visible}
        title={state.visible ? 'Shown: tap to hide' : 'Hidden: tap to show'}
        disabled={disabled}
        onClick={() => onChange((p) => setLayer(p, id, { visible: !state.visible }))}
      >
        <EyeIcon open={state.visible} />
      </button>
      {id === 'grid' ? (
        <span className="layer-toggle-gap" />
      ) : (
        <button
          type="button"
          className="layer-toggle layer-lock"
          aria-label={`Lock ${name}`}
          aria-pressed={state.locked}
          title={state.locked ? 'Locked: tap to unlock' : 'Unlocked: tap to lock'}
          disabled={disabled}
          onClick={() => onChange((p) => setLayer(p, id, { locked: !state.locked }))}
        >
          <LockIcon closed={state.locked} />
        </button>
      )}
      <span className="layer-name">{name}</span>
      {state.locked && <span className="layer-state">locked</span>}
    </div>
  )
}
