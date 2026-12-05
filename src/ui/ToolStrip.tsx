import { useEditor } from '../store/editor'
import type { ToolId } from '../store/editor'
import { switchTool } from '../tools'

const TOOLS: { id: ToolId; label: string; key: string; icon: string }[] = [
  { id: 'select', label: 'Select', key: 'V', icon: 'M7 3l11 9-5.2.6 3.4 6.6-2.3 1.2-3.4-6.7L7 17.5z' },
  { id: 'wall', label: 'Wall', key: 'L', icon: 'M3 6h18v4H3zM3 14h8v4H3zM15 14h6v4h-6z' },
]

/** The tools, down the left side. */
export function ToolStrip() {
  const tool = useEditor((s) => s.tool)
  return (
    <nav className="tool-strip" aria-label="Tools">
      {TOOLS.map((t) => (
        <button
          key={t.id}
          type="button"
          className="tool-btn"
          aria-pressed={tool === t.id}
          title={`${t.label} (${t.key})`}
          onClick={() => switchTool(t.id)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={t.icon} />
          </svg>
          <span>{t.label}</span>
        </button>
      ))}
    </nav>
  )
}
