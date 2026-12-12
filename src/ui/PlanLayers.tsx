import { Fragment, useMemo } from 'react'
import { columnOutline } from '../commands/items'
import { centreLine } from '../commands/walls'
import { openingSymbol, planDrawing, polylinePath, roomArea } from '../derive/drawing'
import type { FurniturePart, HiddenPiece } from '../derive/drawing'
import { slotsOf } from '../furniture/catalogue'
import type { Slot } from '../furniture/kit'
import { pieceOutline, pieceSymbol } from '../furniture/symbol'
import { separatorLines, wallGeometry } from '../derive/plan'
import { compose, imageToPlan, svgMatrix } from '../geometry/affine'
import type { Affine } from '../geometry/affine'
import { planToScreen, planToScreenMatrix } from '../geometry/frames'
import type { Camera2D, Viewport } from '../geometry/frames'
import { formatLength } from '../geometry/grid'
import type { Rect } from '../geometry/segment'
import type { SnapResult } from '../geometry/snap'
import { add, dist, norm, perpLeft, scale, sub } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'
import { arcOf, outlinePolygon } from '../geometry/outline'
import { computeWallGeometry, polygonPath } from '../geometry/walls/joins'
import { materialColour } from '../model/project'
import type { Furniture, MaterialId, Note, Outline, Project, Underlay, Wall, WallNode } from '../model/types'
import { m2ToPyeong, mm2ToM2 } from '../model/units'
import { useEditor } from '../store/editor'
import { resizable, sideHandles } from '../tools/selectTool'

const fmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

interface Props {
  cam: Camera2D
  vp: Viewport
}

const planAffine = (cam: Camera2D, vp: Viewport): Affine => [cam.zoom, 0, 0, -cam.zoom, vp.width / 2 - cam.cx * cam.zoom, vp.height / 2 + cam.cy * cam.zoom]

/** The plan image to trace over, drawn under the grid (D-011). */
export function UnderlayLayer({ cam, vp, underlay }: Props & { underlay: Underlay }) {
  return (
    <image
      className="underlay"
      data-testid="underlay"
      href={underlay.src}
      width={underlay.pxWidth}
      height={underlay.pxHeight}
      preserveAspectRatio="none"
      opacity={underlay.opacity}
      transform={svgMatrix(compose(planAffine(cam, vp), imageToPlan(underlay)))}
    />
  )
}

/** The model drawn on the plan: walls, doors and windows, rooms, dimensions, notes, the selection, and tool previews. */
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
  const ghost = useEditor((s) => s.ghost)
  const openingSettings = useEditor((s) => s.opening)
  const columnSettings = useEditor((s) => s.column)
  const noteColor = useEditor((s) => s.note.color)
  const sketchCard = useEditor((s) => s.sketch)
  const geometry = wallGeometry(project)
  const drawing = planDrawing(project)
  const seps = separatorLines(project)
  const { view } = project
  // Layers (D-032): what is hidden isn't drawn. Tool previews are drawn whatever the layers.
  const shown = {
    walls: view.layers.walls.visible,
    openings: view.layers.openings.visible,
    furniture: view.layers.furniture.visible,
    dimensions: view.layers.dimensions.visible,
    notes: view.layers.notes.visible,
  }

  // The chain being drawn, shown with its real thickness and corners.
  const chain = useMemo(() => {
    if (!draft) return null
    const closing = draft.next?.kind === 'start'
    const drawn = draft.next && !closing ? [...draft.points, draft.next.p] : draft.points
    if (drawn.length < 2 || wall.separator) return { drawn, polygons: [] as Vec2[][], closing }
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

  const toScreen = (p: Vec2) => planToScreen(p, cam, vp)
  const matrix = planToScreenMatrix(cam, vp)
  const selected = new Set(selection)
  const notes = shown.notes ? Object.values(project.notes) : []
  const ghostWall = ghost?.kind === 'opening' ? geometry.get(ghost.wallId) : undefined
  const ghostOpening =
    ghost?.kind === 'opening' && ghostWall
      ? openingSymbol(
          {
            id: 'ghost',
            levelId: 'L1',
            wallId: ghost.wallId,
            kind: openingSettings.kind,
            offset: ghost.offset,
            width: openingSettings.width,
            height: openingSettings.height,
            sill: openingSettings.sill,
            side: ghost.side,
            hinge: ghost.hinge,
          },
          ghostWall.a,
          ghostWall.dir,
          ghostWall.thickness / 2,
        )
      : null
  const outlineOf = (id: string) => {
    const f = project.furniture[id]
    if (f) return pieceOutline(f)
    return geometry.get(id)?.polygon ?? drawing.openings.find((o) => o.id === id)?.outline ?? drawing.columns.find((c) => c.id === id)?.outline
  }
  const tool = useEditor((s) => s.tool)
  const sized = (tool === 'select' || tool === 'furniture') && !preview ? resizable(project, selection) : null

  return (
    <>
      <g
        transform={matrix}
        data-testid="walls"
        data-wall-count={geometry.size + seps.length}
        data-room-count={drawing.rooms.length}
        data-hidden={shown.walls ? undefined : 'true'}
      >
        {shown.walls &&
          drawing.rooms
            .filter((r) => selected.has(r.room.id))
            .map((r) => (
              <path key={r.room.id} className="room-selected" d={polygonPath(r.shape.net) + r.shape.holes.map((h) => polygonPath(h.net)).join('')} fillRule="evenodd" />
            ))}
        {shown.furniture && (
          <FurnitureParts parts={drawing.furniture} hidden={drawing.hidden} project={project} presentation={view.style === 'presentation'} zoom={cam.zoom} />
        )}
        {shown.walls && (
          <>
            <path className="poche" d={drawing.poche} />
            {[...geometry.values()].map((g) => (
              <path key={g.id} className="wall" data-wall-id={g.id} d={polygonPath(g.polygon)} />
            ))}
            {seps.length > 0 && <path className="separator" d={seps.map((s) => `M${s.a.x} ${s.a.y}L${s.b.x} ${s.b.y}`).join('')} />}
          </>
        )}
        {shown.openings && (
          <>
            <path className="opening-lines" data-testid="openings" data-count={drawing.openings.length} d={polylinePath(drawing.openings.flatMap((o) => o.lines.filter((l) => !l.dashed)))} />
            <path className="opening-lines is-dashed" d={polylinePath(drawing.openings.flatMap((o) => o.lines.filter((l) => l.dashed)))} />
          </>
        )}
        {notes
          .filter((n) => n.kind !== 'text')
          .map((n) => (
            <path key={n.id} className={`note-stroke note-${n.color}${selected.has(n.id) ? ' is-selected' : ''}`} data-testid="note-stroke" d={polylinePath([{ points: n.points, closed: n.closed }])} />
          ))}

        {selection.map((id) => {
          const g = geometry.get(id)
          if (g) return <path key={id} className="wall-selected" d={polygonPath(g.polygon)} />
          const s = seps.find((x) => x.id === id)
          if (s) return <path key={id} className="sep-selected" d={`M${s.a.x} ${s.a.y}L${s.b.x} ${s.b.y}`} />
          const outline = outlineOf(id)
          return outline ? <path key={id} className="item-selected" d={polygonPath(outline)} /> : null
        })}
        {hover && !selected.has(hover.id) && outlineOf(hover.id) && <path className="wall-hover" d={polygonPath(outlineOf(hover.id)!)} />}

        {chain && chain.polygons.length > 0 && <path className="wall-draft" d={chain.polygons.map(polygonPath).join('')} />}
        {ghostOpening && (
          <>
            <path className="ghost-fill" d={polygonPath(ghostOpening.outline)} />
            <path className="ghost-lines" d={polylinePath(ghostOpening.lines)} />
          </>
        )}
        {ghost?.kind === 'column' && (
          <path
            className="ghost-fill"
            d={polygonPath(
              columnOutline({
                id: '',
                levelId: '',
                x: ghost.at.x,
                y: ghost.at.y,
                width: columnSettings.width,
                depth: columnSettings.round ? columnSettings.width : columnSettings.depth,
                round: columnSettings.round,
                rotation: 0,
              }),
            )}
          />
        )}
        {ghost?.kind === 'furniture' && <FurnitureGhost piece={ghost.piece} />}
        {ghost?.kind === 'rect' && <path className="ghost-outline" d={polygonPath([ghost.a, { x: ghost.b.x, y: ghost.a.y }, ghost.b, { x: ghost.a.x, y: ghost.b.y }])} />}
        {ghost?.kind === 'stroke' && ghost.points.length > 1 && <path className={`note-stroke note-${noteColor}`} d={polylinePath([{ points: ghost.points }])} />}
        {ghost?.kind === 'sketch' && ghost.points.length > 1 && <path className="sketch-stroke" data-testid="sketch-stroke" d={polylinePath([{ points: ghost.points }])} />}
        {sketchCard && <path className="sketch-outline" data-testid="sketch-outline" d={polygonPath(outlinePolygon(sketchCard.clean.outline))} />}
      </g>

      {(shown.walls ? drawing.rooms : []).map((r) => {
        const at = toScreen(r.label)
        const area = mm2ToM2(roomArea(r, view.centreArea, drawing.columns))
        return (
          <g key={r.room.id} className="room-label" data-testid="room-label" data-room-id={r.room.id}>
            <text x={at.x} y={at.y - 8} textAnchor="middle" className={r.room.name ? 'room-name' : 'room-name is-unnamed'}>
              {r.room.name || 'Room'}
            </text>
            <text x={at.x} y={at.y + 8} textAnchor="middle" className="room-area" data-testid="room-area">
              {area.toFixed(2)} m² · {m2ToPyeong(area).toFixed(1)}평
            </text>
            {shown.dimensions && view.roomSizes && r.size && (
              <text x={at.x} y={at.y + 23} textAnchor="middle" className="room-size" data-testid="room-size">
                {fmt.format(Math.round(r.size.width))} × {fmt.format(Math.round(r.size.depth))}
              </text>
            )}
          </g>
        )
      })}
      {shown.dimensions &&
        view.roomSizes &&
        drawing.rooms.flatMap((r) =>
          r.dims.map(([a, b], i) => (
            <DimView key={`${r.room.id}:${i}`} a={a} b={b} side={perpLeft(norm(sub(b, a)))} offsetMm={0} offsetPx={14} toScreen={toScreen} className="dim dim-inside" />
          )),
        )}
      {shown.dimensions &&
        view.outsideDims &&
        drawing.outside.map((d, i) => <DimView key={i} a={d.a} b={d.b} side={d.side} offsetMm={d.offset} offsetPx={14} toScreen={toScreen} className="dim dim-outside" />)}
      {(shown.dimensions ? Object.values(project.dimensions) : []).map((d) => (
        <DimView
          key={d.id}
          a={d.a}
          b={d.b}
          side={perpLeft(norm(sub(d.b, d.a)))}
          offsetMm={d.offset}
          offsetPx={0}
          toScreen={toScreen}
          className={selected.has(d.id) ? 'dim dim-user is-selected' : hover?.id === d.id ? 'dim dim-user is-hover' : 'dim dim-user'}
          extension
        />
      ))}
      {notes.map((n) => (
        <NoteScreen key={n.id} note={n} toScreen={toScreen} selected={selected.has(n.id)} />
      ))}

      {selection.length > 0 && (
        <g className="handles" data-testid="handles">
          {[...new Set(selection.flatMap((id) => (project.walls[id] ? [project.walls[id]!.a, project.walls[id]!.b] : [])))].map((nodeId) => {
            const n = project.nodes[nodeId]
            if (!n) return null
            const sp = toScreen(n)
            return <rect key={nodeId} className={hover?.kind === 'handle' && hover.id === nodeId ? 'handle is-hover' : 'handle'} x={sp.x - 5} y={sp.y - 5} width={10} height={10} />
          })}
        </g>
      )}

      {sized && (
        <g className="handles" data-testid="side-handles">
          {sideHandles(sized, cam.zoom).map((h) => {
            const sp = toScreen(h.at)
            return <circle key={h.side} className={hover?.kind === 'handle' && hover.id === `${sized.id}:${h.side}` ? 'handle is-hover' : 'handle'} data-side={h.side} cx={sp.x} cy={sp.y} r={5.5} />
          })}
        </g>
      )}
      {box && <SelectionBox box={box} toScreen={toScreen} />}
      {sketchCard && <SketchSizes o={sketchCard.clean.outline} toScreen={toScreen} />}
      {ghost?.kind === 'rect' && <RectSize a={ghost.a} b={ghost.b} typed={ghost.typed} toScreen={toScreen} />}
      {ghost?.kind === 'dimension' && <DimGhost g={ghost} toScreen={toScreen} />}
      {ghost?.kind === 'calibrate' && <CalibrateGhost a={ghost.a} cursor={ghost.cursor} toScreen={toScreen} />}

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
          {draft.next && <LengthLabel from={toScreen(draft.points.at(-1)!)} to={toScreen(draft.next.p)} mm={dist(draft.points.at(-1)!, draft.next.p)} typed={draft.typed} />}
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

/** The colour a part is tinted with in the presentation style (D-041, D-045). */
function partColour(f: Furniture | undefined, slot: Slot): string {
  if (slot !== 'main' && slot !== 'frame' && slot !== 'fabric') return materialColour(slot)
  const chosen: MaterialId | undefined = f?.materials[slot] ?? (f ? slotsOf(f)[slot]?.default : undefined)
  return chosen ? materialColour(chosen) : '#ffffff'
}

/** The hatch of a hidden piece (D-053): lines this many screen pixels apart, this wide. */
const HATCH_PX = 6
const HATCH_LINE_PX = 0.8

/**
 * Furniture in plan (D-044): every part as its top-view outline, lowest first, each filled so higher
 * parts cover lower ones. White in the drawing style, its material colour in the presentation style.
 * A piece hidden under a higher part shows through it, hatched, drawn right after that part (D-053).
 */
function FurnitureParts(props: { parts: FurniturePart[]; hidden: HiddenPiece[]; project: Project; presentation: boolean; zoom: number }) {
  const { parts, hidden, project, presentation, zoom } = props
  const px = 1 / zoom // one screen pixel in plan mm
  const byCover = new Map<number, HiddenPiece[]>()
  for (const h of hidden) byCover.set(h.after, [...(byCover.get(h.after) ?? []), h])
  return (
    <g className={presentation ? 'furniture is-presentation' : 'furniture'} data-testid="furniture" data-count={Object.keys(project.furniture).length}>
      {hidden.length > 0 && (
        <defs>
          {/* Black with light lines: in a mask, the black hides the hidden piece's own lower lines. */}
          <pattern id="hidden-hatch" patternUnits="userSpaceOnUse" width={HATCH_PX * px} height={HATCH_PX * px} patternTransform="rotate(-45)">
            <rect width={HATCH_PX * px} height={HATCH_PX * px} fill="black" />
            <path d={`M${(HATCH_PX / 2) * px} 0V${HATCH_PX * px}`} stroke="#b3b3b3" strokeWidth={HATCH_LINE_PX * px} />
          </pattern>
        </defs>
      )}
      {parts.map((part, i) => (
        <Fragment key={`${part.id}:${i}`}>
          <path
            className={part.dashed ? 'furn is-dashed' : 'furn'}
            data-piece={part.id}
            d={polygonPath(part.outline)}
            style={presentation ? { fill: partColour(project.furniture[part.id], part.slot) } : undefined}
          />
          {byCover.get(i)?.map((h, k) => <HiddenView key={`${h.id}:${k}`} h={h} maskId={`hidden-${i}-${k}`} px={px} />)}
        </Fragment>
      ))}
    </g>
  )
}

/**
 * A hidden piece inside the part over it (D-053): grey wherever the mask is light — the piece's own top
 * view (higher parts hiding its lower lines), outlines in full, the hatch lighter — and never on the
 * covering part's edge, which stays as it is drawn.
 */
function HiddenView({ h, maskId, px }: { h: HiddenPiece; maskId: string; px: number }) {
  return (
    <>
      <mask id={maskId}>
        {h.view.map((o, j) => (
          <path key={j} d={polygonPath(o)} fill="url(#hidden-hatch)" stroke="white" strokeWidth={0.9 * px} strokeLinejoin="round" />
        ))}
        <path d={polygonPath(h.cover)} fill="none" stroke="black" strokeWidth={2.2 * px} strokeLinejoin="round" />
      </mask>
      <path className="furn-hidden" data-testid="furniture-hidden" data-piece={h.id} d={polygonPath(h.cover)} mask={`url(#${maskId})`} />
    </>
  )
}

/** The piece about to be placed. */
function FurnitureGhost({ piece }: { piece: Furniture }) {
  const s = pieceSymbol(piece)
  return (
    <g className="furn-ghost" data-testid="furniture-ghost">
      {s.parts.map((part, i) => (
        <path key={i} d={polygonPath(part.outline)} />
      ))}
    </g>
  )
}

/** A dimension line with ticks and its length, drawn `offsetMm` (plan) plus `offsetPx` (screen) to `side`. */
function DimView(props: {
  a: Vec2
  b: Vec2
  side: Vec2
  offsetMm: number
  offsetPx: number
  toScreen: (p: Vec2) => Vec2
  className: string
  extension?: boolean
}) {
  const { a, b, side, offsetMm, offsetPx, toScreen, className, extension } = props
  const a0 = toScreen(a)
  const b0 = toScreen(b)
  if (dist(a0, b0) < 36) return null
  const sideScreen = norm(sub(toScreen(add(a, side)), a0))
  const shift = (p: Vec2) => add(toScreen(add(p, scale(side, offsetMm))), scale(sideScreen, offsetPx))
  const A = shift(a)
  const B = shift(b)
  const along = norm(sub(B, A))
  const tick = (p: Vec2) => {
    const d = scale(add(along, sideScreen), 4)
    return `M${p.x - d.x} ${p.y - d.y}L${p.x + d.x} ${p.y + d.y}`
  }
  let angle = (Math.atan2(B.y - A.y, B.x - A.x) * 180) / Math.PI
  if (angle > 90) angle -= 180
  if (angle <= -90) angle += 180
  const mid = add(scale(add(A, B), 0.5), scale(sideScreen, 9))
  return (
    <g className={className} data-testid="dimension">
      {extension && <path className="dim-ext" d={`M${a0.x} ${a0.y}L${A.x + sideScreen.x * 3} ${A.y + sideScreen.y * 3}M${b0.x} ${b0.y}L${B.x + sideScreen.x * 3} ${B.y + sideScreen.y * 3}`} />}
      <path className="dim-line" d={`M${A.x} ${A.y}L${B.x} ${B.y}${tick(A)}${tick(B)}`} />
      <text x={mid.x} y={mid.y} transform={`rotate(${angle} ${mid.x} ${mid.y})`} textAnchor="middle" dominantBaseline="middle">
        {fmt.format(Math.round(dist(a, b)))}
      </text>
    </g>
  )
}

function NoteScreen({ note, toScreen, selected }: { note: Note; toScreen: (p: Vec2) => Vec2; selected: boolean }) {
  if (note.kind === 'text') {
    const at = toScreen(note.points[0]!)
    return (
      <text x={at.x} y={at.y} className={`note-text note-${note.color}${selected ? ' is-selected' : ''}`} data-testid="note-text">
        {note.text}
      </text>
    )
  }
  if (note.kind === 'arrow' && note.points.length >= 2) {
    const a = toScreen(note.points[0]!)
    const b = toScreen(note.points[note.points.length - 1]!)
    const d = norm(sub(a, b))
    const n = perpLeft(d)
    const l = add(b, add(scale(d, 12), scale(n, 6)))
    const r = add(b, add(scale(d, 12), scale(n, -6)))
    return <path className={`note-arrow note-${note.color}`} d={`M${l.x} ${l.y}L${b.x} ${b.y}L${r.x} ${r.y}`} />
  }
  return null
}

function SelectionBox({ box, toScreen }: { box: Rect & { touching: boolean }; toScreen: (p: Vec2) => Vec2 }) {
  const a = toScreen({ x: box.minX, y: box.maxY })
  const b = toScreen({ x: box.maxX, y: box.minY })
  return <rect className={box.touching ? 'sel-box is-touching' : 'sel-box'} data-testid="selection-box" x={a.x} y={a.y} width={Math.max(0, b.x - a.x)} height={Math.max(0, b.y - a.y)} />
}

function RectSize({ a, b, typed, toScreen }: { a: Vec2; b: Vec2; typed: string; toScreen: (p: Vec2) => Vec2 }) {
  const c = toScreen({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
  const text = typed ? `${typed} mm` : `${fmt.format(Math.abs(b.x - a.x))} × ${fmt.format(Math.abs(b.y - a.y))}`
  const w = text.length * 7.4 + 16
  return (
    <g className={typed ? 'len-label is-typed' : 'len-label'} data-testid="room-size-label">
      <rect x={c.x - w / 2} y={c.y - 11} width={w} height={22} rx={11} />
      <text x={c.x} y={c.y + 4.5} textAnchor="middle">
        {text}
      </text>
    </g>
  )
}

function DimGhost({ g, toScreen }: { g: { a: Vec2; b: Vec2 | null; offset: number; cursor: Vec2 }; toScreen: (p: Vec2) => Vec2 }) {
  if (!g.b) {
    const a = toScreen(g.a)
    const c = toScreen(g.cursor)
    return (
      <g className="dim-ghost">
        <circle cx={a.x} cy={a.y} r={4} />
        <path d={`M${a.x} ${a.y}L${c.x} ${c.y}`} />
        <text x={c.x + 10} y={c.y - 10}>
          {formatLength(Math.round(dist(g.a, g.cursor)))}
        </text>
      </g>
    )
  }
  return <DimView a={g.a} b={g.b} side={perpLeft(norm(sub(g.b, g.a)))} offsetMm={g.offset} offsetPx={0} toScreen={toScreen} className="dim dim-user is-ghost" extension />
}

function CalibrateGhost({ a, cursor, toScreen }: { a: Vec2 | null; cursor: Vec2 | null; toScreen: (p: Vec2) => Vec2 }) {
  const c = cursor ? toScreen(cursor) : null
  const p = a ? toScreen(a) : null
  return (
    <g className="calibrate-ghost">
      {p && <circle cx={p.x} cy={p.y} r={6} />}
      {p && c && <path d={`M${p.x} ${p.y}L${c.x} ${c.y}`} />}
      {c && <path d={`M${c.x - 10} ${c.y}h20M${c.x} ${c.y - 10}v20`} />}
    </g>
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
/** A sketch's side lengths and arc radii while the card waits (D-057); none for a stroke kept as drawn. */
function SketchSizes({ o, toScreen }: { o: Outline; toScreen: (p: Vec2) => Vec2 }) {
  const n = o.points.length
  if (n > 16) return null
  if (n === 4 && o.bulge.every((b) => b > 0)) {
    // An oval: its length and width, in the middle.
    const [p0, p1, p2] = o.points as [Vec2, Vec2, Vec2]
    const c = scale(add(p0, p2), 0.5)
    const along = dist(scale(add(p0, p1), 0.5), c) + o.bulge[0]!
    const across = dist(scale(add(p1, p2), 0.5), c) + o.bulge[1]!
    const text = `${fmt.format(Math.round(2 * along))} × ${fmt.format(Math.round(2 * across))}`
    const at = toScreen(c)
    const w = text.length * 7.4 + 14
    return (
      <g className="len-label" data-testid="length-label">
        <rect x={at.x - w / 2} y={at.y - 11} width={w} height={22} rx={11} />
        <text x={at.x} y={at.y + 4.5} textAnchor="middle">
          {text}
        </text>
      </g>
    )
  }
  return (
    <g className="sketch-sizes">
      {o.points.map((a, i) => {
        const b = o.points[(i + 1) % n]!
        const bulge = o.bulge[i] ?? 0
        if (bulge === 0) return <LengthLabel key={i} from={toScreen(a)} to={toScreen(b)} mm={dist(a, b)} typed="" />
        const arc = arcOf(a, b, bulge)
        if (!arc) return null
        // The middle of the arc, and the label just outside it.
        const d = norm(sub(b, a))
        const right = { x: d.y, y: -d.x }
        const m = toScreen(add(scale(add(a, b), 0.5), scale(right, bulge)))
        const out = norm({ x: right.x, y: -right.y })
        const text = n === 2 ? `⌀ ${fmt.format(Math.round(2 * arc.radius))}` : `R ${fmt.format(Math.round(arc.radius))}`
        const w = text.length * 7.4 + 14
        const at = { x: m.x + out.x * 18, y: m.y + out.y * 18 }
        if (n === 2 && i === 1) return null
        return (
          <g key={i} className="len-label" data-testid="length-label">
            <rect x={at.x - w / 2} y={at.y - 11} width={w} height={22} rx={11} />
            <text x={at.x} y={at.y + 4.5} textAnchor="middle">
              {text}
            </text>
          </g>
        )
      })}
    </g>
  )
}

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
