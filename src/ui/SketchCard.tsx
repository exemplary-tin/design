import { entryOf } from '../furniture/catalogue'
import { CUSTOM_KINDS } from '../furniture/custom'
import { backRotation, frameOutline } from '../furniture/sketch'
import { useEditor } from '../store/editor'
import { placeSketch } from '../tools/furnitureTool'
import { Thumb } from './CataloguePanel'

const fmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const size = (w: number, d: number) => `${fmt.format(w)} × ${fmt.format(d)}`

/**
 * The card after a sketch (D-057): up to four catalogue pieces like it, each at the size it would get,
 * then the sketch itself as a custom piece of one of three kinds, then Cancel. One tap places it.
 */
export function SketchCard() {
  const card = useEditor((s) => s.sketch)
  const setSketch = useEditor((s) => s.setSketch)
  if (!card) return null
  const own = frameOutline(card.clean.outline, backRotation(card.clean))
  return (
    <section className="sketch-card" aria-label="Make the sketch into a piece" data-testid="sketch-card">
      {card.matches.length > 0 && (
        <>
          <h2>Make it a…</h2>
          <ul className="sketch-matches">
            {card.matches.map((m) => (
              <li key={m.type}>
                <button type="button" className="piece-btn" data-type={m.type} onClick={() => placeSketch({ match: m })}>
                  <Thumb entry={entryOf(m.type)} size={{ w: m.width, d: m.depth }} options={m.options} rotation={m.rotation} />
                  <span className="piece-name">{m.label}</span>
                  <span className="piece-size">{size(m.width, m.depth)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <h2>
        {card.matches.length > 0 ? 'or a custom piece' : 'Make it a custom piece'}, <span className="sketch-size">{size(own.width, own.depth)}</span>
      </h2>
      <div className="sketch-kinds" role="group" aria-label="Custom piece">
        {CUSTOM_KINDS.map((k) => (
          <button key={k.id} type="button" className="chip" data-kind={k.id} onClick={() => placeSketch({ kind: k.id })}>
            {k.label}
          </button>
        ))}
        <button type="button" className="chip sketch-cancel" onClick={() => setSketch(null)}>
          Cancel
        </button>
      </div>
    </section>
  )
}
