import { expect, test } from '@playwright/test'
import { clickPlan, fingerTap, openFresh, toPage, useTool, wallCount, wallLines } from './helpers'

/** M1a steps 2??: drawing walls, clean corners, editing a wall. */

test.beforeEach(async ({ page }) => {
  await openFresh(page)
})

test.describe('with a mouse and keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop only')

  test('clicking the corners of a room and the first corner again closes it', async ({ page }) => {
    for (const [x, y] of [[0, 0], [4000, 0], [4000, 3000], [0, 3000], [0, 0]] as const) await clickPlan(page, x, y)
    await expect(wallCount(page)).toHaveAttribute('data-wall-count', '4')
    await expect(page.getByTestId('typed-length')).toBeDisabled()
  })

  test('typing a length sets the wall being drawn', async ({ page }) => {
    await clickPlan(page, 0, 0)
    const towards = await toPage(page, 2000, 0)
    await page.mouse.move(towards.x, towards.y)
    await page.keyboard.type('3600')
    await expect(page.getByTestId('length-label')).toContainText('3600 mm')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await expect(wallCount(page)).toHaveAttribute('data-wall-count', '1')
    await useTool(page, 'Select')
    await clickPlan(page, 1800, 0)
    await expect(page.getByTestId('prop-length')).toHaveValue('3600')
  })

  test('undo and redo a whole room in one step', async ({ page }) => {
    for (const [x, y] of [[0, 0], [4000, 0], [4000, 3000], [0, 3000], [0, 0]] as const) await clickPlan(page, x, y)
    await expect(wallCount(page)).toHaveAttribute('data-wall-count', '4')
    await page.keyboard.press('Control+z')
    await expect(wallCount(page)).toHaveAttribute('data-wall-count', '0')
    await page.keyboard.press('Control+Shift+z')
    await expect(wallCount(page)).toHaveAttribute('data-wall-count', '4')
  })

  test('a partition from wall to wall joins both walls (T-junctions)', async ({ page }) => {
    for (const [x, y] of [[0, 0], [4000, 0], [4000, 3000], [0, 3000], [0, 0]] as const) await clickPlan(page, x, y)
    await clickPlan(page, 2000, 0)
    await clickPlan(page, 2000, 3000)
    // Bottom and top walls are each split in two where the partition meets them, plus the partition.
    await expect(wallCount(page)).toHaveAttribute('data-wall-count', '7')
  })

  test('dragging draws one wall', async ({ page }) => {
    const a = await toPage(page, 0, 0)
    const b = await toPage(page, 3000, 0)
    await page.mouse.move(a.x, a.y)
    await page.mouse.down()
    await page.mouse.move(b.x, b.y, { steps: 8 })
    await page.mouse.up()
    await page.keyboard.press('Escape')
    await expect(wallCount(page)).toHaveAttribute('data-wall-count', '1')
  })

  test("changing a wall's length moves its end, and the joined wall follows", async ({ page }) => {
    for (const [x, y] of [[0, 0], [3000, 0], [3000, 2000]] as const) await clickPlan(page, x, y)
    await page.keyboard.press('Escape')
    await expect(wallCount(page)).toHaveAttribute('data-wall-count', '2')
    await useTool(page, 'Select')
    await clickPlan(page, 1500, 0)
    await page.getByTestId('prop-length').fill('4000')
    await page.getByTestId('prop-length').press('Enter')
    await expect(page.getByTestId('prop-length')).toHaveValue('4000')
    await clickPlan(page, 4000, 1000) // the side wall, now 1 m further east
    await expect(page.getByTestId('prop-length')).toHaveValue('2000')
    await page.keyboard.press('Control+z')
    await expect(wallCount(page)).toHaveAttribute('data-wall-count', '2')
  })

  test('switching tools does not move the drawing on screen', async ({ page }) => {
    for (const [x, y] of [[0, 0], [3000, 0]] as const) await clickPlan(page, x, y)
    await page.keyboard.press('Escape')
    const wall = page.locator('path.wall').first()
    const before = await wall.boundingBox()
    await useTool(page, 'Select')
    const after = await wall.boundingBox()
    expect(after!.x).toBeCloseTo(before!.x, 0)
    expect(after!.y).toBeCloseTo(before!.y, 0)
  })

  test('Delete removes the selected wall', async ({ page }) => {
    for (const [x, y] of [[0, 0], [3000, 0], [3000, 2000]] as const) await clickPlan(page, x, y)
    await page.keyboard.press('Escape')
    await useTool(page, 'Select')
    await clickPlan(page, 1500, 0)
    await page.keyboard.press('Delete')
    await expect(wallCount(page)).toHaveAttribute('data-wall-count', '1')
  })
})

test('a finger tapping corners draws walls; Done ends the chain', async ({ page }) => {
  for (const [x, y] of [[0, 0], [4000, 0], [4000, 3000]] as const) await fingerTap(page, x, y)
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(wallCount(page)).toHaveAttribute('data-wall-count', '2')
})

test('a closet partition tapped inside a room drawn by its inside face comes out square and joined', async ({ page }) => {
  await page.getByRole('button', { name: 'Inside face' }).click()
  for (const [x, y] of [[0, 0], [4200, 0], [4200, 3400], [0, 3400], [0, 0]] as const) await fingerTap(page, x, y)
  // 200 mm walls drawn by their inside face: centre lines 100 mm outside the taps.
  expect(await wallLines(page)).toContain('-100,-100->4300,-100')
  await page.getByRole('button', { name: '100', exact: true }).click()
  await page.getByRole('button', { name: 'Centre line' }).click()
  for (const [x, y] of [[3000, 3400], [3000, 1800], [4200, 1800]] as const) await fingerTap(page, x, y)
  const lines = await wallLines(page)
  expect(lines).toContain('3000,3500->3000,1800')
  expect(lines).toContain('3000,1800->4300,1800')
  await expect(wallCount(page)).toHaveAttribute('data-wall-count', '8')
})
