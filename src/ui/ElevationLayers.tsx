import { Fragment, useMemo } from 'react'
import type { ReactNode } from 'react'
import { isShown } from '../commands/layers'
import { partColour } from '../furniture/colour'
import { planToScreen, planToScreenMatrix } from '../geometry/frames'
import type { Camera2D, Viewport } from '../geometry/frames'
import type { Vec2 } from '../geometry/vec'
import type { Id, Project } from '../model/types'
import { rect } from '../views/elevation'
import type { ElevationDrawing, Prim, Through } from '../views/elevation'
import { elevationDims } from '../views/dims'
import type { DimRow } from '../views/dims'
import type { ViewLine } from '../views/figures'
import { DimView } from './DimView'

/** Elevation dimensions are kept down to this length on screen, so a 300 mm head height shows in the pane. */
const ELEV_DIM_MIN_PX = 24

const r1 = (v: number) => Math.round(v * 10) / 10
const pathOf = (pts: readonly Vec2[], closed = true) => `M${pts.map((q) => `${r1(q.x)} ${r1(q.y)}`).join('L')}${closed ? 'Z' : ''}`
const linesPath = (lines: readonly ViewLine[]) => lines.map((l) => pathOf(l.points, !!l.closed)).join('')

/** Lines by weight (D-074): medium and fine solid, fine dashed (swing marks), heavy. */
function Lines({ lines }: { lines: readonly ViewLine[] }) {
  const of = (weight: ViewLine['weight'], dashed: boolean) => lines.filter((l) => l.weight === weight && !!l.dashed === dashed)
  return (
    <>
      {(['heavy', 'medium', 'fine'] as const).map((w) => {
        const solid = of(w, false)
        const dashed = of(w, true)
        return (
          <Fragment key={w}>
            {solid.length > 0 && <path className={`elev-${w}`} d={linesPath(solid)} />}
            {dashed.length > 0 && <path className={`elev-${w} elev-dash`} d={linesPath(dashed)} />}
          </Fragment>
        )
      })}
    </>
  )
}

/**
 * An elevation drawn in view space (x along, y up) under the camera's matrix, strokes not scaling with
 * zoom: wall faces with their doors and windows, the rooms seen beyond them (clipped), furniture parts
 * and columns in the order computed (nearer covers farther), then the cut side walls and the floor and
 * ceiling lines, and what is selected outlined on top (D-081). Over it all, with the Dimensions layer
 * shown, the dimensions (D-079, D-080) and, while a slide snaps, a thin guide where it snapped (D-099).
 */
export function ElevationLayers(props: { drawing: ElevationDrawing; cam: Camera2D; vp: Viewport; project: Project; selection: readonly Id[]; guide: number | null }) {
  const { drawing, cam, vp, project, selection, guide } = props
  const presentation = project.view.style === 'presentation'
  const dimsShown = isShown(project, 'dimensions')
  const heights = project.view.furnitureHeights
  const rows = useMemo(() => (dimsShown ? elevationDims(drawing, project, heights) : []), [drawing, project, dimsShown, heights])
  const selected = new Set(selection)
  const clips = new Map<Through, string>()
  const clipOf = (t: Through) => {
    let id = clips.get(t)
    if (!id) {
      id = `elev-clip-${clips.size}`
      clips.set(t, id)
    }
    return id
  }
  // Give every room seen beyond a clip, in drawing order.
  const collect = (prims: readonly Prim[]) => {
    for (const q of prims) {
      if (q.kind === 'through') clipOf(q.through)
      if (q.kind === 'surface') q.throughs.forEach(clipOf)
    }
  }
  collect(drawing.prims)

  const through = (t: Through, key: string) => (
    <g key={key} clipPath={`url(#${clipOf(t)})`} data-through={t.roomId}>
      {t.prims.map((q, i) => prim(q, `${key}.${i}`))}
      {highlights(t.prims)}
    </g>
  )

  function prim(q: Prim, key: string): ReactNode {
    switch (q.kind) {
      case 'part':
        return (
          <Fragment key={key}>
            <path className="elev-part" data-piece={q.piece} d={pathOf(q.poly)} style={presentation ? { fill: partColour(project.furniture[q.piece], q.slot) } : undefined} />
            {q.edges.length > 0 && <path className="elev-fine" d={q.edges.map((e) => pathOf(e, false)).join('')} />}
          </Fragment>
        )
      case 'column':
        return (
          <Fragment key={key}>
            <path className="elev-column" data-column={q.id} d={pathOf(q.poly)} />
            {q.edges.length > 0 && <path className="elev-medium" d={q.edges.map((e) => pathOf(e, false)).join('')} />}
          </Fragment>
        )
      case 'through':
        return through(q.through, key)
      case 'surface':
        return (
          <g key={key} data-surface={q.walls.join(' ')}>
            <path className="elev-surface" d={pathOf(q.poly)} />
            {q.throughs.map((t, i) => through(t, `${key}.t${i}`))}
            {q.openings.map((o) => (
              <g key={o.id} data-opening={o.id}>
                {presentation && o.glass.map((g, i) => <path key={i} className="elev-glass" d={pathOf(g)} />)}
                <Lines lines={o.lines} />
              </g>
            ))}
          </g>
        )
    }
  }

  /** Outlines of what is selected among these, over everything drawn with them. */
  function highlights(prims: readonly Prim[]): ReactNode {
    const d: string[] = []
    for (const q of prims) {
      if (q.kind === 'part' && selected.has(q.piece)) d.push(pathOf(q.poly))
      if (q.kind === 'column' && selected.has(q.id)) d.push(pathOf(q.poly))
      if (q.kind === 'surface') for (const o of q.openings) if (selected.has(o.id)) d.push(pathOf(rect(o.box)))
    }
    return d.length > 0 ? <path className="elev-selected" data-testid="elevation-selected" d={d.join('')} /> : null
  }

  const toScreen = (q: Vec2) => planToScreen(q, cam, vp)
  const row = (r: DimRow, k: number) =>
    r.points.slice(1).map((b, i) => <DimView key={`${k}.${i}`} a={r.points[i]!} b={b} side={r.side} offsetMm={0} offsetPx={r.offsetPx} toScreen={toScreen} className="dim dim-elev" extension minPx={ELEV_DIM_MIN_PX} />)
  const pieceRows = rows.filter((r) => r.kind === 'piece')

  return (
    <>
      <g transform={planToScreenMatrix(cam, vp)} className={presentation ? 'elevation is-presentation' : 'elevation'}>
        {clips.size > 0 && (
          <defs>
            {[...clips].map(([t, id]) => (
              <clipPath key={id} id={id}>
                <path d={pathOf(rect(t.clip))} />
              </clipPath>
            ))}
          </defs>
        )}
        {drawing.prims.map((q, i) => prim(q, String(i)))}
        {drawing.cuts.length > 0 && <path className="elev-cut" d={drawing.cuts.map((c) => pathOf(c)).join('')} />}
        <Lines lines={drawing.lines} />
        {highlights(drawing.prims)}
        {guide !== null && (
          <path
            className="elev-guide"
            data-testid="elevation-guide"
            d={pathOf(
              [
                { x: guide, y: drawing.bounds.minY },
                { x: guide, y: drawing.bounds.maxY },
              ],
              false,
            )}
          />
        )}
      </g>
      {rows.length > 0 && (
        <g className="elev-dims" data-testid="elevation-dims">
          {rows.map((r, k) => (r.kind === 'piece' ? null : row(r, k)))}
          {pieceRows.length > 0 && <g data-testid="furniture-heights">{pieceRows.map(row)}</g>}
        </g>
      )}
    </>
  )
}
