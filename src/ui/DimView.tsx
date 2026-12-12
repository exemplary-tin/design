import { add, dist, norm, scale, sub } from '../geometry/vec'
import type { Vec2 } from '../geometry/vec'

const fmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

/**
 * A dimension line with ticks and its length, drawn `offsetMm` (plan) plus `offsetPx` (screen) to `side`;
 * left out when shorter on screen than `minPx`. The plan and the elevations share it: it works in any
 * y-up space through `toScreen`.
 */
export function DimView(props: {
  a: Vec2
  b: Vec2
  side: Vec2
  offsetMm: number
  offsetPx: number
  toScreen: (p: Vec2) => Vec2
  className: string
  extension?: boolean
  minPx?: number
}) {
  const { a, b, side, offsetMm, offsetPx, toScreen, className, extension, minPx = 36 } = props
  const a0 = toScreen(a)
  const b0 = toScreen(b)
  if (dist(a0, b0) < minPx) return null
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
