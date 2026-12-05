import { setWallLength, setWallProps } from '../commands/walls'
import { wallGeometry } from '../derive/plan'
import { WALL_THICKNESS_PRESETS } from '../model/project'
import { useEditor } from '../store/editor'
import { deleteSelection } from '../tools/selectTool'
import { NumberField } from './NumberField'

/** Properties of the selected walls. Each change is one undo step; joined walls adjust (D-023). */
export function PropertiesPanel() {
  const selection = useEditor((s) => s.selection)
  const project = useEditor((s) => s.project)
  const commit = useEditor((s) => s.commit)
  const walls = selection.map((id) => project.walls[id]).filter((w) => w !== undefined)
  if (walls.length === 0) return null
  const one = walls.length === 1 ? walls[0]! : null
  const geom = one ? wallGeometry(project).get(one.id) : undefined
  const ids = walls.map((w) => w.id)
  const thickness = walls[0]!.thickness
  const height = walls[0]!.height
  const mixedThickness = walls.some((w) => w.thickness !== thickness)
  const mixedHeight = walls.some((w) => w.height !== height)
  return (
    <aside className="props" aria-label="Wall properties" data-testid="properties">
      <h2>{one ? 'Wall' : `${walls.length} walls`}</h2>
      {one && geom && (
        <NumberField label="Length" value={Math.round(geom.length)} onCommit={(mm) => commit('Wall length', (p) => setWallLength(p, one.id, mm))} testId="prop-length" />
      )}
      <div className="opt-group" role="group" aria-label="Thickness">
        <span className="opt-label">Thickness{mixedThickness ? ' (mixed)' : ''}</span>
        {WALL_THICKNESS_PRESETS.map((t) => (
          <button key={t} type="button" className="chip" aria-pressed={!mixedThickness && thickness === t} onClick={() => commit('Wall thickness', (p) => setWallProps(p, ids, { thickness: t }))}>
            {t}
          </button>
        ))}
      </div>
      <NumberField label="Custom" value={thickness} onCommit={(mm) => commit('Wall thickness', (p) => setWallProps(p, ids, { thickness: mm }))} testId="prop-thickness" />
      <NumberField label={mixedHeight ? 'Height (mixed)' : 'Height'} value={height} onCommit={(mm) => commit('Wall height', (p) => setWallProps(p, ids, { height: mm }))} testId="prop-height" />
      {one ? (
        <p className="props-note">Drag the wall to slide it, or its end squares to move a corner. A new length moves the wall's end; joined walls keep their angles.</p>
      ) : (
        <p className="props-note">Drag any selected wall to move them together. Arrow keys nudge by 10 mm (Shift: 100 mm).</p>
      )}
      <button type="button" className="danger" onClick={deleteSelection}>
        {one ? 'Delete wall' : `Delete ${walls.length} walls`}
      </button>
    </aside>
  )
}
