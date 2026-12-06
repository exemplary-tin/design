import { useMemo, useState } from 'react'
import { buildEntry } from '../furniture/build'
import { CATEGORIES, searchCatalogue } from '../furniture/catalogue'
import type { CatalogueEntry, Category } from '../furniture/catalogue'
import { topView } from '../furniture/symbol'
import { polygonPath } from '../geometry/walls/joins'
import { useEditor } from '../store/editor'

const fmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

const thumbs = new Map<string, string[]>()

/** A piece's top view at its default size, as SVG paths (front at the bottom, like the plan). */
function thumbPaths(e: CatalogueEntry): string[] {
  let t = thumbs.get(e.type)
  if (!t) {
    t = topView(buildEntry(e, e.size.w, e.size.d, e.size.h, {})).map((o) => polygonPath(o.outline))
    thumbs.set(e.type, t)
  }
  return t
}

function Thumb({ entry }: { entry: CatalogueEntry }) {
  const { w, d } = entry.size
  const pad = Math.max(w, d) * 0.06
  return (
    <svg className="piece-thumb" viewBox={`${-pad} ${-pad} ${w + 2 * pad} ${d + 2 * pad}`} aria-hidden="true">
      <g transform={`matrix(1 0 0 -1 0 ${d})`}>
        {thumbPaths(entry).map((path, i) => (
          <path key={i} d={path} />
        ))}
      </g>
    </svg>
  )
}

/**
 * The furniture catalogue (D-043, D-035): categories and a name search. Tap a piece to pick it, then
 * tap the plan to put it down; tap it again to put it back. Folds away to a tab.
 */
export function CataloguePanel() {
  const hand = useEditor((s) => s.hand)
  const folded = useEditor((s) => s.catalogueFolded)
  const [text, setText] = useState('')
  const [category, setCategory] = useState<Category | null>(null)
  const entries = useMemo(() => searchCatalogue(text, category), [text, category])
  const { setHand, setCatalogueFolded, select } = useEditor.getState()

  if (folded) {
    return (
      <button type="button" className="catalogue-tab" onClick={() => setCatalogueFolded(false)} aria-label="Show the furniture catalogue">
        Catalogue ›
      </button>
    )
  }
  const pick = (e: CatalogueEntry) => {
    if (hand?.type === e.type) return setHand(null)
    select([])
    setHand({ type: e.type, rotation: hand?.rotation ?? 0 })
    // On a narrow screen (an iPad upright) the panel folds away, so the plan is free to tap.
    if (window.matchMedia('(max-width: 1000px)').matches) setCatalogueFolded(true)
  }
  return (
    <aside className="catalogue" aria-label="Furniture catalogue" data-testid="catalogue">
      <div className="popover-head">
        <h2>Furniture</h2>
        <button type="button" className="help-close" aria-label="Fold the catalogue" title="Fold away" onClick={() => setCatalogueFolded(true)}>
          ‹
        </button>
      </div>
      <input
        className="text-input catalogue-search"
        type="search"
        placeholder="Search"
        aria-label="Search furniture"
        enterKeyHint="search"
        autoComplete="off"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setText('')
            ;(e.target as HTMLInputElement).blur()
          }
        }}
      />
      <div className="chips-wrap catalogue-cats" role="group" aria-label="Category">
        <button type="button" className="chip" aria-pressed={category === null} onClick={() => setCategory(null)}>
          All
        </button>
        {CATEGORIES.map((c) => (
          <button key={c.id} type="button" className="chip" aria-pressed={category === c.id} onClick={() => setCategory(category === c.id ? null : c.id)}>
            {c.label}
          </button>
        ))}
      </div>
      <ul className="catalogue-list">
        {entries.map((e) => (
          <li key={e.type}>
            <button type="button" className="piece-btn" aria-pressed={hand?.type === e.type} data-type={e.type} onClick={() => pick(e)}>
              <Thumb entry={e} />
              <span className="piece-name">{e.label}</span>
              <span className="piece-size">
                {fmt.format(e.size.w)} × {fmt.format(e.size.d)}
              </span>
            </button>
          </li>
        ))}
        {entries.length === 0 && <li className="catalogue-empty">Nothing found.</li>}
      </ul>
    </aside>
  )
}
