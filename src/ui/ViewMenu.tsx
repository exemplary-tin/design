import { useEditor } from '../store/editor'
import type { ViewSettings } from '../store/editor'

const ITEMS: { key: keyof ViewSettings; label: string; hint?: string }[] = [
  { key: 'roomSizes', label: 'Room inside sizes' },
  { key: 'outsideDims', label: 'Outside dimensions', hint: 'wall by wall, to centre lines' },
  { key: 'centreArea', label: 'Centre-line areas', hint: 'like a listing’s 전용면적' },
  { key: 'notes', label: 'Notes' },
  { key: 'underlay', label: 'Plan image' },
  { key: 'grid', label: 'Grid' },
]

/** What the plan shows (remembered on this device). */
export function ViewMenu({ onClose }: { onClose: () => void }) {
  const view = useEditor((s) => s.view)
  const setView = useEditor((s) => s.setView)
  return (
    <aside className="popover view-menu" aria-label="Show">
      <div className="popover-head">
        <h2>Show</h2>
        <button type="button" className="help-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      {ITEMS.map((i) => (
        <label key={i.key} className="check">
          <input type="checkbox" checked={view[i.key]} onChange={(e) => setView({ [i.key]: e.target.checked })} /> {i.label}
          {i.hint && <span className="check-hint"> — {i.hint}</span>}
        </label>
      ))}
    </aside>
  )
}
