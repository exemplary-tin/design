import type { ReactNode } from 'react'
import { useEditor } from '../store/editor'
import type { ToolId } from '../store/editor'
import { switchTool, toolBlocked } from '../tools'

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

const TOOLS: { id: ToolId; label: string; key: string; icon: ReactNode }[] = [
  { id: 'select', label: 'Select', key: 'V', icon: <path d="M7 3l11 9-5.2.6 3.4 6.6-2.3 1.2-3.4-6.7L7 17.5z" fill="currentColor" /> },
  { id: 'wall', label: 'Wall', key: 'L', icon: <path d="M3 6h18v4H3zM3 14h8v4H3zM15 14h6v4h-6z" fill="currentColor" /> },
  { id: 'room', label: 'Room', key: 'R', icon: <path d="M3 3h18v18H3zM6 6v12h12V6z" fill="currentColor" fillRule="evenodd" /> },
  {
    id: 'opening',
    label: 'Door',
    key: 'O',
    icon: (
      <>
        <path d="M2 21h5M17 21h5" {...stroke} strokeWidth={3} />
        <path d="M7 21V8M7 8a13 13 0 0 1 10 13" {...stroke} />
      </>
    ),
  },
  { id: 'column', label: 'Column', key: 'C', icon: <path d="M7 7h10v10H7z" fill="currentColor" /> },
  {
    id: 'furniture',
    label: 'Furniture',
    key: 'P',
    icon: (
      <>
        <path d="M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4" {...stroke} />
        <path d="M3 13a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v4H3zM5 17v2M19 17v2" {...stroke} />
      </>
    ),
  },
  { id: 'dimension', label: 'Measure', key: 'M', icon: <path d="M3 8v8M21 8v8M3 12h18M6 9l-3 3 3 3M18 9l3 3-3 3" {...stroke} /> },
  { id: 'note', label: 'Note', key: 'N', icon: <path d="M4 20c3-1 5-6 8-6s2 4 5 4 3-6 3-9M4 20l1-4" {...stroke} /> },
]

/** The tools, down the left side. A tool whose layer is hidden or locked is greyed out (D-032). */
export function ToolStrip() {
  const tool = useEditor((s) => s.tool)
  const project = useEditor((s) => s.project)
  return (
    <nav className="tool-strip" aria-label="Tools">
      {TOOLS.map((t) => (
        <button
          key={t.id}
          type="button"
          className={toolBlocked(project, t.id) ? 'tool-btn is-blocked' : 'tool-btn'}
          aria-pressed={tool === t.id}
          title={`${t.label} (${t.key})${toolBlocked(project, t.id) ? ` — its layer is ${toolBlocked(project, t.id)!.reason}` : ''}`}
          onClick={() => switchTool(t.id)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {t.icon}
          </svg>
          <span>{t.label}</span>
        </button>
      ))}
    </nav>
  )
}
