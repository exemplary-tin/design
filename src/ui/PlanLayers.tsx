import { useMemo } from 'react'
import { centreLine } from '../commands/walls'
import { wallGeometry } from '../derive/plan'
import { planToScreen, planToScreenMatrix } from '../geometry/frames'
import type { Camera2D, Viewport } from '../geometry/frames'
import type { Rect } from '../geometry/segment'
import type { SnapResult } from '../geometry/snap'
import { dist, norm, perpLeft, sub } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import { computeWallGeometry, polygonPath } from '../geometry/walls/joins'
import type { Wall, WallNode } from '../model/types'
import { useEditor } from '../store/editor'

const fmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

interface Props {
  cam: Camera2D
  vp: Viewport
}

/** The model drawn on the plan: walls (poché), the selection, and the chain being drawn. */
export function PlanLayers({ cam, vp }: Props) {
  const committed = useEditor((s) => s.project)
  const preview = useEditor((s) => s.preview)
  const project = preview ?? committed
  const selection = useEditor((s) => s.selection)
  const hover = useEditor((s) => s.hover)
  const box = useEditor((s) => s.box)
  const draft = useEditor((s) => s.draft)
  const cursorSnap = useEditor((s) => s.cursorSnap)
  const wall = useEditor((s) => s.wall)
  const geometry = wallGeometry(project)

  // The chain being drawn, shown with its real thickness and corners.
  const chain = useMemo(() => {
    if (!draft) return null
    const closing = draft.next?.kind === 'start'
    const drawn = draft.next && !closing ? [...draft.points, draft.next.p] : draft.points
    if (drawn.length < 2) return { drawn, polygons: [] as Vec2[][], closing }
    const line = centreLine(drawn, closing, wall)
    const nodes: Record<string, WallNode> = {}
    const walls: Record<string, Wall> = {}
    line.forEach((p, i) => (nodes[`n${i}`] = { id: `n${i}`, levelId: 'L1', x: p.x, y: p.y }))
    const count = closing ? line.length : line.length - 1
    for (let i = 0; i < count; i++) {
      walls[`w${i}`] = { id: `w${i}`, levelId: 'L1', a: `n${i}`, b: `n${(i + 1) % line.length}`, thickness: wall.thickness, height: wall.height }
    }
    return { drawn, polygons: [...computeWallGeometry(nodes, walls).values()].map((g) => g.polygon), closing }
  }, [draft, wall])

  // All walls as one shape, so the anti-aliasing seams at mitres disappear.
  const poche = useMemo(() => [...geometry.values()].map((g) => polygonPath(g.polygon)).join(''), [geometry])
  const toScreen = (p: Vec2) => planToScreen(p, cam, vp)
  const matrix = planToScreenMatrix(cam, vp)

  return (
    <>
      <g transform={matrix} data-testid="walls" data-wall-count={geometry.size}>
        <path className="poche" d={poche} />
        {[...geometry.values()].map((g) => (
          <path key={g.id} className="wall" data-wall-id={g.id} d={polygonPath(g.polygon)} />
        ))}
        {selection.map((id) => {
          const g = geometry.get(id)
          return g ? <path key={id} className="wall-selected" d={polygonPath(g.polygon)} /> : null
        })}
        {hover?.kind === 'wall' && !selection.includes(hover.id) && geometry.get(hover.id) && (
          <path className="wall-hover" d={polygonPath(geometry.get(hover.id)!.polygon)} />
        )}
        {chain && chain.polygons.length > 0 && <path className="wall-draft" d={chain.polygons.map(polygonPath).join('')} />}
      </g>

      {selection.length > 0 && (
        <g className="handles" data-testid="handles">
          {[...new Set(selection.flatMap((id) => (project.walls[id] ? [project.walls[id]!.a, project.walls[id]!.b] : [])))].map((nodeId) => {
            const n = project.nodes[nodeId]
            if (!n) return null
            const sp = toScreen(n)
            return (
              <rect
                key={nodeId}
                className={hover?.kind === 'handle' && hover.id === nodeId ? 'handle is-hover' : 'handle'}
                x={sp.x - 5}
                y={sp.y - 5}
                width={10}
                height={10}
              />
            )
          })}
        </g>
      )}

      {box && <SelectionBox box={box} toScreen={toScreen} />}

      {chain && draft && (
        <g className="draft-ui">
          <polyline
            className="draft-line"
            points={[...chain.drawn, ...(chain.closing ? [draft.points[0]!] : [])]
              .map((p) => {
                const s = toScreen(p)
                return `${s.x},${s.y}`
              })
              .join(' ')}
          />
          {draft.points.map((p, i) => {
            const s = toScreen(p)
            return <circle key={i} className="draft-corner" cx={s.x} cy={s.y} r={3.5} />
          })}
          {draft.next && <SnapMark snap={draft.next} toScreen={toScreen} />}
          {draft.next && (
            <LengthLabel from={toScreen(draft.points.at(-1)!)} to={toScreen(draft.next.p)} mm={dist(draft.points.at(-1)!, draft.next.p)} typed={draft.typed} />
          )}
          {!draft.next && draft.typed && (
            <text className="typed-hint" x={toScreen(draft.points.at(-1)!).x + 12} y={toScreen(draft.points.at(-1)!).y - 12}>
              {draft.typed} mm
            </text>
          )}
        </g>
      )}
      {!draft && cursorSnap && <SnapMark snap={cursorSnap} toScreen={toScreen} />}
    </>
  )
}

function SelectionBox({ box, toScreen }: { box: Rect & { touching: boolean }; toScreen: (p: Vec2) => Vec2 }) {
  const a = toScreen({ x: box.minX, y: box.maxY })
  const b = toScreen({ x: box.maxX, y: box.minY })
  return (
    <rect
      className={box.touching ? 'sel-box is-touching' : 'sel-box'}
      data-testid="selection-box"
      x={a.x}
      y={a.y}
      width={Math.max(0, b.x - a.x)}
      height={Math.max(0, b.y - a.y)}
    />
  )
}

function SnapMark({ snap, toScreen }: { snap: SnapResult; toScreen: (p: Vec2) => Vec2 }) {
  const s = toScreen(snap.p)
  const guide = snap.alignedWith ? toScreen(snap.alignedWith) : null
  return (
    <g className={`snap snap-${snap.kind}`} data-testid="snap" data-kind={snap.kind}>
      {guide && <line className="snap-guide" x1={guide.x} y1={guide.y} x2={s.x} y2={s.y} />}
      {snap.kind === 'start' && <circle cx={s.x} cy={s.y} r={8} />}
      {snap.kind === 'node' && <rect x={s.x - 5} y={s.y - 5} width={10} height={10} />}
      {snap.kind === 'wall' && <path d={`M${s.x} ${s.y - 6}L${s.x + 6} ${s.y}L${s.x} ${s.y + 6}L${s.x - 6} ${s.y}Z`} />}
      {!['start', 'node', 'wall'].includes(snap.kind) && <circle cx={s.x} cy={s.y} r={3} />}
    </g>
  )
}

/** The length of the wall being drawn, beside it; the typed value while typing. */
function LengthLabel({ from, to, mm, typed }: { from: Vec2; to: Vec2; mm: number; typed: string }) {
  if (dist(from, to) < 24 && !typed) return null
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }
  const n = perpLeft(norm(sub(to, from)))
  const at = { x: mid.x + n.x * 18, y: mid.y + n.y * 18 }
  const text = typed ? `${typed} mm` : `${fmt.format(Math.round(mm))}`
  const w = text.length * 7.4 + 14
  return (
    <g className={typed ? 'len-label is-typed' : 'len-label'} data-testid="length-label">
      <rect x={at.x - w / 2} y={at.y - 11} width={w} height={22} rx={11} />
      <text x={at.x} y={at.y + 4.5} textAnchor="middle">
        {text}
      </text>
    </g>
  )
}
