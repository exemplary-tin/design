import { setWallLength, setWallProps } from '../commands/walls'
import { wallGeometry } from '../derive/plan'
import { WALL_THICKNESS_PRESETS } from '../model/project'
import { useEditor } from '../store/editor'
import { deleteSelection } from '../tools/selectTool'
import { NumberField } from './NumberField'

/** Properties of the selected wall. Each change is one undo step; joined walls adjust. */
export function PropertiesPanel() {
  const selection = useEditor((s) => s.selection)
  const project = useEditor((s) => s.project)
  const commit = useEditor((s) => s.commit)
  const id = selection[0]
  const wall = id ? project.walls[id] : undefined
  const geom = id ? wallGeometry(project).get(id) : undefined
  if (!id || !wall || !geom) return null
  return (
    <aside className="props" aria-label="Wall properties" data-testid="properties">
      <h2>Wall</h2>
      <NumberField label="Length" value={Math.round(geom.length)} onCommit={(mm) => commit('Wall length', (p) => setWallLength(p, id, mm))} testId="prop-length" />
      <div className="opt-group" role="group" aria-label="Thickness">
        <span className="opt-label">Thickness</span>
        {WALL_THICKNESS_PRESETS.map((t) => (
          <button key={t} type="button" className="chip" aria-pressed={wall.thickness === t} onClick={() => commit('Wall thickness', (p) => setWallProps(p, [id], { thickness: t }))}>
            {t}
          </button>
        ))}
      </div>
      <NumberField label="Custom" value={wall.thickness} onCommit={(mm) => commit('Wall thickness', (p) => setWallProps(p, [id], { thickness: mm }))} testId="prop-thickness" />
      <NumberField label="Height" value={wall.height} onCommit={(mm) => commit('Wall height', (p) => setWallProps(p, [id], { height: mm }))} testId="prop-height" />
      <p className="props-note">Changing the length moves the wall's end. Walls joined there slide with it and keep their angles.</p>
      <button type="button" className="danger" onClick={deleteSelection}>
        Delete wall
      </button>
    </aside>
  )
}
