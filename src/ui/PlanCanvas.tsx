import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { fitBounds, panByScreen, planToScreen, screenToPlan, visibleBounds, zoomAtScreen } from '../geometry/frames'
import type { Bounds, Camera2D, Viewport } from '../geometry/frames'
import { gridLevel, gridLines, scaleBar } from '../geometry/grid'
import { vec } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import {
  dragCamera,
  isPanKey,
  isTypingTarget,
  panDirection,
  pinchCamera,
  travel,
  wheelZoomFactor,
} from '../input/navigation'
import type { PinchStart } from '../input/navigation'

/** What "Fit" shows while the plan is still empty: a 10 m × 8 m area from the origin. */
const EMPTY_EXTENT: Bounds = { minX: 0, minY: 0, maxX: 10_000, maxY: 8_000 }
/** Key panning speed, screen pixels per second (Shift: × 2.5). */
const KEY_PAN_SPEED = 700
const KEY_ZOOM_STEP = 1.25

type Gesture =
  | { kind: 'drag'; id: number; from: Vec2; cam: Camera2D }
  | { kind: 'pinch'; ids: [number, number]; start: PinchStart }

interface Props {
  /** Plan position under the mouse or hovering Pencil, or null when it leaves. */
  onCursor?: (p: Vec2 | null) => void
}

/**
 * The plan drawing area. Step 1 of M1a: grid, scale bar and moving around (drag, pinch, wheel,
 * WASD, buttons). Tools hook into the same pointer handling from step 2.
 */
export const PlanCanvas = memo(function PlanCanvas({ onCursor }: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [vp, setVp] = useState<Viewport>({ width: 0, height: 0 })
  const [cam, setCam] = useState<Camera2D | null>(null)
  // The refs are the source of truth for event handlers; state only triggers re-rendering.
  const camRef = useRef<Camera2D | null>(null)
  const vpRef = useRef<Viewport>(vp)
  const pointers = useRef(new Map<number, { p: Vec2; type: string }>())
  const gesture = useRef<Gesture | null>(null)

  const setCamera = useCallback((next: Camera2D) => {
    camRef.current = next
    setCam(next)
  }, [])

  const fit = useCallback(() => {
    if (vpRef.current.width > 0) setCamera(fitBounds(EMPTY_EXTENT, vpRef.current))
  }, [setCamera])

  const zoomCentre = useCallback(
    (factor: number) => {
      const c = camRef.current
      const v = vpRef.current
      if (c) setCamera(zoomAtScreen(c, v, vec(v.width / 2, v.height / 2), factor))
    },
    [setCamera],
  )

  // Track the drawing area's size; fit the view the first time it is known.
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const resize = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect
      if (!r || r.width === 0 || r.height === 0) return
      vpRef.current = { width: r.width, height: r.height }
      setVp(vpRef.current)
      if (!camRef.current) fit()
    })
    resize.observe(svg)
    return () => resize.disconnect()
  }, [fit])

  // Wheel: zoom about the cursor; a sideways trackpad swipe pans. Registered by hand because
  // React's wheel listener is passive and could not stop the page from scrolling.
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const c = camRef.current
      if (!c) return
      const r = svg.getBoundingClientRect()
      const s = vec(e.clientX - r.left, e.clientY - r.top)
      if (!e.ctrlKey && e.deltaMode === 0 && Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        setCamera(panByScreen(c, -e.deltaX, -e.deltaY))
      } else {
        setCamera(zoomAtScreen(c, vpRef.current, s, wheelZoomFactor(e.deltaY, e.deltaMode, e.ctrlKey, r.height)))
      }
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [setCamera])

  // Keys: WASD move the view while held (Shift: faster); + / − zoom; F fits.
  useEffect(() => {
    const held = new Set<string>()
    let shift = false
    let frame = 0
    let last = 0
    const tick = (t: number) => {
      const dt = last ? Math.min(0.05, (t - last) / 1000) : 1 / 60
      last = t
      const c = camRef.current
      if (c) setCamera(travel(c, panDirection(held), (shift ? 2.5 : 1) * KEY_PAN_SPEED * dt))
      frame = held.size > 0 ? requestAnimationFrame(tick) : 0
      if (!frame) last = 0
    }
    const onDown = (e: KeyboardEvent) => {
      shift = e.shiftKey
      if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      if (isPanKey(e.code)) {
        e.preventDefault()
        held.add(e.code)
        if (!frame) frame = requestAnimationFrame(tick)
      } else if (e.code === 'Equal' || e.code === 'NumpadAdd') {
        zoomCentre(KEY_ZOOM_STEP)
      } else if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
        zoomCentre(1 / KEY_ZOOM_STEP)
      } else if (e.code === 'KeyF' && !e.repeat) {
        fit()
      }
    }
    const onUp = (e: KeyboardEvent) => {
      shift = e.shiftKey
      held.delete(e.code)
    }
    const onBlur = () => held.clear()
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', onBlur)
      cancelAnimationFrame(frame)
    }
  }, [fit, setCamera, zoomCentre])

  function local(e: { clientX: number; clientY: number }): Vec2 {
    const r = svgRef.current!.getBoundingClientRect()
    return vec(e.clientX - r.left, e.clientY - r.top)
  }

  function onPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return // right button: kept free
    e.preventDefault()
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // The pointer is already gone (or synthetic, in tests): nothing to capture.
    }
    const c = camRef.current
    if (!c) return
    const p = local(e)
    pointers.current.set(e.pointerId, { p, type: e.pointerType })
    const touches = [...pointers.current].filter(([, v]) => v.type === 'touch')
    const [first, second] = touches
    if (e.pointerType === 'touch' && first && second) {
      // A second finger turns any one-finger drag into a pinch.
      gesture.current = { kind: 'pinch', ids: [first[0], second[0]], start: { cam: c, a: first[1].p, b: second[1].p } }
    } else if (!gesture.current) {
      gesture.current = { kind: 'drag', id: e.pointerId, from: p, cam: c }
    }
  }

  function onPointerMove(e: ReactPointerEvent<SVGSVGElement>) {
    const p = local(e)
    const c = camRef.current
    if (c && e.pointerType !== 'touch') onCursor?.(screenToPlan(p, c, vpRef.current))
    const entry = pointers.current.get(e.pointerId)
    const g = gesture.current
    if (!entry || !g) return
    entry.p = p
    if (g.kind === 'drag' && g.id === e.pointerId) {
      setCamera(dragCamera(g.cam, g.from, p))
    } else if (g.kind === 'pinch' && g.ids.includes(e.pointerId)) {
      const a = pointers.current.get(g.ids[0])?.p
      const b = pointers.current.get(g.ids[1])?.p
      if (a && b) setCamera(pinchCamera(g.start, a, b, vpRef.current))
    }
  }

  function onPointerEnd(e: ReactPointerEvent<SVGSVGElement>) {
    pointers.current.delete(e.pointerId)
    const g = gesture.current
    if (g?.kind === 'pinch' && g.ids.includes(e.pointerId)) {
      // One finger lifted: carry on as a drag with the finger that is still down.
      const rest = [...pointers.current].find(([, v]) => v.type === 'touch')
      const c = camRef.current
      gesture.current = rest && c ? { kind: 'drag', id: rest[0], from: rest[1].p, cam: c } : null
    } else if (g?.kind === 'drag' && g.id === e.pointerId) {
      gesture.current = null
    }
  }

  const drawing = useMemo(() => {
    if (!cam || vp.width === 0) return null
    const level = gridLevel(cam.zoom)
    const seen = visibleBounds(cam, vp)
    const toPath = (step: number, skip: number | null) => {
      const { xs, ys } = gridLines(seen, step)
      let d = ''
      for (const x of xs) {
        if (skip && Math.abs(x % skip) < 1e-6) continue
        const sx = Math.round(planToScreen(vec(x, 0), cam, vp).x) + 0.5
        d += `M${sx} 0V${vp.height}`
      }
      for (const y of ys) {
        if (skip && Math.abs(y % skip) < 1e-6) continue
        const sy = Math.round(planToScreen(vec(0, y), cam, vp).y) + 0.5
        d += `M0 ${sy}H${vp.width}`
      }
      return d
    }
    return {
      minor: toPath(level.minor, level.major),
      minorAlpha: level.minorAlpha,
      major: toPath(level.major, null),
      origin: planToScreen(vec(0, 0), cam, vp),
      bar: scaleBar(cam.zoom),
    }
  }, [cam, vp])

  const barX = 16
  const barY = vp.height - 18

  return (
    <div className="plan">
      <svg
        ref={svgRef}
        className="plan-svg"
        data-testid="plan"
        data-zoom={cam?.zoom}
        data-cx={cam?.cx}
        data-cy={cam?.cy}
        role="application"
        aria-label="Floor plan. Drag or use W A S D to move, wheel or pinch to zoom."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onPointerLeave={(e) => e.pointerType !== 'touch' && onCursor?.(null)}
      >
        {drawing && (
          <>
            <path className="grid-minor" d={drawing.minor} style={{ opacity: drawing.minorAlpha }} />
            <path className="grid-major" d={drawing.major} />
            <path
              className="origin"
              d={`M${drawing.origin.x - 8} ${drawing.origin.y}h16M${drawing.origin.x} ${drawing.origin.y - 8}v16`}
            />
            <g className="scale-bar" data-testid="scale-bar">
              <rect x={barX - 6} y={barY - 26} width={drawing.bar.px + 12} height={34} rx={4} className="scale-bg" />
              <path d={`M${barX} ${barY - 6}V${barY}H${barX + drawing.bar.px}V${barY - 6}`} className="scale-line" />
              <text x={barX} y={barY - 11} className="scale-text">
                {drawing.bar.label}
              </text>
            </g>
          </>
        )}
      </svg>
      <div className="zoom-controls">
        <button type="button" aria-label="Zoom in" onClick={() => zoomCentre(KEY_ZOOM_STEP)}>
          +
        </button>
        <button type="button" aria-label="Zoom out" onClick={() => zoomCentre(1 / KEY_ZOOM_STEP)}>
          −
        </button>
        <button type="button" aria-label="Fit to plan" onClick={fit}>
          Fit
        </button>
      </div>
    </div>
  )
})
