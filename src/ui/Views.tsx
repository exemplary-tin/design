import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { useEditor } from '../store/editor'
import { ElevationPane } from './ElevationPane'

/** The divider stays between these shares of the space for the pane. */
const MIN_SHARE = 0.2
const MAX_SHARE = 0.8

/**
 * The plan and, when open, the elevation pane beside it (D-070): to the right when the space is wider
 * than tall, below it otherwise, sharing the space at a divider that can be dragged. In full screen the
 * pane lies over everything while the plan keeps its size underneath (its view isn't disturbed), and the
 * panels in `overlays` (Properties, Layers, notices) open over the pane instead of the plan.
 */
export function Views({ children, overlays }: { children: ReactNode; overlays: ReactNode }) {
  const { open, full, share } = useEditor((s) => s.elevation)
  const setElevation = useEditor((s) => s.setElevation)
  const ref = useRef<HTMLDivElement>(null)
  const [wide, setWide] = useState(true)
  const dragging = useRef<number | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const check = () => {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) setWide(r.width >= r.height)
    }
    check()
    const resize = new ResizeObserver(check)
    resize.observe(el)
    return () => resize.disconnect()
  }, [])

  const shareAt = (e: { clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect()
    const s = wide ? (r.right - e.clientX) / r.width : (r.bottom - e.clientY) / r.height
    return Math.min(MAX_SHARE, Math.max(MIN_SHARE, Math.round(s * 1000) / 1000))
  }

  function onDividerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.preventDefault()
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // Synthetic pointer (tests): nothing to capture.
    }
    dragging.current = e.pointerId
  }
  function onDividerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (dragging.current === e.pointerId) setElevation({ share: shareAt(e) })
  }
  function onDividerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (dragging.current === e.pointerId) dragging.current = null
  }

  const layout = wide ? 'is-row' : 'is-column'
  return (
    <div ref={ref} className={`views ${layout}`} data-testid="views" data-layout={open ? (wide ? 'right' : 'below') : 'plan'}>
      <div className="plan-wrap" style={open ? { flex: `${1 - share} 1 0` } : undefined}>
        {children}
        {!(open && full) && overlays}
      </div>
      {open && (
        <>
          <div
            className="divider"
            role="separator"
            aria-orientation={wide ? 'vertical' : 'horizontal'}
            aria-label="Drag to share the space between the plan and the elevation"
            aria-valuenow={Math.round((1 - share) * 100)}
            data-testid="divider"
            onPointerDown={onDividerDown}
            onPointerMove={onDividerMove}
            onPointerUp={onDividerUp}
            onPointerCancel={onDividerUp}
          />
          <div className="pane-slot" style={{ flex: `${share} 1 0` }}>
            <ElevationPane overlays={full ? overlays : null} />
          </div>
        </>
      )}
    </div>
  )
}
