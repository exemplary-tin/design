import type { ElevationPane } from '../store/editor'

/** Each computer and iPad remembers its own elevation pane: open or closed, its size and the last wall (D-071). */
const KEY = 'design.elevations.v1'

export function loadElevationPrefs(): Partial<ElevationPane> {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return {}
    const v = JSON.parse(raw) as Record<string, unknown>
    const out: Partial<ElevationPane> = {}
    if (typeof v.open === 'boolean') out.open = v.open
    if (typeof v.share === 'number' && v.share >= 0.2 && v.share <= 0.8) out.share = v.share
    if (typeof v.roomId === 'string') out.roomId = v.roomId
    if (typeof v.look === 'number' && Number.isFinite(v.look)) out.look = v.look
    return out
  } catch {
    return {} // storage unavailable or unreadable: the pane starts closed
  }
}

export function saveElevationPrefs(e: ElevationPane) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ open: e.open, share: e.share, roomId: e.roomId, look: e.look }))
  } catch {
    // Storage unavailable (private mode): the pane just starts closed next time.
  }
}
