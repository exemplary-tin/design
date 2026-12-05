import { useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'

/**
 * M0 placeholder: confirms the site loads on each device and checks how mouse, finger and
 * Apple Pencil input arrive, which the M1 drawing tools depend on. Replaced by the editor in M1a.
 */

type InputKind = 'mouse' | 'touch' | 'pen'

interface Stroke {
  kind: InputKind
  points: [number, number][]
}

interface Reading {
  kind: InputKind
  pressure: number
  tiltX: number
  tiltY: number
}

const KIND_LABEL: Record<InputKind, string> = { mouse: 'Mouse', touch: 'Finger', pen: 'Pencil / pen' }

const MILESTONES: [string, string][] = [
  ['M0', 'Setup: this page, live on every push'],
  ['M1a', 'Drawing walls: canvas, wall tool, clean corners, save and open, select and move'],
  ['M1b', 'Rooms and areas, doors and windows, tracing over a floor-plan image'],
  ['M2', 'Furniture: a study catalogue, placed and rotated on the plan'],
  ['M3', 'Interior elevations and sections, live beside the plan'],
  ['M4', 'Realistic 3D with orbit and walk modes'],
  ['M5', 'Reflected ceiling plan and site plan'],
  ['M6', 'Export, print at scale, iPad polish'],
]

function toKind(pointerType: string): InputKind {
  return pointerType === 'pen' || pointerType === 'touch' ? pointerType : 'mouse'
}

function formatBuildTime(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

export function App() {
  const [strokes, setStrokes] = useState<Stroke[]>([])
  const [seen, setSeen] = useState<Record<InputKind, boolean>>({ mouse: false, touch: false, pen: false })
  const [reading, setReading] = useState<Reading | null>(null)
  const active = useRef(new Map<number, number>()) // pointerId → index in strokes

  function localPoint(e: ReactPointerEvent<SVGSVGElement>): [number, number] {
    const r = e.currentTarget.getBoundingClientRect()
    return [Math.round(e.clientX - r.left), Math.round(e.clientY - r.top)]
  }

  function read(e: ReactPointerEvent<SVGSVGElement>) {
    setReading({ kind: toKind(e.pointerType), pressure: e.pressure, tiltX: e.tiltX, tiltY: e.tiltY })
  }

  function onDown(e: ReactPointerEvent<SVGSVGElement>) {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const kind = toKind(e.pointerType)
    const p = localPoint(e)
    setSeen((s) => (s[kind] ? s : { ...s, [kind]: true }))
    read(e)
    setStrokes((prev) => {
      active.current.set(e.pointerId, prev.length)
      return [...prev, { kind, points: [p] }]
    })
  }

  function onMove(e: ReactPointerEvent<SVGSVGElement>) {
    const index = active.current.get(e.pointerId)
    if (e.pointerType === 'pen' || index !== undefined) read(e) // Pencil hover reports too
    if (index === undefined) return
    const p = localPoint(e)
    setStrokes((prev) => prev.map((s, i) => (i === index ? { ...s, points: [...s.points, p] } : s)))
  }

  function onUp(e: ReactPointerEvent<SVGSVGElement>) {
    active.current.delete(e.pointerId)
  }

  return (
    <main className="page">
      <header className="head">
        <h1>Design</h1>
        <p className="lede">
          An interior design tool where the floor plan comes first. This is the setup check (M0): there is
          nothing to design yet.
        </p>
        <p className="build">
          Build <code>{__BUILD_SHA__}</code> · {formatBuildTime(__BUILD_TIME__)}
        </p>
      </header>

      <section aria-labelledby="input-title">
        <h2 id="input-title">Input check</h2>
        <p>
          Draw in the box with a mouse, a finger and the Apple Pencil. Each kind of input draws in its own
          colour, so we can confirm the iPad reports the Pencil as a pen.
        </p>
        <ul className="legend">
          {(Object.keys(KIND_LABEL) as InputKind[]).map((k) => (
            <li key={k} className={seen[k] ? 'is-seen' : undefined}>
              <span className={`swatch swatch-${k}`} aria-hidden="true" />
              {KIND_LABEL[k]}
              <span className="tick">{seen[k] ? 'seen' : 'not yet'}</span>
            </li>
          ))}
        </ul>
        <div className="pad">
          <svg
            className="pad-svg"
            role="img"
            aria-label="Drawing area for testing input"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          >
            <defs>
              <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
                <path d="M40 0H0V40" fill="none" className="grid-line" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#grid)" />
            {strokes.map((s, i) => (
              <polyline
                key={i}
                className={`stroke stroke-${s.kind}`}
                points={s.points.map((p) => p.join(',')).join(' ')}
              />
            ))}
          </svg>
        </div>
        <div className="pad-foot">
          <p className="reading" aria-live="polite">
            {reading
              ? `Last input: ${KIND_LABEL[reading.kind]} · pressure ${reading.pressure.toFixed(2)}` +
                (reading.kind === 'pen' ? ` · tilt ${reading.tiltX}° / ${reading.tiltY}°` : '')
              : 'No input yet.'}
          </p>
          <button type="button" onClick={() => setStrokes([])} disabled={strokes.length === 0}>
            Clear
          </button>
        </div>
      </section>

      <section aria-labelledby="road-title">
        <h2 id="road-title">What comes next</h2>
        <ol className="road">
          {MILESTONES.map(([id, text], i) => (
            <li key={id} className={i === 0 ? 'is-now' : undefined}>
              <span className="road-id">{id}</span>
              <span>{text}</span>
              {i === 0 && <span className="road-now">now</span>}
            </li>
          ))}
        </ol>
      </section>
    </main>
  )
}
