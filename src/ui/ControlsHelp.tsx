interface Props {
  onClose: () => void
}

/** How to move around the plan, on a computer and on the iPad. */
export function ControlsHelp({ onClose }: Props) {
  return (
    <aside className="help" aria-label="Controls">
      <div className="help-head">
        <h2>Moving around</h2>
        <button type="button" className="help-close" aria-label="Close controls" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="help-cols">
        <dl>
          <dt>Computer</dt>
          <dd>
            <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> move · hold <kbd>Shift</kbd> for faster
          </dd>
          <dd>Wheel or trackpad pinch zooms at the pointer</dd>
          <dd>Drag with the left or middle button to move</dd>
          <dd>
            <kbd>+</kbd> <kbd>−</kbd> zoom · <kbd>F</kbd> fit
          </dd>
        </dl>
        <dl>
          <dt>iPad</dt>
          <dd>One finger or the Pencil drags</dd>
          <dd>Two fingers pinch to zoom and move</dd>
          <dd>+, − and Fit buttons at the bottom right</dd>
        </dl>
      </div>
      <p className="help-next">Next step: the wall tool.</p>
    </aside>
  )
}
