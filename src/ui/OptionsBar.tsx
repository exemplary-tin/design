import { OPENING_TYPES, WALL_THICKNESS_PRESETS } from '../model/project'
import type { NoteColor, OpeningKind } from '../model/types'
import { useEditor } from '../store/editor'
import { switchTool } from '../tools'
import { entryOf } from '../furniture/catalogue'
import { turnHand } from '../tools/furnitureTool'
import { confirmRoomSize, setRoomSize } from '../tools/roomTool'
import { DrawControls } from './DrawControls'
import { NumberField } from './NumberField'

/** The settings bar above the plan; it changes with the tool. */
export function OptionsBar() {
  const tool = useEditor((s) => s.tool)
  switch (tool) {
    case 'wall':
      return (
        <Bar label="Wall settings">
          <WallBody />
          <Divider />
          <DrawControls />
        </Bar>
      )
    case 'room':
      return (
        <Bar label="Room settings">
          <WallBody room />
          <RoomSize />
        </Bar>
      )
    case 'opening':
      return (
        <Bar label="Door and window settings">
          <OpeningBody />
        </Bar>
      )
    case 'column':
      return (
        <Bar label="Column settings">
          <ColumnBody />
        </Bar>
      )
    case 'furniture':
      return (
        <Bar label="Furniture">
          <FurnitureBody />
        </Bar>
      )
    case 'dimension':
      return (
        <Bar label="Measure">
          <span className="bar-hint">Tap the start, then the end, then where the dimension line goes. Corners and wall faces snap.</span>
        </Bar>
      )
    case 'note':
      return (
        <Bar label="Note settings">
          <NoteBody />
        </Bar>
      )
    case 'calibrate':
      return (
        <Bar label="Set scale">
          <CalibrateHint />
          <button type="button" className="chip" onClick={() => switchTool('select')}>
            Cancel
          </button>
        </Bar>
      )
    case 'move-image':
      return (
        <Bar label="Move plan image">
          <span className="bar-hint">Drag the plan image to line it up.</span>
          <button type="button" className="chip primary" onClick={() => switchTool('select')}>
            Done
          </button>
        </Bar>
      )
    default:
      return null
  }
}

function Bar({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="options-bar" role="toolbar" aria-label={label}>
      {children}
    </div>
  )
}

const Divider = () => <span className="bar-divider" aria-hidden="true" />

function WallBody({ room = false }: { room?: boolean }) {
  const wall = useEditor((s) => s.wall)
  const setWall = useEditor((s) => s.setWall)
  const divider = !room && wall.separator
  return (
    <>
      {!room && (
        <div className="opt-group" role="group" aria-label="Kind">
          <button type="button" className="chip" aria-pressed={!wall.separator} onClick={() => setWall({ separator: false })}>
            Wall
          </button>
          <button type="button" className="chip" aria-pressed={wall.separator} onClick={() => setWall({ separator: true })} title="An invisible line that splits a room in two, e.g. an open kitchen">
            Room divider
          </button>
        </div>
      )}
      {!divider && (
        <>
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
            {!room && wall.reference === 'inside' && (
              <button type="button" className="chip" title="Which side of the line the wall goes (a closed room always puts walls outside)" onClick={() => setWall({ side: wall.side === 'right' ? 'left' : 'right' })}>
                Wall on {wall.side} ⇄
              </button>
            )}
          </div>
        </>
      )}
    </>
  )
}

function RoomSize() {
  const ghost = useEditor((s) => s.ghost)
  const typed = ghost?.kind === 'rect' ? ghost.typed : ''
  return (
    <div className="draw-controls" role="group" aria-label="Room size">
      <label className="draw-len" title="Type the inside size, e.g. 3400 x 2800 (or 3.4 x 2.8m), then Enter">
        <span>Size</span>
        <input
          data-testid="room-size-input"
          type="text"
          inputMode="text"
          enterKeyHint="done"
          autoComplete="off"
          placeholder="3400 × 2800"
          disabled={ghost?.kind !== 'rect'}
          value={typed}
          onChange={(e) => setRoomSize(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              confirmRoomSize()
            }
          }}
        />
        <span className="num-unit">mm</span>
      </label>
    </div>
  )
}

const OPENING_KINDS = Object.keys(OPENING_TYPES) as OpeningKind[]

function OpeningBody() {
  const o = useEditor((s) => s.opening)
  const setOpening = useEditor((s) => s.setOpening)
  const type = OPENING_TYPES[o.kind]
  return (
    <>
      <div className="opt-group" role="group" aria-label="Type">
        {OPENING_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            className="chip"
            aria-pressed={o.kind === k}
            onClick={() => setOpening({ kind: k, width: OPENING_TYPES[k].width, height: OPENING_TYPES[k].height, sill: OPENING_TYPES[k].sill })}
          >
            {OPENING_TYPES[k].label}
          </button>
        ))}
      </div>
      <div className="opt-group" role="group" aria-label="Width">
        <span className="opt-label">Width</span>
        {type.widths.map((w) => (
          <button key={w} type="button" className="chip" aria-pressed={o.width === w} onClick={() => setOpening({ width: w })}>
            {w}
          </button>
        ))}
        <NumberField label="Custom width" value={o.width} onCommit={(width) => setOpening({ width })} testId="opening-width" />
      </div>
      <NumberField label="Height" value={o.height} onCommit={(height) => setOpening({ height })} />
      {o.kind === 'window' && <NumberField label="Sill" value={o.sill} onCommit={(sill) => setOpening({ sill })} />}
      <span className="bar-hint">Tap a wall. Doors open towards the side you tap.</span>
    </>
  )
}

function ColumnBody() {
  const c = useEditor((s) => s.column)
  const setColumn = useEditor((s) => s.setColumn)
  return (
    <>
      <div className="opt-group" role="group" aria-label="Shape">
        <button type="button" className="chip" aria-pressed={!c.round} onClick={() => setColumn({ round: false })}>
          Square
        </button>
        <button type="button" className="chip" aria-pressed={c.round} onClick={() => setColumn({ round: true })}>
          Round
        </button>
      </div>
      <NumberField label={c.round ? 'Diameter' : 'Width'} value={c.width} onCommit={(width) => setColumn({ width })} />
      {!c.round && <NumberField label="Depth" value={c.depth} onCommit={(depth) => setColumn({ depth })} />}
      <span className="bar-hint">Tap to place. Corners and the grid snap.</span>
    </>
  )
}

function FurnitureBody() {
  const hand = useEditor((s) => s.hand)
  const setHand = useEditor((s) => s.setHand)
  const sketching = useEditor((s) => s.sketching)
  const setSketching = useEditor((s) => s.setSketching)
  if (sketching && !hand) {
    return (
      <>
        <span className="bar-placing" data-testid="sketching">
          <b>Sketching</b>
        </span>
        <span className="bar-hint">Draw right round a piece with the Pencil or the mouse, in one stroke. A finger moves the view.</span>
        <button type="button" className="chip" onClick={() => setSketching(false)}>
          Stop
        </button>
      </>
    )
  }
  if (!hand) {
    return <span className="bar-hint">Pick a piece in the catalogue, then tap the plan. Drag a piece to move it, or the dots on its sides to resize it.</span>
  }
  return (
    <>
      <span className="bar-placing" data-testid="placing">
        Placing <b>{entryOf(hand.type).label}</b>
      </span>
      <div className="opt-group" role="group" aria-label="Turn">
        <button type="button" className="chip" aria-label="Turn left 15°" title="Turn left 15° (Q)" onClick={() => turnHand(15)}>
          ⟲ 15°
        </button>
        <button type="button" className="chip" aria-label="Turn right 15°" title="Turn right 15° (E)" onClick={() => turnHand(-15)}>
          ⟳ 15°
        </button>
      </div>
      <span className="bar-hint">Tap the plan to put it down. Near a wall it turns its back to it; small things sit on desks.</span>
      <button type="button" className="chip" onClick={() => setHand(null)}>
        Cancel
      </button>
    </>
  )
}

const COLORS: { id: NoteColor; label: string }[] = [
  { id: 'red', label: 'Red' },
  { id: 'blue', label: 'Blue' },
  { id: 'ink', label: 'Black' },
]

function NoteBody() {
  const n = useEditor((s) => s.note)
  const setNote = useEditor((s) => s.setNote)
  const snap = useEditor((s) => s.snap)
  return (
    <>
      <div className="opt-group" role="group" aria-label="Note kind">
        {(['pen', 'arrow', 'text'] as const).map((m) => (
          <button key={m} type="button" className="chip" aria-pressed={n.mode === m} onClick={() => setNote({ mode: m })}>
            {m === 'pen' ? 'Pen' : m === 'arrow' ? 'Arrow' : 'Text'}
          </button>
        ))}
      </div>
      <div className="opt-group" role="group" aria-label="Colour">
        {COLORS.map((c) => (
          <button key={c.id} type="button" className={`chip swatch-chip note-${c.id}`} aria-pressed={n.color === c.id} onClick={() => setNote({ color: c.id })}>
            <span className="swatch-dot" aria-hidden="true" /> {c.label}
          </button>
        ))}
      </div>
      <span className="bar-hint">{n.mode === 'pen' ? (snap ? 'Snap on: strokes are cleaned into lines, boxes and circles.' : 'Snap off: strokes stay as drawn.') : n.mode === 'arrow' ? 'Drag from the tail to the head.' : 'Tap where the text goes, type, Enter.'}</span>
    </>
  )
}

function CalibrateHint() {
  const ghost = useEditor((s) => s.ghost)
  const first = ghost?.kind === 'calibrate' && ghost.a !== null
  return <span className="bar-hint">{first ? 'Now tap the other end of that known length.' : 'Tap one end of a length you know on the plan image (e.g. a dimension printed on it). Zoom in for accuracy.'}</span>
}
