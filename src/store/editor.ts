import { applyPatches, enablePatches, produceWithPatches } from 'immer'
import type { Patch } from 'immer'
import { create } from 'zustand'
import { normalize } from '../commands/normalize'
import type { WallReference, WallSide } from '../commands/walls'
import type { Rect } from '../geometry/segment'
import type { SnapResult } from '../geometry/snap'
import type { Vec2 } from '../geometry/vec'
import { DEFAULT_WALL_HEIGHT, DEFAULT_WALL_THICKNESS, createProject } from '../model/project'
import type { Id, Project } from '../model/types'

enablePatches()

/**
 * Editor state. The project is changed only through `commit`, which runs `normalize` and records the
 * change as an undoable step (Immer patches). Everything else here — tool, settings, the wall being
 * drawn, selection — is not part of the history.
 */

export type ToolId = 'select' | 'wall'

export interface WallSettings {
  thickness: number
  height: number
  reference: WallReference
  /** For open chains drawn by their inside face: which side the wall body goes. */
  side: WallSide
}

/** The chain of walls being drawn, before it is committed. */
export interface WallDraft {
  points: Vec2[]
  /** Where the next corner would land (pointer position after snapping). */
  next: SnapResult | null
  /** Length being typed, as text. */
  typed: string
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
  hover: { kind: 'wall' | 'handle'; id: Id } | null
  file: FileState
  /** When the drawing last changed after its last save (null: nothing unsaved). */
  unsavedSince: number | null
  /** When the drawing last changed at all (for autosave). */
  changedAt: number
  notice: Notice | null
  /** Bumped when a different drawing is loaded, so the plan fits its view to it. */
  fitRequest: number

  commit(label: string, recipe: (p: Project) => void): void
  undo(): void
  redo(): void
  setTool(tool: ToolId): void
  setSnap(on: boolean): void
  setSnapSuspended(on: boolean): void
  setWall(settings: Partial<WallSettings>): void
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

export const useEditor = create<EditorState>()((set, get) => ({
  project: createProject(),
  past: [],
  future: [],
  tool: 'wall',
  snap: true,
  snapSuspended: false,
  wall: { thickness: DEFAULT_WALL_THICKNESS, height: DEFAULT_WALL_HEIGHT, reference: 'centre', side: 'right' },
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
    const [next, redo, undo] = produceWithPatches(get().project, (draft) => {
      recipe(draft)
      normalize(draft)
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
      selection: s.selection.filter((id) => id in next.walls),
      preview: null,
      changedAt: now,
      unsavedSince: s.unsavedSince ?? now,
    }))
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
      selection: s.selection.filter((id) => id in project.walls),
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
      selection: s.selection.filter((id) => id in project.walls),
      changedAt: now,
      unsavedSince: s.unsavedSince ?? now,
    })
  },

  setTool(tool) {
    set({
      tool,
      draft: null,
      cursorSnap: null,
      preview: null,
      box: null,
      hover: null,
      selection: tool === 'select' ? get().selection : [],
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
