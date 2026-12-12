import { produce } from 'immer'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { isShown } from '../commands/layers'
import { fitBoundsPadded, panByScreen, screenToPlan, zoomAtScreen } from '../geometry/frames'
import type { Camera2D, Viewport } from '../geometry/frames'
import { vec } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import { dragCamera, pinchCamera, wheelZoomFactor } from '../input/navigation'
import type { PinchStart } from '../input/navigation'
import type { Id, Project } from '../model/types'
import { snapActive, useEditor } from '../store/editor'
import { switchTool } from '../tools'
import { dimsMargin } from '../views/dims'
import { draggable, elevationMove } from '../views/drag'
import type { ElevationMove } from '../views/drag'
import type { ElevationDrawing } from '../views/elevation'
import { elevationStackAt, pickFromStack } from '../views/hit'
import { ElevationLayers } from './ElevationLayers'

/** Room around a fitted elevation, screen pixels. */
const FIT_MARGIN = 40
/** Space kept between the drawing's dimensions and the edge, screen pixels. */
const DIMS_GAP = 16
/** Less space than this beside the Properties panel, pixels: the fit ignores the panel. */
const MIN_BESIDE = 240
/** A press that moves less than this is a tap, pixels. */
const TAP_SLOP = 6

/** A press on something that can be dragged (D-096): what, which ways, and the drawing it was pressed in. */
interface Press {
  id: Id
  base: Project
  drawing: ElevationDrawing
  /** Where it was pressed, in view space. */
  at: Vec2
  move: ElevationMove | null
}

type Gesture = { kind: 'drag'; id: number; from: Vec2; cam: Camera2D; moved: boolean; press: Press | null } | { kind: 'pinch'; ids: [number, number]; start: PinchStart }

interface Props {
  drawing: ElevationDrawing
  /** What the drawing shows (`${roomId}:${bearing}`): a new one is fitted. */
  viewKey: string
  /** Changes when the pane asks for a fit (its Fit button, full screen on or off). */
  fitTick: number
  /** Full screen: the Properties panel opens over the drawing, and a fit leaves room for it (D-098). */
  full: boolean
}

/** What a press at `at` (view space) takes hold of: the selected thing if it is there, else the topmost. */
function targetAt(d: ElevationDrawing, at: Vec2): Id | null {
  const s = useEditor.getState()
  let stack = elevationStackAt(d, at, s.project)
  if (s.tool === 'furniture') stack = stack.filter((id) => s.project.furniture[id])
  const chosen = s.selection.length === 1 && stack.includes(s.selection[0]!) ? s.selection[0]! : (stack[0] ?? null)
  return chosen && draggable(s.project, chosen, s.tool) ? chosen : null
}

/**
 * An elevation on screen, with its own camera. In Select (and in Furniture, for pieces) a drag on a
 * piece, door or window moves it (D-096); any other drag pans (mouse, Pencil or finger), two fingers
 * pinch, the wheel zooms; a tap picks what is under it (D-081, choice 5). It has no keys of its own:
 * the keyboard stays the plan's.
 */
export function ElevationCanvas({ drawing, viewKey, fitTick, full }: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [vp, setVp] = useState<Viewport>({ width: 0, height: 0 })
  const [cam, setCam] = useState<Camera2D | null>(null)
  const [guide, setGuide] = useState<number | null>(null)
  const [movable, setMovable] = useState(false)
  const committed = useEditor((s) => s.project)
  const selection = useEditor((s) => s.selection)
  const camRef = useRef<Camera2D | null>(null)
  const vpRef = useRef<Viewport>(vp)
  const drawingRef = useRef(drawing)
  drawingRef.current = drawing
  // Fitted and not moved since: a new size fits again (otherwise the middle stays where it was).
  const fitted = useRef(false)
  // How much of the drawing's right side the Properties panel covers in full screen, pixels.
  const panel = useRef(0)
  const pointers = useRef(new Map<number, { p: Vec2; type: string }>())
  const gesture = useRef<Gesture | null>(null)

  const setCamera = useCallback((next: Camera2D, fit = false) => {
    camRef.current = next
    fitted.current = fit
    setCam(next)
  }, [])

  const fit = useCallback(() => {
    const v = vpRef.current
    if (v.width <= 0) return
    const p = useEditor.getState().project
    const pad = { left: FIT_MARGIN, right: FIT_MARGIN, top: FIT_MARGIN, bottom: FIT_MARGIN }
    // Room for the dimensions below and left of the drawing, and for furniture heights on the right.
    if (isShown(p, 'dimensions')) {
      const m = dimsMargin(p.view.furnitureHeights)
      pad.left = Math.max(pad.left, m.left + DIMS_GAP)
      pad.bottom = Math.max(pad.bottom, m.bottom + DIMS_GAP)
      if (m.right > 0) pad.right = Math.max(pad.right, m.right + DIMS_GAP)
    }
    // Beside the Properties panel, when there is room for the drawing there (D-098).
    if (panel.current > 0 && v.width - panel.current - pad.left >= MIN_BESIDE) pad.right = Math.max(pad.right, panel.current + DIMS_GAP)
    setCamera(fitBoundsPadded(drawingRef.current.bounds, v, pad), true)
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

  // Dimensions shown or hidden: a fitted drawing fits again with room for them (or without).
  const dimsKey = `${isShown(committed, 'dimensions')}:${committed.view.furnitureHeights}`
  useEffect(() => {
    if (fitted.current) fit()
  }, [dimsKey, fit])

  // The Properties panel opened, closed or changed size over the drawing in full screen: a drawing still
  // as it was fitted fits again beside it; once zoomed or moved it is left alone (D-104).
  useLayoutEffect(() => {
    const svg = svgRef.current
    const props = full && svg ? svg.closest('.pane')?.querySelector('.props') : null
    const covered = props && svg ? Math.max(0, Math.round(svg.getBoundingClientRect().right - props.getBoundingClientRect().left)) : 0
    if (covered === panel.current) return
    panel.current = covered
    if (fitted.current) fit()
  })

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

  const toView = (screen: Vec2): Vec2 | null => (camRef.current ? screenToPlan(screen, camRef.current, vpRef.current) : null)

  /** Pick what is under a tap; tap again for what is behind it (D-052). */
  function tap(screen: Vec2) {
    const at = toView(screen)
    if (!at) return
    const s = useEditor.getState()
    const stack = elevationStackAt(drawingRef.current, at, s.project)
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

  /** A press that may become a drag of the thing under it (null: a drag there pans). */
  function pressAt(e: ReactPointerEvent<SVGSVGElement>, screen: Vec2): Press | null {
    const s = useEditor.getState()
    if (e.pointerType === 'pen') s.notePen()
    // The middle button pans; once a Pencil is in use, fingers only pan and select (as in the plan).
    if ((e.pointerType === 'mouse' && e.button !== 0) || (e.pointerType === 'touch' && s.penSeen)) return null
    const at = toView(screen)
    const id = at && targetAt(drawingRef.current, at)
    return at && id ? { id, base: s.project, drawing: drawingRef.current, at, move: null } : null
  }

  /** The dragged thing follows the pointer: the change shown live in both views, not yet committed. */
  function follow(press: Press, screen: Vec2, alt: boolean) {
    const c = camRef.current
    const to = toView(screen)
    if (!c || !to) return
    const s = useEditor.getState()
    s.setSnapSuspended(alt)
    press.move = elevationMove(press.base, press.drawing, press.id, press.at, to, snapActive(useEditor.getState()), c.zoom)
    s.setPreview(press.move ? produce(press.base, press.move.recipe) : null)
    setGuide(press.move?.guide ?? null)
  }

  function dropPress() {
    useEditor.getState().setPreview(null)
    setGuide(null)
  }

  /** The mouse over something that can be dragged shows the move cursor. */
  function hover(screen: Vec2) {
    const at = toView(screen)
    const can = !!at && targetAt(drawingRef.current, at) !== null
    if (can !== movable) setMovable(can)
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
      // A second finger turns a drag into a pinch: a piece being moved goes back.
      const g = gesture.current
      if (g?.kind === 'drag' && g.press && g.moved) dropPress()
      gesture.current = { kind: 'pinch', ids: [first[0], second[0]], start: { cam: c, a: first[1].p, b: second[1].p } }
      return
    }
    if (!gesture.current) gesture.current = { kind: 'drag', id: e.pointerId, from: p, cam: c, moved: false, press: pressAt(e, p) }
  }

  function onPointerMove(e: ReactPointerEvent<SVGSVGElement>) {
    const p = local(e)
    const entry = pointers.current.get(e.pointerId)
    const g = gesture.current
    if (!entry || !g) {
      if (e.pointerType === 'mouse' && !g) hover(p)
      return
    }
    entry.p = p
    if (g.kind === 'drag' && g.id === e.pointerId) {
      if (!g.moved && Math.hypot(p.x - g.from.x, p.y - g.from.y) <= TAP_SLOP) return
      if (!g.moved && g.press) {
        // A drag takes hold of the thing: it is selected (the piece in hand in Furniture is put away).
        const s = useEditor.getState()
        if (s.tool === 'furniture' && s.hand) s.setHand(null)
        useEditor.getState().select([g.press.id])
      }
      g.moved = true
      if (g.press) follow(g.press, p, e.altKey)
      else setCamera(dragCamera(g.cam, g.from, p))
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
      // One finger lifted: carry on panning with the other.
      const rest = [...pointers.current].find(([, v]) => v.type === 'touch')
      gesture.current = rest && c ? { kind: 'drag', id: rest[0], from: rest[1].p, cam: c, moved: true, press: null } : null
    } else if (g?.kind === 'drag' && g.id === e.pointerId) {
      gesture.current = null
      if (g.press && g.moved) {
        // One undo step for the whole drag (D-096).
        if (e.type !== 'pointercancel') follow(g.press, local(e), e.altKey)
        const move = e.type === 'pointercancel' ? null : g.press.move
        if (move) useEditor.getState().commit(move.label, move.recipe)
        dropPress()
      } else if (!g.moved && e.type !== 'pointercancel') tap(local(e))
    }
  }

  const moving = gesture.current?.kind === 'drag' && gesture.current.moved && !!gesture.current.press
  return (
    <svg
      ref={svgRef}
      className={movable || moving ? 'elevation-svg is-movable' : 'elevation-svg'}
      data-testid="elevation"
      data-zoom={cam?.zoom}
      data-cx={cam?.cx}
      data-cy={cam?.cy}
      data-vh={vp.height}
      data-view={viewKey}
      role="img"
      aria-label={`Elevation: ${drawing.ref.title}. Drag a piece, door or window to move it, elsewhere to move the view; wheel or pinch to zoom, tap to select.`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onPointerLeave={() => movable && setMovable(false)}
    >
      {cam && vp.width > 0 && <ElevationLayers drawing={drawing} cam={cam} vp={vp} project={committed} selection={selection} guide={guide} />}
    </svg>
  )
}
