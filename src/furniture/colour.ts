import { materialColour } from '../model/project'
import type { Furniture, MaterialId } from '../model/types'
import { entryOf } from './catalogue'
import type { Slot } from './kit'

/** The colour a part is tinted with in the presentation style (D-041, D-045), in plan and in elevations (D-083). */
export function partColour(f: Furniture | undefined, slot: Slot): string {
  if (slot !== 'main' && slot !== 'frame' && slot !== 'fabric') return materialColour(slot)
  const chosen: MaterialId | undefined = f?.materials[slot] ?? (f ? entryOf(f.type).slots[slot]?.default : undefined)
  return chosen ? materialColour(chosen) : '#ffffff'
}
