import { useEffect, useState } from 'react'
import { kindOf, updateColumn, updateNote } from '../commands/items'
import { clampOffset, setOpeningKind, updateOpening } from '../commands/openings'
import { setLabelOffset, setRoomName } from '../commands/rooms'
import { setWallLength, setWallProps } from '../commands/walls'
import { planDrawing, roomArea } from '../derive/drawing'
import { wallGeometry } from '../derive/plan'
import { dist } from '../geometry/vec'
import { OPENING_TYPES, ROOM_NAMES, WALL_THICKNESS_PRESETS } from '../model/project'
import type { Id, NoteColor, OpeningKind, Project } from '../model/types'
import { m2ToPyeong, mm2ToM2 } from '../model/units'
import { useEditor } from '../store/editor'
import { deleteSelection } from '../tools/selectTool'
import { NumberField } from './NumberField'

const fmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

/** Properties of what is selected. Each change is one undo step; joined walls adjust (D-023). */
export function PropertiesPanel() {
  const selection = useEditor((s) => s.selection)
  const project = useEditor((s) => s.project)
  const items = selection.filter((id) => kindOf(project, id))
  if (items.length === 0) return null
  const kinds = new Set(items.map((id) => kindOf(project, id)))
  const only = kinds.size === 1 ? [...kinds][0]! : null
  let body: React.ReactNode
  if (only === 'room' && items.length === 1) body = <RoomProps id={items[0]!} project={project} />
  else if (only === 'opening' && items.length === 1) body = <OpeningProps id={items[0]!} project={project} />
  else if (only === 'column' && items.length === 1) body = <ColumnProps id={items[0]!} project={project} />
  else if (only === 'note' && items.length === 1) body = <NoteProps id={items[0]!} project={project} />
  else if (only === 'dimension' && items.length === 1) body = <DimensionProps id={items[0]!} project={project} />
  else if (only === 'wall') body = <WallProps ids={items} project={project} />
  else body = <h2>{items.length} items</h2>
  const deletable = items.filter((id) => kindOf(project, id) !== 'room').length
  return (
    <aside className="props" aria-label="Properties" data-testid="properties">
      {body}
      {deletable > 0 && (
        <button type="button" className="danger" onClick={deleteSelection}>
          {deletable === 1 ? 'Delete' : `Delete ${deletable} items`}
        </button>
      )}
    </aside>
  )
}

function RoomProps({ id, project }: { id: Id; project: Project }) {
  const commit = useEditor((s) => s.commit)
  const room = project.rooms[id]!
  const drawing = planDrawing(project)
  const rd = drawing.rooms.find((r) => r.room.id === id)
  const [name, setName] = useState(room.name)
  useEffect(() => setName(room.name), [room.name])
  const save = (v: string) => {
    if (v.trim() !== room.name) commit('Name room', (p) => setRoomName(p, id, v))
  }
  const net = rd ? mm2ToM2(roomArea(rd, false, drawing.columns)) : 0
  const centre = rd ? mm2ToM2(rd.shape.centreArea) : 0
  return (
    <>
      <h2>Room</h2>
      <label className="num-field">
        <span className="num-label">Name</span>
        <input
          className="text-input"
          data-testid="room-name"
          list="room-names"
          value={name}
          placeholder="Room"
          onChange={(e) => setName(e.target.value)}
          onBlur={(e) => save(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          }}
        />
      </label>
      <datalist id="room-names">
        {ROOM_NAMES.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <div className="chips-wrap">
        {ROOM_NAMES.slice(0, 6).map((n) => (
          <button key={n} type="button" className="chip" aria-pressed={room.name === n} onClick={() => save(n)}>
            {n}
          </button>
        ))}
      </div>
      <dl className="facts">
        <dt>Floor area</dt>
        <dd data-testid="room-net-area">
          {net.toFixed(2)} m² · {m2ToPyeong(net).toFixed(2)}평
        </dd>
        <dt>To centre lines</dt>
        <dd>
          {centre.toFixed(2)} m² · {m2ToPyeong(centre).toFixed(2)}평
        </dd>
        {rd?.size && (
          <>
            <dt>Inside size</dt>
            <dd>
              {fmt.format(Math.round(rd.size.width))} × {fmt.format(Math.round(rd.size.depth))} mm
            </dd>
          </>
        )}
      </dl>
      {room.labelOffset && (
        <button type="button" onClick={() => commit('Reset room label', (p) => setLabelOffset(p, id, null))}>
          Reset label position
        </button>
      )}
      <p className="props-note">A room's shape comes from its walls: move or delete walls to change it. Drag its label to move it.</p>
    </>
  )
}

const OPENING_KINDS = Object.keys(OPENING_TYPES) as OpeningKind[]

function OpeningProps({ id, project }: { id: Id; project: Project }) {
  const commit = useEditor((s) => s.commit)
  const o = project.openings[id]!
  const isDoor = o.kind !== 'window' && o.kind !== 'opening'
  return (
    <>
      <h2>{OPENING_TYPES[o.kind].label}</h2>
      <label className="num-field">
        <span className="num-label">Type</span>
        <select
          className="text-input"
          value={o.kind}
          onChange={(e) => {
            const kind = e.target.value as OpeningKind
            commit('Change door type', (p) => setOpeningKind(p, id, kind, OPENING_TYPES[kind]))
          }}
        >
          {OPENING_KINDS.map((k) => (
            <option key={k} value={k}>
              {OPENING_TYPES[k].label}
            </option>
          ))}
        </select>
      </label>
      <NumberField
        label="Width"
        value={o.width}
        onCommit={(mm) => commit('Opening width', (p) => updateOpening(p, id, { width: mm, offset: clampOffset(p, o.wallId, o.offset, mm) }))}
        testId="prop-width"
      />
      <NumberField label="Height" value={o.height} onCommit={(mm) => commit('Opening height', (p) => updateOpening(p, id, { height: mm }))} />
      {o.kind === 'window' && <NumberField label="Sill" value={o.sill} onCommit={(mm) => commit('Window sill', (p) => updateOpening(p, id, { sill: mm }))} />}
      {(isDoor || o.kind === 'window') && (
        <div className="panel-buttons">
          {isDoor && (
            <button type="button" onClick={() => commit('Flip door', (p) => updateOpening(p, id, { side: o.side === 1 ? -1 : 1 }))} data-testid="flip-side">
              Flip side ⇅
            </button>
          )}
          <button type="button" onClick={() => commit('Flip hinge', (p) => updateOpening(p, id, { hinge: o.hinge === 'a' ? 'b' : 'a' }))}>
            {o.kind === 'sliding-door' ? 'Swap panels ⇄' : 'Flip hinge ⇄'}
          </button>
        </div>
      )}
      <p className="props-note">Drag it along its wall to move it.</p>
    </>
  )
}

function ColumnProps({ id, project }: { id: Id; project: Project }) {
  const commit = useEditor((s) => s.commit)
  const c = project.columns[id]!
  return (
    <>
      <h2>Column</h2>
      <div className="opt-group" role="group" aria-label="Shape">
        <button type="button" className="chip" aria-pressed={!c.round} onClick={() => commit('Column shape', (p) => updateColumn(p, id, { round: false }))}>
          Square
        </button>
        <button type="button" className="chip" aria-pressed={c.round} onClick={() => commit('Column shape', (p) => updateColumn(p, id, { round: true, depth: c.width }))}>
          Round
        </button>
      </div>
      <NumberField label={c.round ? 'Diameter' : 'Width'} value={c.width} onCommit={(mm) => commit('Column size', (p) => updateColumn(p, id, c.round ? { width: mm, depth: mm } : { width: mm }))} />
      {!c.round && <NumberField label="Depth" value={c.depth} onCommit={(mm) => commit('Column size', (p) => updateColumn(p, id, { depth: mm }))} />}
      {!c.round && <NumberField label="Rotation" unit="°" value={c.rotation} onCommit={(deg) => commit('Rotate column', (p) => updateColumn(p, id, { rotation: deg % 360 }))} />}
    </>
  )
}

function NoteProps({ id, project }: { id: Id; project: Project }) {
  const commit = useEditor((s) => s.commit)
  const n = project.notes[id]!
  const [text, setText] = useState(n.text ?? '')
  useEffect(() => setText(n.text ?? ''), [n.text])
  return (
    <>
      <h2>Note</h2>
      {n.kind === 'text' && (
        <label className="num-field">
          <span className="num-label">Text</span>
          <input
            className="text-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={(e) => e.target.value.trim() && e.target.value !== n.text && commit('Edit note', (p) => updateNote(p, id, { text: e.target.value.trim() }))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            }}
          />
        </label>
      )}
      <div className="opt-group" role="group" aria-label="Colour">
        {(['red', 'blue', 'ink'] as NoteColor[]).map((c) => (
          <button key={c} type="button" className={`chip swatch-chip note-${c}`} aria-pressed={n.color === c} onClick={() => commit('Note colour', (p) => updateNote(p, id, { color: c }))}>
            <span className="swatch-dot" aria-hidden="true" /> {c === 'ink' ? 'Black' : c === 'red' ? 'Red' : 'Blue'}
          </button>
        ))}
      </div>
    </>
  )
}

function DimensionProps({ id, project }: { id: Id; project: Project }) {
  const d = project.dimensions[id]!
  return (
    <>
      <h2>Dimension</h2>
      <dl className="facts">
        <dt>Length</dt>
        <dd>{fmt.format(Math.round(dist(d.a, d.b)))} mm</dd>
      </dl>
      <p className="props-note">Drag it to move it.</p>
    </>
  )
}

function WallProps({ ids, project }: { ids: Id[]; project: Project }) {
  const commit = useEditor((s) => s.commit)
  const walls = ids.map((id) => project.walls[id]!).filter(Boolean)
  const one = walls.length === 1 ? walls[0]! : null
  if (one?.kind === 'separator') {
    return (
      <>
        <h2>Room divider</h2>
        <p className="props-note">An invisible line that splits a room in two. It isn't drawn as a wall and has no thickness.</p>
      </>
    )
  }
  const solid = walls.filter((w) => w.kind !== 'separator')
  if (solid.length === 0) return <h2>{walls.length} room dividers</h2>
  const geom = one ? wallGeometry(project).get(one.id) : undefined
  const solidIds = solid.map((w) => w.id)
  const thickness = solid[0]!.thickness
  const height = solid[0]!.height
  const mixedThickness = solid.some((w) => w.thickness !== thickness)
  const mixedHeight = solid.some((w) => w.height !== height)
  return (
    <>
      <h2>{one ? 'Wall' : `${walls.length} walls`}</h2>
      {one && geom && <NumberField label="Length" value={Math.round(geom.length)} onCommit={(mm) => commit('Wall length', (p) => setWallLength(p, one.id, mm))} testId="prop-length" />}
      <div className="opt-group" role="group" aria-label="Thickness">
        <span className="opt-label">Thickness{mixedThickness ? ' (mixed)' : ''}</span>
        {WALL_THICKNESS_PRESETS.map((t) => (
          <button key={t} type="button" className="chip" aria-pressed={!mixedThickness && thickness === t} onClick={() => commit('Wall thickness', (p) => setWallProps(p, solidIds, { thickness: t }))}>
            {t}
          </button>
        ))}
      </div>
      <NumberField label="Custom" value={thickness} onCommit={(mm) => commit('Wall thickness', (p) => setWallProps(p, solidIds, { thickness: mm }))} testId="prop-thickness" />
      <NumberField label={mixedHeight ? 'Height (mixed)' : 'Height'} value={height} onCommit={(mm) => commit('Wall height', (p) => setWallProps(p, solidIds, { height: mm }))} testId="prop-height" />
      <p className="props-note">
        {one
          ? "Drag the wall to slide it, or its end squares to move a corner. A new length moves the wall's end; joined walls keep their angles."
          : 'Drag any selected wall to move them together. Arrow keys nudge by 10 mm (Shift: 100 mm).'}
      </p>
    </>
  )
}
