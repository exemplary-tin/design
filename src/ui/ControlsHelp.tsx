const KEY = 'design.help.closed.v2'

export function helpWasClosed(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function rememberHelpClosed() {
  try {
    localStorage.setItem(KEY, '1')
  } catch {
    // Storage unavailable (private mode): the panel just opens again next time.
  }
}

interface Props {
  onClose: () => void
}

/** How to move around and draw walls, on a computer and on the iPad. */
export function ControlsHelp({ onClose }: Props) {
  return (
    <aside className="help" aria-label="Controls">
      <div className="help-head">
        <h2>Controls</h2>
        <button type="button" className="help-close" aria-label="Close controls" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="help-cols">
        <dl>
          <dt>Moving around</dt>
          <dd>
            <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> move · <kbd>Shift</kbd> faster · <kbd>F</kbd> fit
          </dd>
          <dd>Wheel or pinch zooms · middle-drag or <kbd>Space</kbd>+drag pans</dd>
          <dd>iPad: two fingers pinch and move</dd>
        </dl>
        <dl>
          <dt>Drawing walls</dt>
          <dd>Tap each corner, or drag to draw one wall</dd>
          <dd>Type a length, then <kbd>Enter</kbd></dd>
          <dd>Tap the first corner to close a room · <kbd>Esc</kbd> or Done stops</dd>
          <dd>
            <kbd>Backspace</kbd> removes the last corner · hold <kbd>Alt</kbd> to draw freely
          </dd>
        </dl>
        <dl>
          <dt>Editing</dt>
          <dd>
            <kbd>V</kbd> select · <kbd>L</kbd> wall · <kbd>G</kbd> snap on/off
          </dd>
          <dd>Select a wall to change its length, thickness or height</dd>
          <dd>
            <kbd>Ctrl</kbd>+<kbd>Z</kbd> undo · <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> redo · <kbd>Delete</kbd>
          </dd>
        </dl>
      </div>
    </aside>
  )
}
