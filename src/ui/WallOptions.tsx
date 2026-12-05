import { WALL_THICKNESS_PRESETS } from '../model/project'
import { useEditor } from '../store/editor'
import { DrawControls } from './DrawControls'
import { NumberField } from './NumberField'

/** Settings for new walls, shown while the wall tool is active. */
export function WallOptions() {
  const wall = useEditor((s) => s.wall)
  const setWall = useEditor((s) => s.setWall)
  return (
    <div className="options-bar" role="toolbar" aria-label="Wall settings">
      <div className="opt-group" role="group" aria-label="Thickness">
        <span className="opt-label">Thickness</span>
        {WALL_THICKNESS_PRESETS.map((t) => (
          <button key={t} type="button" className="chip" aria-pressed={wall.thickness === t} onClick={() => setWall({ thickness: t })}>
            {t}
          </button>
        ))}
        <NumberField label="Custom thickness" value={wall.thickness} onCommit={(thickness) => setWall({ thickness })} testId="wall-thickness" />
      </div>
      <NumberField label="Height" value={wall.height} onCommit={(height) => setWall({ height })} testId="wall-height" />
      <div className="opt-group" role="group" aria-label="Draw along">
        <span className="opt-label">Draw along</span>
        <button type="button" className="chip" aria-pressed={wall.reference === 'centre'} onClick={() => setWall({ reference: 'centre' })}>
          Centre line
        </button>
        <button type="button" className="chip" aria-pressed={wall.reference === 'inside'} onClick={() => setWall({ reference: 'inside' })}>
          Inside face
        </button>
        {wall.reference === 'inside' && (
          <button
            type="button"
            className="chip"
            title="Which side of the line the wall goes (a closed room always puts walls outside)"
            onClick={() => setWall({ side: wall.side === 'right' ? 'left' : 'right' })}
          >
            Wall on {wall.side} ⇄
          </button>
        )}
      </div>
      <DrawControls />
    </div>
  )
}
