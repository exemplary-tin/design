import { applyPatches, enablePatches, produce, produceWithPatches } from 'immer'
import type { Patch } from 'immer'
import { create } from 'zustand'
import { isEditable, layerOf } from '../commands/layers'
import { normalize } from '../commands/normalize'
import type { WallReference, WallSide } from '../commands/walls'
import type { SketchMatch } from '../furniture/match'
import type { CleanSketch } from '../furniture/sketch'
import type { Rect } from '../geometry/segment'
import type { SnapResult } from '../geometry/snap'
import type { Vec2 } from '../geometry/vec'
import { DEFAULT_WALL_HEIGHT, DEFAULT_WALL_THICKNESS, createProject } from '../model/project'
import { OPENING_TYPES } from '../model/project'
import type { Furniture, Id, NoteColor, OpeningKind, Project } from '../model/types'

enablePatches()

/**
 * Editor state. The project is changed through `commit`, which runs `normalize` and records the
 * change as an undoable step (Immer patches), or — for how it is shown (layers, plan image opacity,
 * D-032) — through `setDisplay`, which is saved with the project but is not an undo step. Everything
 * else here — tool, settings, the wall being drawn, selection — is not part of the project.
 */

export type ToolId = 'select' | 'wall' | 'room' | 'opening' | 'column' | 'furniture' | 'dimension' | 'note' | 'calibrate' | 'move-image'

export interface WallSettings {
  thickness: number
  height: number
  reference: WallReference
  /** For open chains drawn by their inside face: which side the wall body goes. */
  side: WallSide
  /** Draw invisible room dividers instead of walls. */
  separator: boolean
}

export interface OpeningSettings {
  kind: OpeningKind
  width: number
  height: number
  sill: number
}

export interface ColumnSettings {
  round: boolean
  width: number
  depth: number
}

/** The Furniture tool (D-043): the catalogue piece picked to place, and how it is turned (Q/E). */
export interface FurnitureHand {
  type: string
  rotation: number
}

export interface NoteSettings {
  mode: 'pen' | 'arrow' | 'text'
  color: NoteColor
}

/** A tool's live preview, drawn on the plan (not part of the project). */
export type Ghost =
  | { kind: 'rect'; a: Vec2; b: Vec2; typed: string }
  | { kind: 'opening'; wallId: Id; offset: number; side: 1 | -1; hinge: 'a' | 'b' }
  | { kind: 'column'; at: Vec2 }
  | { kind: 'dimension'; a: Vec2; b: Vec2 | null; offset: number; cursor: Vec2 }
  | { kind: 'stroke'; points: Vec2[] }
  | { kind: 'calibrate'; a: Vec2 | null; cursor: Vec2 | null }
  | { kind: 'text'; at: Vec2 }
  /** The piece about to be placed, where it would go (snapped). */
  | { kind: 'furniture'; piece: Furniture }
  /** A furniture sketch being drawn (D-054). */
  | { kind: 'sketch'; points: Vec2[] }

/** After a sketch (D-057): the tidied outline and the catalogue pieces that match it, waiting for a choice. */
export interface SketchCard {
  clean: CleanSketch
  matches: SketchMatch[]
}

/** The chain of walls being drawn, before it is committed. */
export interface WallDraft {
  points: Vec2[]
  /** Where the next corner would land (pointer position after snapping). */
  next: SnapResult | null
  /** Length being typed, as text. */
  typed: string
  /** The wall (or corner) the chain started on, so its first wall can join it. */
  startRef?: string
}

/** The file the drawing was last saved to or opened from. */
export interface FileState {
  name: string | null
  /** Chrome/Edge only: where Save writes back to. */
  handle: FileSystemFileHandle | null
  /** When it was last saved to (or opened from) that file, ms. */
  savedAt: number | null
}

export interface Notice {
  text: string
  kind: 'info' | 'error'
  /** Optional action button. */
  action?: { label: string; run: () => void }
}

interface HistoryEntry {
  label: string
  redo: Patch[]
  undo: Patch[]
}

export interface EditorState {
  project: Project
  past: HistoryEntry[]
  future: HistoryEntry[]
  tool: ToolId
  /** The Snap switch (D-020). */
  snap: boolean
  /** Alt held on a keyboard: snapping off while held. */
  snapSuspended: boolean
  wall: WallSettings
  opening: OpeningSettings
  column: ColumnSettings
  note: NoteSettings
  /** The Furniture tool: the piece picked in the catalogue, waiting to be placed. */
  hand: FurnitureHand | null
  /** The Sketch tile is picked (D-054): the Pencil or the mouse sketches furniture. */
  sketching: boolean
  /** The card after a sketch, while it waits for a choice. */
  sketch: SketchCard | null
  /** The catalogue panel is folded away. */
  catalogueFolded: boolean
  ghost: Ghost | null
  /** Set-scale: the two points picked on the plan image, waiting for the real length. */
  calibration: { a: Vec2; b: Vec2 } | null
  draft: WallDraft | null
  /** Where a new chain would start (shown before the first tap). */
  cursorSnap: SnapResult | null
  selection: Id[]
  /** Set once an Apple Pencil (or other pen) is used: from then on fingers only pan and select. */
  penSeen: boolean
  /** While dragging walls or corners: the project as it would be, drawn instead of `project`. */
  preview: Project | null
  /** The selection box being dragged, in plan mm; `touching` selects walls it touches, else walls inside. */
  box: (Rect & { touching: boolean }) | null
  /** What the pointer is over in the Select tool. */
  hover: { kind: 'wall' | 'handle' | 'item'; id: Id } | null
  file: FileState
  /** When the drawing last changed after its last save (null: nothing unsaved). */
  unsavedSince: number | null
  /** When the drawing last changed at all (for autosave). */
  changedAt: number
  notice: Notice | null
  /** Bumped when a different drawing is loaded, so the plan fits its view to it. */
  fitRequest: number

  commit(label: string, recipe: (p: Project) => void): void
  /** Change how the drawing is shown (layers, image opacity): saved with it, not an undo step (D-032). */
  setDisplay(recipe: (p: Project) => void): void
  undo(): void
  redo(): void
  setTool(tool: ToolId): void
  setSnap(on: boolean): void
  setSnapSuspended(on: boolean): void
  setWall(settings: Partial<WallSettings>): void
  setOpening(settings: Partial<OpeningSettings>): void
  setColumn(settings: Partial<ColumnSettings>): void
  setNote(settings: Partial<NoteSettings>): void
  setHand(hand: FurnitureHand | null): void
  setSketching(on: boolean): void
  setSketch(card: SketchCard | null): void
  setCatalogueFolded(folded: boolean): void
  setGhost(ghost: Ghost | null): void
  setCalibration(c: EditorState['calibration']): void
  setDraft(draft: WallDraft | null): void
  setCursorSnap(s: SnapResult | null): void
  select(ids: Id[]): void
  notePen(): void
  setPreview(p: Project | null): void
  setBox(box: EditorState['box']): void
  setHover(hover: EditorState['hover']): void
  /** Replace the drawing (open a file, restore, new): history, selection and drawing state reset. */
  loadProject(project: Project, opts: { file: FileState; unsavedSince: number | null; changedAt?: number }): void
  /** The drawing was saved to `file`; `stillUnsavedSince` if it changed while saving. */
  markSaved(file: FileState, stillUnsavedSince?: number | null): void
  notify(notice: Notice | null): void
}

// What the plan showed used to be remembered per device; it is saved in the project now (D-032).
try {
  if (typeof window !== 'undefined') window.localStorage.removeItem('design.view.v1')
} catch {
  // Storage unavailable: nothing to tidy up.
}

export const useEditor = create<EditorState>()((set, get) => ({
  project: createProject(),
  past: [],
  future: [],
  tool: 'wall',
  snap: true,
  snapSuspended: false,
  wall: { thickness: DEFAULT_WALL_THICKNESS, height: DEFAULT_WALL_HEIGHT, reference: 'centre', side: 'right', separator: false },
  opening: { kind: 'door', width: OPENING_TYPES.door.width, height: OPENING_TYPES.door.height, sill: OPENING_TYPES.door.sill },
  column: { round: false, width: 400, depth: 400 },
  note: { mode: 'pen', color: 'red' },
  hand: null,
  sketching: false,
  sketch: null,
  catalogueFolded: false,
  ghost: null,
  calibration: null,
  draft: null,
  cursorSnap: null,
  selection: [],
  penSeen: false,
  preview: null,
  box: null,
  hover: null,
  file: { name: null, handle: null, savedAt: null },
  unsavedSince: null,
  changedAt: Date.now(),
  notice: null,
  fitRequest: 0,

  commit(label, recipe) {
    const base = get().project
    const [next, redo, undo] = produceWithPatches(base, (draft) => {
      recipe(draft)
      normalize(draft, base)
    })
    if (redo.length === 0) {
      set({ preview: null })
      return
    }
    const now = Date.now()
    set((s) => ({
      project: next,
      past: [...s.past, { label, redo, undo }],
      future: [],
      selection: s.selection.filter((id) => exists(next, id)),
      preview: null,
      changedAt: now,
      unsavedSince: s.unsavedSince ?? now,
    }))
  },

  setDisplay(recipe) {
    const s = get()
    const project = produce(s.project, recipe)
    if (project === s.project) return
    const now = Date.now()
    set({
      project,
      // Things on a layer just hidden or locked can't stay selected.
      selection: s.selection.filter((id) => selectable(project, id)),
      hover: null,
      changedAt: now,
      unsavedSince: s.unsavedSince ?? now,
    })
  },

  undo() {
    const s = get()
    const entry = s.past.at(-1)
    if (!entry) return
    const project = applyPatches(s.project, entry.undo)
    const now = Date.now()
    set({
      project,
      past: s.past.slice(0, -1),
      future: [...s.future, entry],
      selection: s.selection.filter((id) => exists(project, id)),
      changedAt: now,
      unsavedSince: s.unsavedSince ?? now,
    })
  },

  redo() {
    const s = get()
    const entry = s.future.at(-1)
    if (!entry) return
    const project = applyPatches(s.project, entry.redo)
    const now = Date.now()
    set({
      project,
      past: [...s.past, entry],
      future: s.future.slice(0, -1),
      selection: s.selection.filter((id) => exists(project, id)),
      changedAt: now,
      unsavedSince: s.unsavedSince ?? now,
    })
  },

  setTool(tool) {
    const { project, selection } = get()
    set({
      tool,
      draft: null,
      cursorSnap: null,
      preview: null,
      box: null,
      hover: null,
      ghost: null,
      calibration: null,
      hand: null,
      sketching: false,
      sketch: null,
      // Select keeps the selection; the Furniture tool keeps the furniture in it (D-043).
      selection: tool === 'select' ? selection : tool === 'furniture' ? selection.filter((id) => project.furniture[id]) : [],
    })
  },
  setSnap(on) {
    set({ snap: on })
  },
  setSnapSuspended(on) {
    if (get().snapSuspended !== on) set({ snapSuspended: on })
  },
  setWall(settings) {
    set((s) => ({ wall: { ...s.wall, ...settings } }))
  },
  setOpening(settings) {
    set((s) => ({ opening: { ...s.opening, ...settings } }))
  },
  setColumn(settings) {
    set((s) => ({ column: { ...s.column, ...settings } }))
  },
  setNote(settings) {
    set((s) => ({ note: { ...s.note, ...settings } }))
  },
  setHand(hand) {
    // Picking a catalogue piece puts the sketch pencil down (D-054).
    set(hand ? { hand, ghost: null, sketching: false, sketch: null } : { hand, ghost: null })
  },
  setSketching(sketching) {
    set({ sketching, sketch: null, hand: null, ghost: null })
  },
  setSketch(sketch) {
    set({ sketch })
  },
  setCatalogueFolded(catalogueFolded) {
    set({ catalogueFolded })
  },
  setGhost(ghost) {
    set({ ghost })
  },
  setCalibration(calibration) {
    set({ calibration })
  },
  setDraft(draft) {
    set({ draft })
  },
  setCursorSnap(cursorSnap) {
    set({ cursorSnap })
  },
  select(ids) {
    set({ selection: ids })
  },
  notePen() {
    if (!get().penSeen) set({ penSeen: true })
  },
  setPreview(preview) {
    set({ preview })
  },
  setBox(box) {
    set({ box })
  },
  setHover(hover) {
    const h = get().hover
    if (h?.kind !== hover?.kind || h?.id !== hover?.id) set({ hover })
  },
  loadProject(project, { file, unsavedSince, changedAt }) {
    set({
      project,
      past: [],
      future: [],
      selection: [],
      draft: null,
      cursorSnap: null,
      preview: null,
      box: null,
      hover: null,
      ghost: null,
      hand: null,
      sketching: false,
      sketch: null,
      calibration: null,
      file,
      unsavedSince,
      changedAt: changedAt ?? Date.now(),
      fitRequest: get().fitRequest + 1,
    })
  },
  markSaved(file, stillUnsavedSince = null) {
    set({ file, unsavedSince: stillUnsavedSince })
  },
  notify(notice) {
    set({ notice })
  },
}))

/** Is there anything on the drawing yet? */
export const isEmpty = (p: Project) => Object.keys(p.walls).length === 0

/** Is snapping in effect right now (the switch is on and Alt isn't held)? */
export const snapActive = (s: Pick<EditorState, 'snap' | 'snapSuspended'>) => s.snap && !s.snapSuspended

/** Does the project still have this wall, opening, room, column, piece of furniture, dimension or note? */
function exists(p: Project, id: Id): boolean {
  return id in p.walls || id in p.openings || id in p.rooms || id in p.columns || id in p.furniture || id in p.dimensions || id in p.notes
}

/** Can this be selected: it exists, on a layer that is shown and unlocked (D-032)? */
function selectable(p: Project, id: Id): boolean {
  const layer = layerOf(p, id)
  return layer !== null && isEditable(p, layer)
}
