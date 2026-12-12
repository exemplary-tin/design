import { isDraft } from 'immer'
import type { Furniture, Outline } from '../model/types'
import { entryOf, optionsFor } from './catalogue'
import type { CatalogueEntry } from './catalogue'
import { CUSTOM, customParts } from './custom'
import { buildTemplates, mirrorX } from './kit'
import type { Part } from './kit'

/** The size and choices a piece is built at (and a custom piece's outline). */
export interface PieceSpec {
  type: string
  width: number
  depth: number
  height: number
  options: Record<string, string>
  shape?: Outline
}

/** A piece's parts: a catalogue piece from its kit of parts, a custom piece from its outline. */
function partsOf(f: PieceSpec): Part[] {
  if (f.type === CUSTOM) return customParts(f)
  return buildEntry(entryOf(f.type), f.width, f.depth, f.height, f.options)
}

/** A catalogue piece's parts at this size and with these choices (D-034: smart sizing lives in the templates). */
export function buildEntry(e: CatalogueEntry, w: number, d: number, h: number, chosen: Record<string, string>): Part[] {
  const options = optionsFor(e, chosen)
  const parts = buildTemplates(e.parts, w, d, h, options)
  // Pieces drawn for one hand are mirrored for the other (an L-desk's return on the right).
  return e.hand && options[e.hand] === 'right' ? parts.map((p) => mirrorX(p, w / 2)) : parts
}

const cache = new WeakMap<object, Part[]>()

/**
 * A piece's parts, built once per piece object (the store replaces a piece when it changes). A piece
 * being edited (an Immer draft) can still change, so it is built afresh each time.
 */
export function buildParts(f: PieceSpec): Part[] {
  if (isDraft(f)) return partsOf(f)
  let parts = cache.get(f)
  if (!parts) {
    parts = partsOf(f)
    cache.set(f, parts)
  }
  return parts
}

export type { Furniture }
