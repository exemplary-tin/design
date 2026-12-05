import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

/** M1a step 1: the plan canvas ??grid, scale bar and moving around. */

async function camera(page: Page) {
  const plan = page.getByTestId('plan')
  const [zoom, cx, cy] = await Promise.all(['data-zoom', 'data-cx', 'data-cy'].map((a) => plan.getAttribute(a)))
  return { zoom: Number(zoom), cx: Number(cx), cy: Number(cy) }
}

async function planCentre(page: Page) {
  const box = await page.getByTestId('plan').boundingBox()
  if (!box) throw new Error('plan not visible')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box }
}

test.beforeEach(async ({ page }) => {
  await page.goto('./')
  await expect(page.getByTestId('plan')).toHaveAttribute('data-zoom', /\d/)
})

test('shows the grid, the scale bar and the controls', async ({ page }) => {
  await expect(page.locator('.grid-major')).toHaveAttribute('d', /M/)
  await expect(page.getByTestId('scale-bar')).toContainText(/\d+ (m|mm)/)
  await expect(page.getByRole('button', { name: 'Fit to plan' })).toBeVisible()
  await expect(page.getByRole('complementary', { name: 'Controls' })).toBeVisible()
})

test('wheel zooms in about the pointer', async ({ page, isMobile }) => {
  test.skip(isMobile, 'no wheel on the iPad')
  const before = await camera(page)
  const c = await planCentre(page)
  await page.mouse.move(c.x + 200, c.y + 100) // clear of the Controls panel (top left)
  await page.mouse.wheel(0, -300)
  await expect.poll(async () => (await camera(page)).zoom).toBeGreaterThan(before.zoom * 1.3)
  const after = await camera(page)
  // Zooming about a point right of centre moves the camera centre towards it.
  expect(after.cx).toBeGreaterThan(before.cx)
})

test('W A S D move the view', async ({ page, isMobile }) => {
  test.skip(isMobile, 'keyboard test runs on desktop')
  const before = await camera(page)
  await page.keyboard.down('d')
  await page.keyboard.down('w')
  await page.waitForTimeout(300)
  await page.keyboard.up('d')
  await page.keyboard.up('w')
  const after = await camera(page)
  expect(after.cx).toBeGreaterThan(before.cx) // D: east
  expect(after.cy).toBeGreaterThan(before.cy) // W: north
  expect(after.zoom).toBe(before.zoom)
})

test('dragging with the mouse moves the drawing with it', async ({ page, isMobile }) => {
  test.skip(isMobile, 'mouse test runs on desktop')
  const before = await camera(page)
  const c = await planCentre(page)
  await page.mouse.move(c.x, c.y)
  await page.mouse.down()
  await page.mouse.move(c.x + 100, c.y + 50, { steps: 5 })
  await page.mouse.up()
  const after = await camera(page)
  expect(after.cx).toBeCloseTo(before.cx - 100 / before.zoom, 3)
  expect(after.cy).toBeCloseTo(before.cy + 50 / before.zoom, 3)
})

test('two fingers pinch to zoom', async ({ page }) => {
  const before = await camera(page)
  await page.evaluate(() => {
    const svg = document.querySelector('[data-testid="plan"]')!
    const r = svg.getBoundingClientRect()
    const x = r.left + r.width / 2
    const y = r.top + r.height / 2
    const send = (type: string, id: number, px: number) =>
      svg.dispatchEvent(
        new PointerEvent(type, {
          pointerId: id,
          pointerType: 'touch',
          isPrimary: id === 1,
          clientX: px,
          clientY: y,
          buttons: type === 'pointerup' ? 0 : 1,
          bubbles: true,
          cancelable: true,
        }),
      )
    send('pointerdown', 1, x - 50)
    send('pointerdown', 2, x + 50)
    send('pointermove', 1, x - 100)
    send('pointermove', 2, x + 100)
    send('pointerup', 1, x - 100)
    send('pointerup', 2, x + 100)
  })
  await expect.poll(async () => (await camera(page)).zoom).toBeCloseTo(before.zoom * 2, 6)
})

test('zoom buttons and Fit', async ({ page }) => {
  const start = await camera(page)
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect.poll(async () => (await camera(page)).zoom).toBeCloseTo(start.zoom * 1.25, 6)
  await page.getByRole('button', { name: 'Fit to plan' }).click()
  await expect.poll(async () => (await camera(page)).zoom).toBeCloseTo(start.zoom, 6)
})
