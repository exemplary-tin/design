import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { planDrawing } from '../derive/drawing'
import type { RoomDrawing } from '../derive/drawing'
import type { Id } from '../model/types'
import { useEditor } from '../store/editor'
import { elevationDrawing, elevationOf, roomElevations } from '../views/elevation'
import { ElevationCanvas } from './ElevationCanvas'

/** The names in the room list: "Room" for one with no name, numbered where two share a name. */
function roomLabels(rooms: readonly RoomDrawing[]): Map<Id, string> {
  const names = rooms.map((r) => r.room.name.trim() || 'Room')
  const count = new Map<string, number>()
  for (const n of names) count.set(n, (count.get(n) ?? 0) + 1)
  const seen = new Map<string, number>()
  const out = new Map<Id, string>()
  rooms.forEach((r, i) => {
    const n = names[i]!
    if ((count.get(n) ?? 0) < 2) out.set(r.room.id, n)
    else {
      const k = (seen.get(n) ?? 0) + 1
      seen.set(n, k)
      out.set(r.room.id, `${n} ${k}`)
    }
  })
  return out
}

/**
 * The elevation pane (D-070, D-071): a header to pick the room and the wall (‹ › walk round it
 * clockwise), fit, full screen and close; the elevation under it. It shows the room selected in the
 * plan, else the one last shown here, else the largest (choice 3). In full screen the panels that
 * belong over the drawing (`overlays`) open here.
 */
export function ElevationPane({ overlays }: { overlays: ReactNode }) {
  const committed = useEditor((s) => s.project)
  const preview = useEditor((s) => s.preview)
  const selection = useEditor((s) => s.selection)
  const pane = useEditor((s) => s.elevation)
  const setElevation = useEditor((s) => s.setElevation)
  const [fitTick, setFitTick] = useState(0)
  const rooms = planDrawing(committed).rooms
  const labels = useMemo(() => roomLabels(rooms), [rooms])

  // Which room: one newly selected in the plan, else the one shown last, else the largest; the wall it
  // looks at. (A room picked in the list stays while the plan's selection doesn't change.)
  const lastPicked = useRef<Id | null>(null)
  useEffect(() => {
    const picked = selection.length === 1 ? (rooms.find((r) => r.room.id === selection[0])?.room.id ?? null) : null
    let roomId = pane.roomId
    if (picked && picked !== lastPicked.current) roomId = picked
    lastPicked.current = picked
    if (!roomId || !rooms.some((r) => r.room.id === roomId)) {
      const largest = rooms.reduce<RoomDrawing | null>((best, r) => (!best || r.shape.netArea > best.shape.netArea ? r : best), null)
      roomId = largest?.room.id ?? null
    }
    const look = pane.look ?? elevationOf(committed, roomId, null)?.bearing ?? null
    setElevation({ roomId, look })
  }, [committed, rooms, selection, pane.roomId, pane.look, setElevation])

  // Fit again when going in or out of full screen (the pane changes size by a lot).
  useEffect(() => {
    setFitTick((t) => t + 1)
  }, [pane.full])

  const roomId = pane.roomId && rooms.some((r) => r.room.id === pane.roomId) ? pane.roomId : null
  const refs = (roomId && roomElevations(committed).get(roomId)) || []
  const ref = elevationOf(committed, roomId, pane.look)
  // Live during a drag in the plan: the preview, when it still has the room.
  const drawing = ref ? ((preview && elevationDrawing(preview, ref.roomId, ref.bearing)) ?? elevationDrawing(committed, ref.roomId, ref.bearing)) : null
  const step = (by: number) => {
    if (!ref || refs.length === 0) return
    const k = refs.findIndex((r) => r.bearing === ref.bearing)
    setElevation({ look: refs[(k + by + refs.length) % refs.length]!.bearing })
  }
  const roomName = roomId ? (labels.get(roomId) ?? 'Room') : ''

  return (
    <section className={pane.full ? 'pane is-full' : 'pane'} data-testid="elevation-pane" aria-label="Elevations">
      <header className="pane-head">
        {rooms.length > 0 && (
          <select className="pane-room" aria-label="Room" value={roomId ?? ''} onChange={(e) => setElevation({ roomId: e.target.value })}>
            {rooms.map((r) => (
              <option key={r.room.id} value={r.room.id}>
                {labels.get(r.room.id)}
              </option>
            ))}
          </select>
        )}
        {ref && (
          <div className="pane-walls">
            <button type="button" className="pane-btn" aria-label="Previous wall" onClick={() => step(-1)} disabled={refs.length < 2}>
              ‹
            </button>
            <span className="pane-title" data-testid="elevation-title" data-title={`${roomName} · ${ref.title}`}>
              {ref.title}
            </span>
            <button type="button" className="pane-btn" aria-label="Next wall" onClick={() => step(1)} disabled={refs.length < 2}>
              ›
            </button>
          </div>
        )}
        <span className="pane-spacer" />
        {drawing && (
          <button type="button" className="pane-btn" aria-label="Fit elevation" onClick={() => setFitTick((t) => t + 1)}>
            Fit
          </button>
        )}
        <button
          type="button"
          className="pane-btn"
          aria-pressed={pane.full}
          aria-label={pane.full ? 'Leave full screen' : 'Full screen'}
          title={pane.full ? 'Back beside the plan' : 'Full screen'}
          onClick={() => setElevation({ full: !pane.full })}
        >
          {pane.full ? (
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M8 3v5H3M12 3v5h5M8 17v-5H3M12 17v-5h5" />
            </svg>
          ) : (
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M3 8V3h5M17 8V3h-5M3 12v5h5M17 12v5h-5" />
            </svg>
          )}
        </button>
        <button type="button" className="pane-btn" aria-label="Close elevations" onClick={() => setElevation({ open: false, full: false })}>
          ×
        </button>
      </header>
      <div className="pane-body">
        {drawing && ref ? (
          <ElevationCanvas drawing={drawing} viewKey={`${ref.roomId}:${ref.bearing}`} fitTick={fitTick} full={pane.full} />
        ) : (
          <p className="pane-empty" data-testid="elevation-empty">
            {rooms.length === 0 ? 'Draw a room to see its elevations' : 'This room has no wall long enough to draw'}
          </p>
        )}
        {overlays}
      </div>
    </section>
  )
}
