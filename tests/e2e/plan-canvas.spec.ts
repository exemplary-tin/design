import { expect, test } from '@playwright/test'
import { camera, planBox, useTool } from './helpers'

/** M1a step 1: the plan canvas — grid, scale bar and moving around. */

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
  const box = await planBox(page)
  await page.mouse.move(box.x + box.width / 2 + 200, box.y + box.height / 2 + 60)
  await page.mouse.wheel(0, -300)
  await expect.poll(async () => (await camera(page)).zoom).toBeGreaterThan(before.zoom * 1.3)
  // Zooming about a point right of centre moves the camera centre towards it.
  expect((await camera(page)).cx).toBeGreaterThan(before.cx)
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

test('Space + drag moves the view, in any tool', async ({ page, isMobile }) => {
  test.skip(isMobile, 'mouse test runs on desktop')
  await page.getByRole('button', { name: 'Close controls' }).click()
  await useTool(page, 'Select')
  const before = await camera(page)
  const box = await planBox(page)
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.keyboard.down('Space')
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 100, y + 50, { steps: 5 })
  await page.mouse.up()
  await page.keyboard.up('Space')
  const after = await camera(page)
  expect(after.cx).toBeCloseTo(before.cx - 100 / before.zoom, 3)
  expect(after.cy).toBeCloseTo(before.cy + 50 / before.zoom, 3)
})

test('two fingers pinch to zoom, and never draw a wall', async ({ page }) => {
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
  await expect(page.getByTestId('walls')).toHaveAttribute('data-wall-count', '0')
  await expect(page.getByTestId('typed-length')).toBeDisabled()
})

test('zoom buttons and Fit', async ({ page }) => {
  const start = await camera(page)
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect.poll(async () => (await camera(page)).zoom).toBeCloseTo(start.zoom * 1.25, 6)
  await page.getByRole('button', { name: 'Fit to plan' }).click()
  await expect.poll(async () => (await camera(page)).zoom).toBeCloseTo(start.zoom, 6)
})
