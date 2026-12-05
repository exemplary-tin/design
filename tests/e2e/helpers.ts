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
