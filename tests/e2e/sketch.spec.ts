import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { camera, drawRoomOn, fingerDrag, openFresh, pickTool, planBox, project, toPage, useFallbackFiles } from './helpers'

/**
 * M2 round 2a: sketching furniture (D-054…D-057). The room is 4 m × 3 m on centre lines, 200 mm walls:
 * inside faces at x 100…3900 and y 100…2900.
 */

test.beforeEach(async ({ page }) => {
  await useFallbackFiles(page)
  await openFresh(page)
})

interface Piece {
  id: string
  type: string
  x: number
  y: number
  rotation: number
  elevation: number
  width: number
  depth: number
  height: number
  options: Record<string, string>
  shape?: { points: { x: number; y: number }[]; bulge: number[] }
}

const pieces = async (page: Page) => Object.values((await project(page)).furniture as Record<string, Piece>)

/**
 * One Pencil stroke through plan points (synthetic pen events, the same in every engine), wobbling a
 * little like a hand.
 */
async function penStroke(page: Page, pts: [number, number][]) {
  await toPage(page, pts[0]![0], pts[0]![1]) // let the plan settle
  const [box, c] = await Promise.all([planBox(page), camera(page)])
  const scr = pts.map(([x, y]) => ({ x: box.x + box.width / 2 + (x - c.cx) * c.zoom, y: box.y + box.height / 2 - (y - c.cy) * c.zoom }))
  await page.evaluate((scr) => {
    const svg = document.querySelector('[data-testid="plan"]')!
    const send = (type: string, x: number, y: number, buttons: number) =>
      svg.dispatchEvent(new PointerEvent(type, { pointerId: 31, pointerType: 'pen', isPrimary: true, clientX: x, clientY: y, buttons, bubbles: true, cancelable: true }))
    send('pointerdown', scr[0]!.x, scr[0]!.y, 1)
    let t = 0
    for (let i = 1; i < scr.length; i++) {
      const a = scr[i - 1]!
      const b = scr[i]!
      const n = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4))
      for (let k = 1; k <= n; k++) {
        const w = Math.sin(++t / 7)
        send('pointermove', a.x + ((b.x - a.x) * k) / n + w, a.y + ((b.y - a.y) * k) / n - w, 1)
      }
    }
    const last = scr[scr.length - 1]!
    send('pointerup', last.x, last.y, 0)
  }, scr)
}

async function startSketching(page: Page, isMobile: boolean) {
  await drawRoomOn(page, isMobile)
  await pickTool(page, 'Furniture')
  await page.getByTestId('sketch-tile').click()
  await expect(page.getByTestId('sketching')).toBeVisible()
  // Out of the way of the sketches (an iPad upright folds it by itself).
  const fold = page.getByRole('button', { name: 'Fold the catalogue' })
  if (await fold.isVisible()) await fold.click()
}

const card = (page: Page) => page.getByTestId('sketch-card')

test('a rectangle sketched along a wall becomes a desk, flush against it, at the sketch size', async ({ page, isMobile }) => {
  await startSketching(page, isMobile)
  // Drawn 20 mm short of the north wall: that side goes flush against it.
  await penStroke(page, [
    [1300, 2880],
    [2700, 2880],
    [2700, 2200],
    [1300, 2200],
    [1300, 2870],
  ])
  await expect(card(page)).toBeVisible()
  await expect(page.getByTestId('sketch-outline')).toBeVisible()
  await expect(card(page).locator('.piece-btn').first()).toHaveAttribute('data-type', 'desk')
  await expect(card(page).locator('.piece-btn')).toHaveCount(4)
  await card(page).locator('.piece-btn[data-type="desk"]').click()
  await expect(card(page)).toHaveCount(0)
  // At this zoom a screen pixel is about 16 mm, so the hand's wobble shows; lengths still come out whole.
  const [desk] = await pieces(page)
  expect(desk).toMatchObject({ type: 'desk', rotation: 0 })
  expect(Math.abs(desk!.width - 1400)).toBeLessThanOrEqual(30)
  expect(Math.abs(desk!.depth - 700)).toBeLessThanOrEqual(30)
  expect(desk!.width % 10).toBe(0)
  expect(desk!.y + desk!.depth / 2).toBe(2900) // flush against the wall
  await expect(page.getByTestId('properties')).toContainText('Straight desk')
  // Still sketching, for the next piece; the whole thing is one undo step.
  await expect(page.getByTestId('sketching')).toBeVisible()
  await page.getByRole('button', { name: /Undo/ }).click()
  expect(await pieces(page)).toHaveLength(0)
})

test('an L made a custom top on legs keeps its outline, also after a reload', async ({ page, isMobile }) => {
  await startSketching(page, isMobile)
  await penStroke(page, [
    [600, 600],
    [1200, 600],
    [1200, 1400],
    [2400, 1400],
    [2400, 2000],
    [600, 2000],
    [600, 620],
  ])
  await expect(card(page)).toBeVisible()
  await expect(card(page).locator('.piece-btn').first()).toHaveAttribute('data-type', 'l-desk')
  await card(page).locator('[data-kind="legs"]').click()
  const [f] = await pieces(page)
  expect(f).toMatchObject({ type: 'custom', options: { kind: 'legs' }, height: 740, elevation: 0, rotation: 0 })
  expect(Math.abs(f!.width - 1800)).toBeLessThanOrEqual(30)
  expect(Math.abs(f!.depth - 1400)).toBeLessThanOrEqual(30)
  expect(f!.shape!.points).toHaveLength(6)
  const props = page.getByTestId('properties')
  await expect(props).toContainText('Custom piece')
  await expect(props.getByTestId('piece-size')).toHaveText(`${f!.width.toLocaleString('en-US')} × ${f!.depth.toLocaleString('en-US')} mm`)
  // Made a slab, it takes the slab's starting height and lift and is drawn dashed (above the cut).
  await props.getByRole('button', { name: 'Slab' }).click()
  expect((await pieces(page))[0]).toMatchObject({ options: { kind: 'slab' }, height: 25, elevation: 1400 })

  await page.waitForTimeout(1500) // autosave
  await page.reload()
  await expect(page.getByTestId('notice')).toContainText('Restored your last drawing')
  const [back] = await pieces(page)
  expect(back!.shape).toEqual(f!.shape)
  await expect(page.getByTestId('furniture')).toHaveAttribute('data-count', '1')
})

test('Cancel and Esc drop a sketch; Esc again stops sketching; a finger moves the view', async ({ page, isMobile }) => {
  await startSketching(page, isMobile)
  const square: [number, number][] = [
    [1500, 1000],
    [2100, 1000],
    [2100, 1600],
    [1500, 1600],
    [1500, 1010],
  ]
  await penStroke(page, square)
  await expect(card(page)).toBeVisible()
  await card(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(card(page)).toHaveCount(0)
  await expect(page.getByTestId('sketch-outline')).toHaveCount(0)

  await penStroke(page, square)
  await expect(card(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(card(page)).toHaveCount(0)
  await expect(page.getByTestId('sketching')).toBeVisible()

  // A finger drag moves the view and sketches nothing.
  const before = await camera(page)
  await fingerDrag(page, [2000, 1500], [2600, 1500])
  await expect.poll(async () => Math.abs((await camera(page)).cx - before.cx)).toBeGreaterThan(100)
  await expect(card(page)).toHaveCount(0)

  await page.keyboard.press('Escape')
  await expect(page.getByTestId('sketching')).toHaveCount(0)
  expect(await pieces(page)).toHaveLength(0)
})
