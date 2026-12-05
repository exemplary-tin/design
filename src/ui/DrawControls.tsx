import { useEditor } from '../store/editor'
import { confirmTyped, finishWalls, removeLastCorner, setTypedLength } from '../tools/wallTool'

/**
 * The length field (it brings up the iPad's number keyboard), Undo corner and Done. Always shown in
 * the settings bar — greyed out until a wall is being drawn — so the plan never changes size mid-gesture.
 */
export function DrawControls() {
  const draft = useEditor((s) => s.draft)
  const off = draft === null
  return (
    <div className="draw-controls" role="group" aria-label="Drawing walls" data-drawing={!off}>
      <label className="draw-len" title="Type a length and press Enter (3600 = 3,600 mm; 3.6m also works)">
        <span>Length</span>
        <input
          data-testid="typed-length"
          type="text"
          inputMode="decimal"
          enterKeyHint="go"
          autoComplete="off"
          placeholder="type"
          disabled={off}
          value={draft?.typed ?? ''}
          onChange={(e) => setTypedLength(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              confirmTyped()
            }
          }}
        />
        <span className="num-unit">mm</span>
      </label>
      <button type="button" className="chip" disabled={off} onClick={removeLastCorner}>
        Undo corner
      </button>
      <button type="button" className="chip primary" disabled={off} onClick={finishWalls}>
        Done
      </button>
    </div>
  )
}
