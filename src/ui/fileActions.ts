import { produce } from 'immer'
import { normalize } from '../commands/normalize'
import { askToKeepStorage, readAutosave, writeAutosave } from '../io/autosave'
import { SaveCancelled, hasFilePickers, pickProjectFile, readProjectFile, saveProject } from '../io/fileAccess'
import type { SaveTarget } from '../io/fileAccess'
import { ProjectFileError, nameFromFileName } from '../io/projectFile'
import { createProject } from '../model/project'
import { isEmpty, useEditor } from '../store/editor'

/** Save, Open, New, and restoring the last drawing when the app opens (D-024). */

const time = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })

function hasUnsavedWork(): boolean {
  const s = useEditor.getState()
  return s.unsavedSince !== null && !isEmpty(s.project)
}

export async function save(saveAs = false) {
  const s = useEditor.getState()
  const startedAt = s.changedAt
  try {
    const r = await saveProject(s.project, s.file.handle, saveAs)
    const now = useEditor.getState()
    // Keep "unsaved" if the drawing changed while the save dialog was open.
    now.markSaved({ name: r.fileName, handle: r.handle, savedAt: Date.now() }, now.changedAt !== startedAt ? now.changedAt : null)
    const where = r.how === 'file' ? `Saved to ${r.fileName}` : r.how === 'shared' ? `Shared ${r.fileName} — keep it in your cloud folder` : `Downloaded ${r.fileName}`
    now.notify({ text: where, kind: 'info' })
  } catch (e) {
    if (e instanceof SaveCancelled) return
    useEditor.getState().notify({ text: `Couldn't save: ${e instanceof Error ? e.message : String(e)}`, kind: 'error' })
  }
}

/**
 * The hidden file input used to open files where the browser has no file picker of its own (iPad
 * Safari): it must be clicked directly inside the tap, or Safari ignores it.
 */
let openInput: HTMLInputElement | null = null
export function registerOpenInput(el: HTMLInputElement | null) {
  openInput = el
}

/** Open: ask before discarding unsaved work, then show the file picker. Call from a click or key press. */
export function requestOpen() {
  if (hasUnsavedWork() && !window.confirm('Open another project? Changes not saved to a file will be lost.')) return
  if (hasFilePickers) {
    void pickProjectFile()
      .then((file) => openChosenFile(file, file.handle ?? null))
      .catch((e) => {
        if (!(e instanceof SaveCancelled)) reportOpenError(e)
      })
  } else if (openInput) {
    openInput.value = ''
    openInput.click()
  }
}

function reportOpenError(e: unknown) {
  const text = e instanceof ProjectFileError ? e.message : `Couldn't open the file: ${e instanceof Error ? e.message : String(e)}`
  useEditor.getState().notify({ text, kind: 'error' })
}

/** Load a file the owner picked. Warns if this browser holds newer changes to the same project. */
export async function openChosenFile(file: File, handle: SaveTarget) {
  try {
    const r = await readProjectFile(file, handle)
    const s = useEditor.getState()
    const newerHere =
      s.project.projectId === r.project.projectId && s.unsavedSince !== null && (r.savedAt === null || s.changedAt > r.savedAt)
    if (
      newerHere &&
      !window.confirm(
        `This browser has newer changes to this project (from ${time(s.changedAt)}) than the file` +
          `${r.savedAt ? ` (saved ${time(r.savedAt)})` : ''}. Open the file anyway?`,
      )
    ) {
      return
    }
    // Rooms are found from the walls: an older file gets its rooms here.
    const project = produce(r.project.name ? r.project : { ...r.project, name: nameFromFileName(r.fileName) }, normalize)
    s.loadProject(project, { file: { name: r.fileName, handle: r.handle, savedAt: r.savedAt ?? Date.now() }, unsavedSince: null })
    s.notify({ text: r.migratedFrom === 1 ? `Opened ${r.fileName} (from an earlier version: rooms were found from its walls)` : `Opened ${r.fileName}`, kind: 'info' })
  } catch (e) {
    reportOpenError(e)
  }
}

export function newProject() {
  if (hasUnsavedWork() && !window.confirm('Start a new project? Changes not saved to a file will be lost.')) return
  useEditor.getState().loadProject(createProject(), { file: { name: null, handle: null, savedAt: null }, unsavedSince: null })
  useEditor.getState().notify(null)
}

export function rename(name: string) {
  const clean = name.trim() || 'Untitled'
  if (clean !== useEditor.getState().project.name) useEditor.getState().commit('Rename project', (p) => void (p.name = clean))
}

/** When the app opens: bring back the last drawing from this browser, then keep autosaving. */
export async function startAutosave(): Promise<() => void> {
  void askToKeepStorage()
  const entry = await readAutosave()
  if (entry && !isEmpty(entry.project)) {
    const unsaved = entry.fileSavedAt !== null && entry.changedAt <= entry.fileSavedAt ? null : entry.changedAt
    useEditor.getState().loadProject(produce(entry.project, normalize), {
      file: { name: entry.fileName, handle: entry.handle ?? null, savedAt: entry.fileSavedAt },
      unsavedSince: unsaved,
      changedAt: entry.changedAt,
    })
    useEditor.getState().notify({
      text: 'Restored your last drawing from this browser',
      kind: 'info',
      action: { label: 'New project', run: newProject },
    })
  }

  let timer = 0
  const write = () => {
    window.clearTimeout(timer)
    timer = 0
    const s = useEditor.getState()
    void writeAutosave({ project: s.project, changedAt: s.changedAt, fileName: s.file.name, fileSavedAt: s.file.savedAt, handle: s.file.handle })
  }
  const unsubscribe = useEditor.subscribe((s, prev) => {
    if (s.project !== prev.project || s.file !== prev.file) {
      window.clearTimeout(timer)
      timer = window.setTimeout(write, 800)
    }
  })
  const flush = () => {
    if (timer) write()
  }
  const onHide = () => {
    if (document.visibilityState === 'hidden') flush()
  }
  document.addEventListener('visibilitychange', onHide)
  window.addEventListener('pagehide', flush)
  return () => {
    unsubscribe()
    flush()
    document.removeEventListener('visibilitychange', onHide)
    window.removeEventListener('pagehide', flush)
  }
}
