import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { clickPlan, drawRoomOn, fingerTap, makePng, openFresh, pickTool, project, settle, useFallbackFiles } from './helpers'

/** Layers (D-032): show, hide and lock each kind of thing; saved with the drawing, not undo steps. */

test.beforeEach(async ({ page }) => {
  await useFallbackFiles(page)
  await openFresh(page)
})

type Layer = { visible: boolean; locked: boolean }
type View = { layers: Record<'image' | 'walls' | 'openings' | 'dimensions' | 'notes' | 'grid', Layer>; roomSizes: boolean }
const view = async (page: Page) => (await project(page)).view as View
const selection = (page: Page) => page.evaluate(() => (window as unknown as { editor: { getState(): { selection: string[] } } }).editor.getState().selection)
const historyLength = (page: Page) => page.evaluate(() => (window as unknown as { editor: { getState(): { past: unknown[] } } }).editor.getState().past.length)

async function openLayers(page: Page) {
  await page.getByRole('button', { name: 'Layers' }).click()
  await expect(page.getByTestId('layers-panel')).toBeVisible()
}

async function closeLayers(page: Page) {
  await page.getByTestId('layers-panel').getByRole('button', { name: 'Close' }).click()
  await settle(page)
}

test('locked walls stay on the plan but can’t be picked; the Wall tool offers to unlock them', async ({ page, isMobile }) => {
  await drawRoomOn(page, isMobile)
  await openLayers(page)
  await page.getByRole('button', { name: 'Lock Walls, rooms and columns' }).click()
  await expect(page.getByRole('button', { name: 'Lock Walls, rooms and columns' })).toHaveAttribute('aria-pressed', 'true')
  await closeLayers(page)
  expect((await view(page)).layers.walls).toEqual({ visible: true, locked: true })
  await expect(page.locator('.wall')).toHaveCount(4)

  await pickTool(page, 'Select')
  if (isMobile) await fingerTap(page, 2000, 0)
  else await clickPlan(page, 2000, 0)
  expect(await selection(page)).toEqual([])

  await page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Wall', exact: true }).click()
  await expect(page.getByTestId('notice')).toContainText('The Walls, rooms and columns layer is locked.')
  await expect(page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Wall', exact: true })).toHaveAttribute('aria-pressed', 'false')
  await page.getByTestId('notice').getByRole('button', { name: 'Unlock it' }).click()
  await expect(page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Wall', exact: true })).toHaveAttribute('aria-pressed', 'true')
  expect((await view(page)).layers.walls.locked).toBe(false)
})

test('hiding layers: walls, dimensions and grid disappear, and come back', async ({ page, isMobile }) => {
  await drawRoomOn(page, isMobile)
  await expect(page.getByTestId('room-size')).toHaveCount(1)
  await openLayers(page)
  await page.getByRole('button', { name: 'Show Dimensions' }).click()
  await expect(page.getByTestId('room-size')).toHaveCount(0)
  await page.getByRole('button', { name: 'Show Grid' }).click()
  await expect(page.getByTestId('grid')).toHaveCount(0)
  await page.getByRole('button', { name: 'Show Walls, rooms and columns' }).click()
  await expect(page.locator('.wall')).toHaveCount(0)
  await expect(page.getByTestId('room-label')).toHaveCount(0)
  expect((await view(page)).layers.walls.visible).toBe(false)

  await page.getByRole('button', { name: 'Show Walls, rooms and columns' }).click()
  await page.getByRole('button', { name: 'Show Dimensions' }).click()
  await page.getByRole('button', { name: 'Show Grid' }).click()
  await expect(page.locator('.wall')).toHaveCount(4)
  await expect(page.getByTestId('room-size')).toHaveCount(1)
  await expect(page.getByTestId('grid')).toHaveCount(1)
})

test('the plan image: hide it, lock it; neither is an undo step', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the file picker is the same on both; desktop is enough')
  await openLayers(page)
  const choosing = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import plan image…' }).click()
  await (await choosing).setFiles({ name: 'plan.png', mimeType: 'image/png', buffer: await makePng(page) })
  await expect(page.getByTestId('underlay')).toBeVisible()
  const steps = await historyLength(page)

  await page.getByRole('button', { name: 'Show Plan image' }).click()
  await expect(page.getByTestId('underlay')).toHaveCount(0)
  await page.getByRole('button', { name: 'Lock Plan image' }).click()
  await expect(page.getByTestId('layers-panel').getByRole('button', { name: 'Set scale' })).toBeDisabled()
  await expect(page.getByTestId('layers-panel').getByRole('button', { name: 'Move', exact: true })).toBeDisabled()
  expect((await view(page)).layers.image).toEqual({ visible: false, locked: true })
  expect(await historyLength(page)).toBe(steps)

  await page.getByRole('button', { name: 'Show Plan image' }).click()
  await expect(page.getByTestId('underlay')).toBeVisible()
  await page.getByRole('button', { name: 'Lock Plan image' }).click()
  await expect(page.getByTestId('layers-panel').getByRole('button', { name: 'Set scale' })).toBeEnabled()
})
