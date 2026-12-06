import { useEffect, useRef, useState } from 'react'
import { calibrateUnderlay, setUnderlay, updateUnderlay } from '../commands/items'
import { parseLength } from '../geometry/snap'
import { dist } from '../geometry/vec'
import { ImportError, importPlanImage } from '../io/imageImport'
import type { PagePicker } from '../io/imageImport'
import { useEditor } from '../store/editor'
import { switchTool } from '../tools'
import { visibleArea } from './viewport'

/** The plan image to trace over (D-011, D-028): import, set scale, move, opacity, show, lock, remove. */
export function ImagePanel({ onClose }: { onClose: () => void }) {
  const underlay = useEditor((s) => s.project.underlay)
  const commit = useEditor((s) => s.commit)
  const notify = useEditor((s) => s.notify)
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [pages, setPages] = useState<{ count: number; resolve: (n: number | null) => void } | null>(null)

  const pickPage: PagePicker = (count) => new Promise((resolve) => setPages({ count, resolve }))

  async function onFile(file: File) {
    setBusy(true)
    try {
      const img = await importPlanImage(file, pickPage)
      if (!img) return
      // Fit the picture into the view, centred; the scale is set properly with "Set scale".
      const v = visibleArea() ?? { minX: 0, minY: 0, maxX: 10_000, maxY: 8_000 }
      const mmPerPx = Math.min(((v.maxX - v.minX) * 0.8) / img.pxWidth, ((v.maxY - v.minY) * 0.8) / img.pxHeight)
      const cx = (v.minX + v.maxX) / 2
      const cy = (v.minY + v.maxY) / 2
      commit('Import plan image', (p) =>
        setUnderlay(p, {
          src: img.src,
          pxWidth: img.pxWidth,
          pxHeight: img.pxHeight,
          x: Math.round(cx - (img.pxWidth * mmPerPx) / 2),
          y: Math.round(cy + (img.pxHeight * mmPerPx) / 2),
          mmPerPx,
          rotation: 0,
          opacity: 0.5,
          locked: false,
          visible: true,
          fileName: img.fileName,
        }),
      )
      notify({ text: 'Plan image added. Next: Set scale, using a length you know.', kind: 'info', action: { label: 'Set scale', run: startCalibrate } })
    } catch (e) {
      notify({ text: e instanceof ImportError ? e.message : `Couldn't import the picture: ${e instanceof Error ? e.message : String(e)}`, kind: 'error' })
    } finally {
      setBusy(false)
    }
  }

  function startCalibrate() {
    switchTool('calibrate')
    onClose()
  }

  return (
    <aside className="popover image-panel" aria-label="Plan image" data-testid="image-panel">
      <div className="popover-head">
        <h2>Plan image</h2>
        <button type="button" className="help-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      <input
        ref={input}
        type="file"
        hidden
        accept="image/png,image/jpeg,.png,.jpg,.jpeg,.heic,.heif,image/heic,image/heif,.pdf,application/pdf"
        data-testid="image-input"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void onFile(f)
        }}
      />
      {!underlay ? (
        <>
          <p className="popover-text">Trace over a floor plan: a screenshot, a photo (JPG, HEIC) or a PDF page. It is stored inside the project file.</p>
          <button type="button" className="primary" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? 'Importing…' : 'Import plan image…'}
          </button>
        </>
      ) : (
        <>
          <p className="popover-text file-name" title={underlay.fileName}>
            {underlay.fileName}
          </p>
          <div className="panel-buttons">
            <button type="button" disabled={underlay.locked} onClick={startCalibrate}>
              Set scale
            </button>
            <button
              type="button"
              disabled={underlay.locked}
              onClick={() => {
                switchTool('move-image')
                onClose()
              }}
            >
              Move
            </button>
          </div>
          <label className="slider">
            <span>Opacity</span>
            <input
              type="range"
              min={10}
              max={100}
              value={Math.round(underlay.opacity * 100)}
              onChange={(e) => commit('Plan image opacity', (p) => updateUnderlay(p, { opacity: Number(e.target.value) / 100 }))}
            />
          </label>
          <label className="check">
            <input type="checkbox" checked={underlay.visible} onChange={(e) => commit('Show plan image', (p) => updateUnderlay(p, { visible: e.target.checked }))} /> Show
          </label>
          <label className="check">
            <input type="checkbox" checked={underlay.locked} onChange={(e) => commit('Lock plan image', (p) => updateUnderlay(p, { locked: e.target.checked }))} /> Lock (no moving or rescaling)
          </label>
          <div className="panel-buttons">
            <button type="button" disabled={busy} onClick={() => input.current?.click()}>
              Replace…
            </button>
            <button type="button" className="danger" onClick={() => commit('Remove plan image', (p) => setUnderlay(p, null))}>
              Remove
            </button>
          </div>
        </>
      )}
      {pages && (
        <PageDialog
          count={pages.count}
          onPick={(n) => {
            pages.resolve(n)
            setPages(null)
          }}
        />
      )}
    </aside>
  )
}

function PageDialog({ count, onPick }: { count: number; onPick: (n: number | null) => void }) {
  return (
    <div className="dialog-back" role="dialog" aria-modal="true" aria-label="Choose a PDF page">
      <div className="dialog">
        <h2>Which page?</h2>
        <p>This PDF has {count} pages. Pick the one with the floor plan.</p>
        <div className="page-grid">
          {Array.from({ length: count }, (_, i) => (
            <button key={i} type="button" className="chip" onClick={() => onPick(i + 1)}>
              {i + 1}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => onPick(null)}>
          Cancel
        </button>
      </div>
    </div>
  )
}

/** After two points are picked with Set scale: ask for the real length (and whether to straighten). */
export function CalibrateDialog() {
  const calibration = useEditor((s) => s.calibration)
  const [text, setText] = useState('')
  const [straighten, setStraighten] = useState(true)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (calibration) {
      setText('')
      field.current?.focus()
    }
  }, [calibration])
  if (!calibration) return null
  const angle = (Math.atan2(calibration.b.y - calibration.a.y, calibration.b.x - calibration.a.x) * 180) / Math.PI
  const off = Math.abs(angle - Math.round(angle / 90) * 90)
  const s = useEditor.getState()
  const cancel = () => {
    s.setCalibration(null)
    s.setGhost(null)
  }
  const apply = () => {
    const mm = parseLength(text)
    if (!mm) return
    s.commit('Set plan image scale', (p) => calibrateUnderlay(p, calibration.a, calibration.b, mm, straighten && off > 0.01 && off < 20))
    s.setCalibration(null)
    switchTool('select')
    s.notify({ text: `Scale set: the line you picked is now ${mm.toLocaleString('en-US')} mm.`, kind: 'info' })
  }
  return (
    <div className="dialog-back" role="dialog" aria-modal="true" aria-label="Set scale">
      <form
        className="dialog"
        onSubmit={(e) => {
          e.preventDefault()
          apply()
        }}
      >
        <h2>How long is that line?</h2>
        <p>Enter the real length between the two points you picked ({Math.round(dist(calibration.a, calibration.b)).toLocaleString('en-US')} mm on the plan now).</p>
        <label className="num-field">
          <span className="num-label">Real length</span>
          <input ref={field} data-testid="calibrate-length" type="text" inputMode="decimal" enterKeyHint="done" value={text} onChange={(e) => setText(e.target.value)} />
          <span className="num-unit">mm</span>
        </label>
        {off > 0.01 && off < 20 && (
          <label className="check">
            <input type="checkbox" checked={straighten} onChange={(e) => setStraighten(e.target.checked)} /> Also straighten the image ({off.toFixed(1)}° off level)
          </label>
        )}
        <div className="panel-buttons">
          <button type="button" onClick={cancel}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={!parseLength(text)}>
            Set scale
          </button>
        </div>
      </form>
    </div>
  )
}
