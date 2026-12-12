import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { fitBounds, panByScreen, screenToPlan, zoomAtScreen } from '../geometry/frames'
import type { Camera2D, Viewport } from '../geometry/frames'
import { vec } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import { dragCamera, pinchCamera, wheelZoomFactor } from '../input/navigation'
import type { PinchStart } from '../input/navigation'
import { useEditor } from '../store/editor'
import { switchTool } from '../tools'
import type { ElevationDrawing } from '../views/elevation'
import { elevationStackAt, pickFromStack } from '../views/hit'
import { ElevationLayers } from './ElevationLayers'

/** Room around a fitted elevation, screen pixels. */
const FIT_MARGIN = 40
/** A press that moves less than this is a tap, pixels. */
const TAP_SLOP = 6

type Gesture = { kind: 'drag'; id: number; from: Vec2; cam: Camera2D; moved: boolean } | { kind: 'pinch'; ids: [number, number]; start: PinchStart }

interface Props {
  drawing: ElevationDrawing
  /** What the drawing shows (`${roomId}:${bearing}`): a new one is fitted. */
  viewKey: string
  /** Changes when the pane asks for a fit (its Fit button, full screen on or off). */
  fitTick: number
}

/**
 * An elevation on screen, with its own camera: any drag pans (mouse, Pencil or finger), two fingers
 * pinch, the wheel zooms; a tap picks what is under it (D-081, choice 5). It has no keys of its own:
 * the keyboard stays the plan's.
 */
export function ElevationCanvas({ drawing, viewKey, fitTick }: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [vp, setVp] = useState<Viewport>({ width: 0, height: 0 })
  const [cam, setCam] = useState<Camera2D | null>(null)
  const committed = useEditor((s) => s.project)
  const selection = useEditor((s) => s.selection)
  const camRef = useRef<Camera2D | null>(null)
  const vpRef = useRef<Viewport>(vp)
  const drawingRef = useRef(drawing)
  drawingRef.current = drawing
  // Fitted and not moved since: a new size fits again (otherwise the middle stays where it was).
  const fitted = useRef(false)
  const pointers = useRef(new Map<number, { p: Vec2; type: string }>())
  const gesture = useRef<Gesture | null>(null)

  const setCamera = useCallback((next: Camera2D, fit = false) => {
    camRef.current = next
    fitted.current = fit
    setCam(next)
  }, [])

  const fit = useCallback(() => {
    if (vpRef.current.width > 0) setCamera(fitBounds(drawingRef.current.bounds, vpRef.current, FIT_MARGIN), true)
  }, [setCamera])

  const syncViewport = useCallback(() => {
    const svg = svgRef.current
    if (!svg) return
    const r = svg.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) return
    if (r.width === vpRef.current.width && r.height === vpRef.current.height) return
    vpRef.current = { width: r.width, height: r.height }
    flushSync(() => {
      setVp(vpRef.current)
      if (!camRef.current || fitted.current) fit()
    })
  }, [fit])

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const resize = new ResizeObserver(syncViewport)
    resize.observe(svg)
    return () => resize.disconnect()
  }, [syncViewport])

  // A different wall, or the pane asks: show all of it.
  useEffect(() => {
    fit()
  }, [viewKey, fitTick, fit])

  // Wheel: zoom about the cursor; a sideways trackpad swipe pans (as in the plan).
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const c = camRef.current
      if (!c) return
      const r = svg.getBoundingClientRect()
      const s = vec(e.clientX - r.left, e.clientY - r.top)
      if (!e.ctrlKey && e.deltaMode === 0 && Math.abs(e.deltaX) > Math.abs(e.deltaY)) setCamera(panByScreen(c, -e.deltaX, -e.deltaY))
      else setCamera(zoomAtScreen(c, vpRef.current, s, wheelZoomFactor(e.deltaY, e.deltaMode, e.ctrlKey, r.height)))
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [setCamera])

  function local(e: { clientX: number; clientY: number }): Vec2 {
    const r = svgRef.current!.getBoundingClientRect()
    return vec(e.clientX - r.left, e.clientY - r.top)
  }

  /** Pick what is under a tap; tap again for what is behind it (D-052). */
  function tap(screen: Vec2) {
    const c = camRef.current
    if (!c) return
    const s = useEditor.getState()
    const stack = elevationStackAt(drawingRef.current, screenToPlan(screen, c, vpRef.current), s.project)
    const id = pickFromStack(stack, s.selection)
    if (!id) {
      if (s.selection.length > 0) s.select([])
      return
    }
    // The Properties panel opens in Select, and in Furniture for a piece (choice 6).
    if (s.tool !== 'select' && !(s.tool === 'furniture' && s.project.furniture[id])) switchTool('select')
    const now = useEditor.getState()
    if (now.tool === 'furniture' && now.hand) now.setHand(null)
    now.select([id])
  }

  function onPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return
    e.preventDefault()
    syncViewport()
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // The pointer is already gone (or synthetic, in tests).
    }
    const c = camRef.current
    if (!c) return
    const p = local(e)
    pointers.current.set(e.pointerId, { p, type: e.pointerType })
    const touches = [...pointers.current].filter(([, v]) => v.type === 'touch')
    const [first, second] = touches
    if (e.pointerType === 'touch' && first && second) {
      gesture.current = { kind: 'pinch', ids: [first[0], second[0]], start: { cam: c, a: first[1].p, b: second[1].p } }
      return
    }
    if (!gesture.current) gesture.current = { kind: 'drag', id: e.pointerId, from: p, cam: c, moved: false }
  }

  function onPointerMove(e: ReactPointerEvent<SVGSVGElement>) {
    const entry = pointers.current.get(e.pointerId)
    const g = gesture.current
    if (!entry || !g) return
    const p = local(e)
    entry.p = p
    if (g.kind === 'drag' && g.id === e.pointerId) {
      if (!g.moved && Math.hypot(p.x - g.from.x, p.y - g.from.y) <= TAP_SLOP) return
      g.moved = true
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
    const c = camRef.current
    if (g?.kind === 'pinch' && g.ids.includes(e.pointerId)) {
      // One finger lifted: carry on as a drag with the other.
      const rest = [...pointers.current].find(([, v]) => v.type === 'touch')
      gesture.current = rest && c ? { kind: 'drag', id: rest[0], from: rest[1].p, cam: c, moved: true } : null
    } else if (g?.kind === 'drag' && g.id === e.pointerId) {
      gesture.current = null
      if (!g.moved && e.type !== 'pointercancel') tap(local(e))
    }
  }

  return (
    <svg
      ref={svgRef}
      className="elevation-svg"
      data-testid="elevation"
      data-zoom={cam?.zoom}
      data-cx={cam?.cx}
      data-cy={cam?.cy}
      data-vh={vp.height}
      data-view={viewKey}
      role="img"
      aria-label={`Elevation: ${drawing.ref.title}. Drag to move, wheel or pinch to zoom, tap to select.`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
    >
      {cam && vp.width > 0 && <ElevationLayers drawing={drawing} cam={cam} vp={vp} project={committed} selection={selection} />}
    </svg>
  )
}
