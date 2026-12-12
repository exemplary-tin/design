import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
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
import type { Project } from '../model/types'
import { useEditor } from '../store/editor'
import { tools } from '../tools'
import type { ToolPointer } from '../tools/types'
import { apply, imageToPlan } from '../geometry/affine'
import { PlanLayers, UnderlayLayer } from './PlanLayers'
import { TextNoteInput } from './TextNoteInput'
import { registerVisibleArea } from './viewport'

/** What "Fit" shows while the plan is empty: a 10 m × 8 m area from the origin. */
const EMPTY_EXTENT: Bounds = { minX: 0, minY: 0, maxX: 10_000, maxY: 8_000 }
/** Key panning speed, screen pixels per second (Shift: × 2.5). */
const KEY_PAN_SPEED = 700
const KEY_ZOOM_STEP = 1.25

type Gesture =
  | { kind: 'drag'; id: number; from: Vec2; cam: Camera2D; moved: boolean }
  | { kind: 'pinch'; ids: [number, number]; start: PinchStart }
  | { kind: 'tool'; id: number }

interface Props {
  /** Plan position under the mouse or hovering Pencil, or null when it leaves. */
  onCursor?: (p: Vec2 | null) => void
}

function planExtent(p: Project): Bounds | null {
  const pts: Vec2[] = Object.values(p.nodes).map((n) => ({ x: n.x, y: n.y }))
  if (pts.length === 0 && p.underlay) {
    // Nothing drawn yet: fit the plan image instead.
    const m = imageToPlan(p.underlay)
    const { pxWidth: w, pxHeight: h } = p.underlay
    for (const c of [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }]) pts.push(apply(m, c))
  }
  if (pts.length === 0) return null
  const xs = pts.map((n) => n.x)
  const ys = pts.map((n) => n.y)
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) }
}

/**
 * The plan drawing area: moving around (drag, pinch, wheel, WASD, buttons) and handing presses to the
 * active tool. Fingers and Pencil (D-009): a second finger turns any press into a pinch; once a Pencil
 * has been used, fingers only pan and select while the Pencil draws.
 */
export const PlanCanvas = memo(function PlanCanvas({ onCursor }: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [vp, setVp] = useState<Viewport>({ width: 0, height: 0 })
  const [cam, setCam] = useState<Camera2D | null>(null)
  const toolId = useEditor((s) => s.tool)
  const layers = useEditor((s) => s.project.view.layers)
  const underlay = useEditor((s) => (s.preview ?? s.project).underlay)
  const textAt = useEditor((s) => (s.ghost?.kind === 'text' ? s.ghost.at : null))
  const hoverKind = useEditor((s) => s.hover?.kind ?? null)
  // The refs are the source of truth for event handlers; state only triggers re-rendering.
  const camRef = useRef<Camera2D | null>(null)
  const vpRef = useRef<Viewport>(vp)
  const pointers = useRef(new Map<number, { p: Vec2; type: string }>())
  const gesture = useRef<Gesture | null>(null)
  const spaceHeld = useRef(false)

  const setCamera = useCallback((next: Camera2D) => {
    camRef.current = next
    setCam(next)
  }, [])

  useEffect(() => {
    registerVisibleArea(() => (camRef.current && vpRef.current.width > 0 ? visibleBounds(camRef.current, vpRef.current) : null))
    return () => registerVisibleArea(() => null)
  }, [])

  const fit = useCallback(() => {
    if (vpRef.current.width > 0) setCamera(fitBounds(planExtent(useEditor.getState().project) ?? EMPTY_EXTENT, vpRef.current, 64))
  }, [setCamera])

  const zoomCentre = useCallback(
    (factor: number) => {
      const c = camRef.current
      const v = vpRef.current
      if (c) setCamera(zoomAtScreen(c, v, vec(v.width / 2, v.height / 2), factor))
    },
    [setCamera],
  )

  // The elevation pane opening, closing or being resized: the plan keeps its middle in the middle.
  const paneOpen = useEditor((s) => s.elevation.open)
  const paneShare = useEditor((s) => s.elevation.share)
  const keepCentre = useRef(false)
  useLayoutEffect(() => {
    keepCentre.current = true
    let frame = requestAnimationFrame(() => (frame = requestAnimationFrame(() => (keepCentre.current = false))))
    return () => cancelAnimationFrame(frame)
  }, [paneOpen, paneShare])

  // Track the drawing area's size and place. When it changes (a settings bar appears, the iPad
  // rotates), the camera shifts so the drawing stays exactly where it was on screen — or, when the
  // elevation pane changed it, so its middle stays in the middle. The first time, the view is fitted.
  // Also called before handling a press, in case layout changed a moment ago.
  const rectRef = useRef<{ left: number; top: number; width: number; height: number } | null>(null)
  const syncViewport = useCallback(() => {
    const svg = svgRef.current
    if (!svg) return
    const r = svg.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) return
    const prev = rectRef.current
    if (prev && prev.left === r.left && prev.top === r.top && prev.width === r.width && prev.height === r.height) return
    rectRef.current = { left: r.left, top: r.top, width: r.width, height: r.height }
    vpRef.current = { width: r.width, height: r.height }
    // Render the new size and the shifted camera together, before the browser paints: no one-frame jump.
    flushSync(() => {
      setVp(vpRef.current)
      const c = camRef.current
      if (!c) {
        fit()
      } else if (keepCentre.current) {
        keepCentre.current = false
      } else if (prev) {
        setCamera({
          cx: c.cx + (r.left - prev.left + (r.width - prev.width) / 2) / c.zoom,
          cy: c.cy + (prev.top - r.top + (prev.height - r.height) / 2) / c.zoom,
          zoom: c.zoom,
        })
      }
    })
  }, [fit, setCamera])

  // A different drawing was loaded (opened, restored, new): show all of it.
  const fitRequest = useEditor((s) => s.fitRequest)
  useEffect(() => {
    if (fitRequest > 0) fit()
  }, [fitRequest, fit])

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const resize = new ResizeObserver(syncViewport)
    resize.observe(svg)
    window.addEventListener('resize', syncViewport)
    return () => {
      resize.disconnect()
      window.removeEventListener('resize', syncViewport)
    }
  }, [syncViewport])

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

  // Keys: the active tool first (lengths, Enter, Esc, Delete…), then moving around:
  // WASD while held (Shift: faster), + / − zoom, F fits. Space held: drag pans. Alt held: snapping off.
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
      if (e.key === 'Alt') {
        e.preventDefault()
        useEditor.getState().setSnapSuspended(true)
        return
      }
      if (isTypingTarget(e.target)) return
      if (e.code === 'Space') {
        spaceHeld.current = true
        e.preventDefault()
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (tools[useEditor.getState().tool].key(e)) {
        e.preventDefault()
        return
      }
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
      if (e.code === 'Space') spaceHeld.current = false
      if (e.key === 'Alt') {
        e.preventDefault()
        useEditor.getState().setSnapSuspended(false)
      }
    }
    const onBlur = () => {
      held.clear()
      spaceHeld.current = false
      useEditor.getState().setSnapSuspended(false)
    }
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

  function toolPointer(e: ReactPointerEvent<SVGSVGElement>, screen: Vec2, c: Camera2D): ToolPointer {
    useEditor.getState().setSnapSuspended(e.altKey)
    const type = e.pointerType === 'pen' || e.pointerType === 'touch' ? e.pointerType : 'mouse'
    return { plan: screenToPlan(screen, c, vpRef.current), screen, type, zoom: c.zoom, time: e.timeStamp, shift: e.shiftKey }
  }

  const tool = () => tools[useEditor.getState().tool]

  function onPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return // right button: kept free
    e.preventDefault()
    syncViewport()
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
      // A second finger turns whatever the first one started into a pinch.
      if (gesture.current?.kind === 'tool') tool().cancel()
      gesture.current = { kind: 'pinch', ids: [first[0], second[0]], start: { cam: c, a: first[1].p, b: second[1].p } }
      return
    }
    if (gesture.current) return
    const s = useEditor.getState()
    const panOnly =
      (e.pointerType === 'mouse' && (e.button === 1 || spaceHeld.current)) ||
      (e.pointerType === 'touch' && s.penSeen && s.tool !== 'select' && s.tool !== 'furniture' && s.tool !== 'move-image')
    if (!panOnly && tool().down(toolPointer(e, p, c))) gesture.current = { kind: 'tool', id: e.pointerId }
    else gesture.current = { kind: 'drag', id: e.pointerId, from: p, cam: c, moved: false }
  }

  function onPointerMove(e: ReactPointerEvent<SVGSVGElement>) {
    const p = local(e)
    const c = camRef.current
    if (!c) return
    if (e.pointerType !== 'touch') onCursor?.(screenToPlan(p, c, vpRef.current))
    const entry = pointers.current.get(e.pointerId)
    if (!entry) {
      if (e.pointerType !== 'touch') tool().hover(toolPointer(e, p, c)) // mouse or hovering Pencil
      return
    }
    entry.p = p
    const g = gesture.current
    if (!g) return
    if (g.kind === 'tool' && g.id === e.pointerId) {
      tool().move(toolPointer(e, p, c))
    } else if (g.kind === 'drag' && g.id === e.pointerId) {
      if (Math.hypot(p.x - g.from.x, p.y - g.from.y) > 6) g.moved = true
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
    if (g?.kind === 'tool' && g.id === e.pointerId) {
      if (e.type === 'pointercancel' || !c) tool().cancel()
      else tool().up(toolPointer(e, local(e), c))
      gesture.current = null
    } else if (g?.kind === 'pinch' && g.ids.includes(e.pointerId)) {
      // One finger lifted: carry on as a drag with the finger that is still down.
      const rest = [...pointers.current].find(([, v]) => v.type === 'touch')
      gesture.current = rest && c ? { kind: 'drag', id: rest[0], from: rest[1].p, cam: c, moved: true } : null
    } else if (g?.kind === 'drag' && g.id === e.pointerId) {
      gesture.current = null
      // A press that only panned but never moved is a tap (e.g. a finger tap on empty paper).
      if (!g.moved && c && e.type !== 'pointercancel') tool().tap?.(toolPointer(e, local(e), c))
    }
  }

  function onPointerLeave(e: ReactPointerEvent<SVGSVGElement>) {
    if (e.pointerType === 'touch' || pointers.current.has(e.pointerId)) return
    onCursor?.(null)
    tool().leave()
  }

  const grid = useMemo(() => {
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
        className={`plan-svg tool-${toolId}${hoverKind ? ` over-${hoverKind}` : ''}`}
        data-testid="plan"
        data-zoom={cam?.zoom}
        data-cx={cam?.cx}
        data-cy={cam?.cy}
        data-vh={vp.height}
        role="application"
        aria-label="Floor plan. Drag or use W A S D to move, wheel or pinch to zoom."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onPointerLeave={onPointerLeave}
      >
        {grid && cam && (
          <>
            {underlay && layers.image.visible && <UnderlayLayer cam={cam} vp={vp} underlay={underlay} />}
            {layers.grid.visible && <path className="grid-minor" data-testid="grid" d={grid.minor} style={{ opacity: grid.minorAlpha }} />}
            {layers.grid.visible && <path className="grid-major" d={grid.major} />}
            <path
              className="origin"
              d={`M${grid.origin.x - 8} ${grid.origin.y}h16M${grid.origin.x} ${grid.origin.y - 8}v16`}
            />
            <PlanLayers cam={cam} vp={vp} />
            <g className="scale-bar" data-testid="scale-bar">
              <rect x={barX - 6} y={barY - 26} width={grid.bar.px + 12} height={34} rx={4} className="scale-bg" />
              <path d={`M${barX} ${barY - 6}V${barY}H${barX + grid.bar.px}V${barY - 6}`} className="scale-line" />
              <text x={barX} y={barY - 11} className="scale-text">
                {grid.bar.label}
              </text>
            </g>
          </>
        )}
      </svg>
      {textAt && cam && <TextNoteInput x={planToScreen(textAt, cam, vp).x} y={planToScreen(textAt, cam, vp).y} />}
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
