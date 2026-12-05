import { fileOpen, fileSave, supported as canSaveInPlace } from 'browser-fs-access'
import type { Project } from '../model/types'
import { fileNameFor, parseProjectFile, serializeProject } from './projectFile'
import type { SavedFile } from './projectFile'

/**
 * Saving and opening project files on each kind of device (D-010):
 *  - Chrome / Edge on a computer: the first Save asks where; later Saves write back to the same file.
 *  - iPad (and other browsers that can share files): Save opens the share sheet, so the owner can
 *    pick "Save to Files" and their cloud folder. Each Save makes a new copy (Safari can't overwrite).
 *  - Anything else: the file downloads.
 * Open always uses a file picker.
 */

export type SaveTarget = FileSystemFileHandle | null

export interface SaveResult {
  /** Where later Saves can write back to (Chrome/Edge only). */
  handle: SaveTarget
  /** How it was saved, for the message shown afterwards. */
  how: 'file' | 'shared' | 'downloaded'
  fileName: string
}

export class SaveCancelled extends Error {}

const PICKER = { description: 'Design project', extensions: ['.json'], mimeTypes: ['application/json'], id: 'design-projects' }

export async function saveProject(project: Project, handle: SaveTarget, saveAs: boolean): Promise<SaveResult> {
  const fileName = fileNameFor(project.name)
  const text = serializeProject(project, new Date(), __BUILD_SHA__)
  const blob = new Blob([text], { type: 'application/json' })

  if (!canSaveInPlace) {
    const file = new File([blob], fileName, { type: 'application/json' })
    if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: project.name })
        return { handle: null, how: 'shared', fileName }
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') throw new SaveCancelled()
        // Sharing failed for another reason: fall back to a download below.
      }
    }
  }

  try {
    const saved = await fileSave(blob, { ...PICKER, fileName }, saveAs ? null : handle, false)
    return { handle: saved ?? null, how: canSaveInPlace ? 'file' : 'downloaded', fileName: saved?.name ?? fileName }
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw new SaveCancelled()
    throw e
  }
}

export interface OpenResult extends SavedFile {
  handle: SaveTarget
  fileName: string
}

/** Chrome / Edge: pick a project file with the browser's own picker. Throws SaveCancelled if dismissed. */
export async function pickProjectFile(): Promise<File & { handle?: FileSystemFileHandle }> {
  try {
    return await fileOpen(PICKER)
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw new SaveCancelled()
    throw e
  }
}

/** Reads a chosen file as a project. Throws ProjectFileError for a bad file. */
export async function readProjectFile(file: File, handle: SaveTarget = null): Promise<OpenResult> {
  const parsed = parseProjectFile(await file.text())
  return { ...parsed, handle, fileName: file.name }
}

/** Whether this browser has its own file pickers (Chrome / Edge on a computer). */
export const hasFilePickers = canSaveInPlace
