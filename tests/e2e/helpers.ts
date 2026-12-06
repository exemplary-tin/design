import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

export async function camera(page: Page) {
  const plan = page.getByTestId('plan')
  const [zoom, cx, cy] = await Promise.all(['data-zoom', 'data-cx', 'data-cy'].map((a) => plan.getAttribute(a)))
  return { zoom: Number(zoom), cx: Number(cx), cy: Number(cy) }
}

export async function planBox(page: Page) {
  const box = await page.getByTestId('plan').boundingBox()
  if (!box) throw new Error('plan not visible')
  return box
}

/** Page coordinates of a plan point (mm), once the screen has settled. */
export async function toPage(page: Page, x: number, y: number) {
  await settle(page)
  // Wait until the plan has caught up with its size on screen (its camera matches the layout).
  await expect
    .poll(async () => {
      const [box, vh] = await Promise.all([planBox(page), page.getByTestId('plan').getAttribute('data-vh')])
      return Math.abs(box.height - Number(vh))
    })
    .toBeLessThan(0.5)
  const [box, c] = await Promise.all([planBox(page), camera(page)])
  return { x: box.x + box.width / 2 + (x - c.cx) * c.zoom, y: box.y + box.height / 2 - (y - c.cy) * c.zoom }
}

export async function clickPlan(page: Page, x: number, y: number) {
  const p = await toPage(page, x, y)
  await page.mouse.click(p.x, p.y)
}

/** A finger tap (synthetic pointer events, so it behaves the same in every engine). */
export async function fingerTap(page: Page, x: number, y: number, id = 11) {
  const p = await toPage(page, x, y)
  await page.evaluate(
    ({ px, py, id }) => {
      const svg = document.querySelector('[data-testid="plan"]')!
      for (const type of ['pointerdown', 'pointerup']) {
        svg.dispatchEvent(
          new PointerEvent(type, {
            pointerId: id,
            pointerType: 'touch',
            isPrimary: true,
            clientX: px,
            clientY: py,
            buttons: type === 'pointerdown' ? 1 : 0,
            bubbles: true,
            cancelable: true,
          }),
        )
      }
    },
    { px: p.x, py: p.y, id },
  )
}

export async function openFresh(page: Page) {
  await page.goto('./?debug')
  await expect(page.getByTestId('plan')).toHaveAttribute('data-zoom', /\d/)
  const close = page.getByRole('button', { name: 'Close controls' })
  if (await close.isVisible()) await close.click()
}

export const wallCount = (page: Page) => page.getByTestId('walls')

/** Wait for layout and React to settle (two animation frames), e.g. after switching tools. */
export async function settle(page: Page) {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))))
}

/** Switch tool by its button, then let the layout settle. */
export async function useTool(page: Page, name: 'Select' | 'Wall') {
  await page.getByRole('button', { name, exact: true }).click()
  await settle(page)
}

/** The walls in the model, as "x,y->x,y" strings (needs ?debug). */
export async function wallLines(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const editor = (window as unknown as { editor: { getState(): { project: { nodes: Record<string, { x: number; y: number }>; walls: Record<string, { a: string; b: string }> } } } }).editor
    const p = editor.getState().project
    return Object.values(p.walls).map((w) => {
      const a = p.nodes[w.a]!
      const b = p.nodes[w.b]!
      return `${a.x},${a.y}->${b.x},${b.y}`
    })
  })
}

/**
 * Make Save download the file and Open use a plain file chooser, on every engine: Chrome's own file
 * pickers and the share sheet can't be driven by a test. Call before openFresh.
 */
export async function useFallbackFiles(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>
    delete w.showOpenFilePicker
    delete w.showSaveFilePicker
    delete w.showDirectoryPicker
    const nav = Navigator.prototype as unknown as Record<string, unknown>
    delete nav.share
    delete nav.canShare
  })
}

/** A one-finger drag (synthetic pointer events). */
export async function fingerDrag(page: Page, from: [number, number], to: [number, number], id = 21) {
  const a = await toPage(page, from[0], from[1])
  const b = await toPage(page, to[0], to[1])
  await page.evaluate(
    ({ a, b, id }) => {
      const svg = document.querySelector('[data-testid="plan"]')!
      const send = (type: string, x: number, y: number, buttons: number) =>
        svg.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, buttons, bubbles: true, cancelable: true }))
      send('pointerdown', a.x, a.y, 1)
      for (let i = 1; i <= 8; i++) send('pointermove', a.x + ((b.x - a.x) * i) / 8, a.y + ((b.y - a.y) * i) / 8, 1)
      send('pointerup', b.x, b.y, 0)
    },
    { a, b, id },
  )
}

/** Mouse drag between two plan points. */
export async function mouseDrag(page: Page, from: [number, number], to: [number, number]) {
  const a = await toPage(page, from[0], from[1])
  const b = await toPage(page, to[0], to[1])
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move(b.x, b.y, { steps: 10 })
  await page.mouse.up()
}

/** Draw a closed rectangular room by clicking its corners. */
export async function drawRoom(page: Page, w = 4000, h = 3000) {
  for (const [x, y] of [[0, 0], [w, 0], [w, h], [0, h], [0, 0]] as const) await clickPlan(page, x, y)
  await expect(page.getByTestId('walls')).toHaveAttribute('data-wall-count', '4')
}

/** Draw a 4 m × 3 m room the way the device would: finger taps on the iPad, clicks on a computer. */
export async function drawRoomOn(page: Page, isMobile: boolean) {
  if (!isMobile) return drawRoom(page)
  for (const [x, y] of [[0, 0], [4000, 0], [4000, 3000], [0, 3000], [0, 0]] as const) await fingerTap(page, x, y)
  await expect(page.getByTestId('walls')).toHaveAttribute('data-wall-count', '4')
}

/** The project in the store (needs ?debug). */
export async function project(page: Page): Promise<Record<string, unknown> & { underlay: null | { mmPerPx: number; rotation: number } }> {
  return page.evaluate(() => (window as unknown as { editor: { getState(): { project: unknown } } }).editor.getState().project) as never
}

/** Click a tool in the tool strip and let the layout settle. */
export async function pickTool(page: Page, name: 'Select' | 'Wall' | 'Room' | 'Door' | 'Column' | 'Furniture' | 'Measure' | 'Note') {
  await page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name, exact: true }).click()
  await settle(page)
}

/** A small PNG floor-plan picture, made in the page (width × height px). */
export async function makePng(page: Page, w = 800, h = 600): Promise<Buffer> {
  const b64 = await page.evaluate(
    ({ w, h }) => {
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      const g = c.getContext('2d')!
      g.fillStyle = '#fff'
      g.fillRect(0, 0, w, h)
      g.lineWidth = 8
      g.strokeRect(50, 50, w - 100, h - 100)
      return c.toDataURL('image/png').split(',')[1]!
    },
    { w, h },
  )
  return Buffer.from(b64, 'base64')
}

/** A minimal PDF with `pages` pages, each a rectangle (enough for PDF.js to render). */
export function makePdf(pages: number): Buffer {
  const objs: string[] = []
  const kids = Array.from({ length: pages }, (_, i) => `${3 + i * 2} 0 R`).join(' ')
  objs.push('<< /Type /Catalog /Pages 2 0 R >>')
  objs.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`)
  for (let i = 0; i < pages; i++) {
    const content = `${2 + i * 2} w 50 50 300 200 re S`
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 300] /Contents ${4 + i * 2} 0 R >>`)
    objs.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`)
  }
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objs.forEach((o, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}
