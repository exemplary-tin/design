import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { useEditor } from './store/editor'
import { loadElevationPrefs, saveElevationPrefs } from './ui/elevationPrefs'
import './styles.css'

// iPad Safari zooms the whole page on pinch even with touch-action set; the app does its own zoom.
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(type, (e) => e.preventDefault(), { passive: false })
}

// ?debug in the address exposes the editor state to the browser console (and to test scripts).
if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { editor: useEditor })

// The elevation pane as this device last left it (D-071).
useEditor.getState().setElevation(loadElevationPrefs())
useEditor.subscribe((s, prev) => {
  if (s.elevation !== prev.elevation) saveElevationPrefs(s.elevation)
})

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
