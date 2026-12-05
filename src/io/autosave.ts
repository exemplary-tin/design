import { createStore, del, get, set } from 'idb-keyval'
import type { Project } from '../model/types'
import { parseProjectFile, serializeProject } from './projectFile'

/**
 * The browser's copy of the current drawing (one per device, D-026): a safety net, not the real
 * storage. Kept in IndexedDB; restored automatically when the app opens (D-024).
 */
const store = (() => {
  try {
    return createStore('design', 'autosave')
  } catch {
    return null
  }
})()
const KEY = 'current'

export interface AutosaveEntry {
  project: Project
  /** When the drawing last changed (ms). */
  changedAt: number
  /** The file it was last saved to or opened from, if any. */
  fileName: string | null
  /** When it was last saved to that file (ms), if ever. */
  fileSavedAt: number | null
  /** Chrome/Edge: the file itself, so Save can write back to it after a reload. */
  handle?: FileSystemFileHandle | null
}

interface Stored {
  file: string
  changedAt: number
  fileName: string | null
  fileSavedAt: number | null
  handle?: FileSystemFileHandle | null
}

export async function writeAutosave(entry: AutosaveEntry): Promise<void> {
  if (!store) return
  const value: Stored = {
    file: serializeProject(entry.project, new Date(entry.changedAt), __BUILD_SHA__),
    changedAt: entry.changedAt,
    fileName: entry.fileName,
    fileSavedAt: entry.fileSavedAt,
    handle: entry.handle ?? null,
  }
  try {
    await set(KEY, value, store)
  } catch {
    try {
      await set(KEY, { ...value, handle: null }, store) // a browser that can't store the file handle
    } catch {
      // Storage unavailable or full: autosave is only a safety net.
    }
  }
}

export async function readAutosave(): Promise<AutosaveEntry | null> {
  if (!store) return null
  try {
    const value = (await get(KEY, store)) as Stored | undefined
    if (!value) return null
    const { project } = parseProjectFile(value.file)
    return { project, changedAt: value.changedAt, fileName: value.fileName, fileSavedAt: value.fileSavedAt, handle: value.handle ?? null }
  } catch {
    return null
  }
}

export async function clearAutosave(): Promise<void> {
  if (!store) return
  try {
    await del(KEY, store)
  } catch {
    // Nothing to clear.
  }
}

/** Ask the browser not to clear this site's storage on its own (Safari otherwise may, after 7 days). */
export async function askToKeepStorage(): Promise<void> {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist()
  } catch {
    // Not supported: the home-screen app is the other protection on the iPad.
  }
}
