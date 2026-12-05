import { useEffect, useState } from 'react'
import { parseLength } from '../geometry/snap'

interface Props {
  label: string
  value: number
  onCommit: (mm: number) => void
  /** Unit shown after the field. */
  unit?: string
  id?: string
  testId?: string
}

/**
 * A millimetre field that commits once, on Enter or when it loses focus (one undo step), and accepts
 * "3600", "3,600" or "3.6m". On the iPad it brings up the number keyboard.
 */
export function NumberField({ label, value, onCommit, unit = 'mm', id, testId }: Props) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const commit = () => {
    const mm = parseLength(text)
    if (mm && mm !== value) onCommit(mm)
    else setText(String(value))
  }
  return (
    <label className="num-field">
      <span className="num-label">{label}</span>
      <input
        id={id}
        data-testid={testId}
        type="text"
        inputMode="decimal"
        enterKeyHint="done"
        autoComplete="off"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          if (e.key === 'Escape') {
            setText(String(value))
            ;(e.target as HTMLInputElement).blur()
          }
        }}
      />
      <span className="num-unit">{unit}</span>
    </label>
  )
}
