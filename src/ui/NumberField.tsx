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
  /** 0 is a value too (a lift, an angle); otherwise lengths must be more than 0. */
  allowZero?: boolean
}

/**
 * A millimetre field that commits once, on Enter or when it loses focus (one undo step), and accepts
 * "3600", "3,600" or "3.6m". On the iPad it brings up the number keyboard.
 */
export function NumberField({ label, value, onCommit, unit = 'mm', id, testId, allowZero = false }: Props) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const commit = () => {
    const mm = allowZero && /^\s*0*(\.0*)?\s*(mm|m)?\s*$/i.test(text) && /\d/.test(text) ? 0 : parseLength(text)
    if (mm !== null && mm !== value) onCommit(mm)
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
