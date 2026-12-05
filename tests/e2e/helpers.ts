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
