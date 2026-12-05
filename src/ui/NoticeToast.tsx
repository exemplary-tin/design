import { useEffect } from 'react'
import { useEditor } from '../store/editor'

/** Short messages at the bottom of the plan: saved, opened, restored, or what went wrong. */
export function NoticeToast() {
  const notice = useEditor((s) => s.notice)
  const notify = useEditor((s) => s.notify)
  useEffect(() => {
    if (!notice || notice.kind === 'error') return
    const t = window.setTimeout(() => notify(null), notice.action ? 9000 : 4000)
    return () => window.clearTimeout(t)
  }, [notice, notify])
  if (!notice) return null
  return (
    <div className={`toast toast-${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'} data-testid="notice">
      <span>{notice.text}</span>
      {notice.action && (
        <button
          type="button"
          className="chip"
          onClick={() => {
            notice.action!.run()
          }}
        >
          {notice.action.label}
        </button>
      )}
      <button type="button" className="toast-close" aria-label="Dismiss" onClick={() => notify(null)}>
        ×
      </button>
    </div>
  )
}
