const KEY = 'design.help.closed.v5'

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
          <dd>Select tool: one finger on empty paper moves the view</dd>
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
          <dt>Selecting and moving</dt>
          <dd>
            <kbd>V</kbd> select · <kbd>L</kbd> wall · <kbd>G</kbd> snap on/off
          </dd>
          <dd>Drag a wall to slide it · drag its end squares to move a corner</dd>
          <dd>Drag a box: rightwards selects walls inside, leftwards walls it touches · <kbd>Shift</kbd> adds</dd>
          <dd>
            Arrows nudge · <kbd>Delete</kbd> · <kbd>Ctrl</kbd>+<kbd>Z</kbd> undo · <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> redo
          </dd>
        </dl>
        <dl>
          <dt>Rooms, doors, more</dt>
          <dd>
            <kbd>R</kbd> room rectangle: two corners, or type <kbd>3400</kbd> <kbd>x</kbd> <kbd>2800</kbd> <kbd>Enter</kbd>
          </dd>
          <dd>
            <kbd>O</kbd> doors and windows: tap a wall · <kbd>C</kbd> column · <kbd>M</kbd> measure · <kbd>N</kbd> note
          </dd>
          <dd>Rooms are found from closed walls: tap inside one (Select) to name it; drag its label to move it</dd>
          <dd>Layers: import a plan picture to trace (then Set scale with a length you know); show, hide or lock each kind of thing</dd>
        </dl>
        <dl>
          <dt>Furniture</dt>
          <dd>
            <kbd>P</kbd> furniture: pick a piece in the catalogue, then tap the plan
          </dd>
          <dd>Put down near a wall, a piece turns its back to it · moved, it keeps its angle and goes flush to a wall it’s square to · small things sit on desks</dd>
          <dd>
            <kbd>Q</kbd> <kbd>E</kbd> turn 15° (<kbd>Shift</kbd> 90°) · drag the side dots to resize · <kbd>Ctrl</kbd>+<kbd>D</kbd> duplicate
          </dd>
          <dd>Tap a selected piece again to pick the one under it · Lift 0 stands a small thing on the floor</dd>
          <dd>Layers: Drawing or Presentation style</dd>
        </dl>
        <dl>
          <dt>Elevations</dt>
          <dd>Elevations opens the room's walls beside the plan · tap a room to show it</dd>
          <dd>‹ › walk round the room · drag the divider to share the space</dd>
          <dd>Tap selects, tap again for what is behind · drag elsewhere pans · wheel or pinch zooms</dd>
          <dd>Select: drag a piece along the wall (a hung one like a shelf up and down too) · drag a window sideways or up and down, a door sideways · <kbd>Alt</kbd> drags without snapping</dd>
          <dd>Dimensions show on each wall · Layers: Furniture heights</dd>
        </dl>
        <dl>
          <dt>Files</dt>
          <dd>
            <kbd>Ctrl</kbd>+<kbd>S</kbd> save · <kbd>Ctrl</kbd>+<kbd>O</kbd> open
          </dd>
          <dd>Save your project files in your cloud folder; this browser keeps a copy of the last drawing</dd>
          <dd>iPad: Save → Save to Files</dd>
        </dl>
      </div>
    </aside>
  )
}
