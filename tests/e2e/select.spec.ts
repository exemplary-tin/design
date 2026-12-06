import { expect, test } from '@playwright/test'
import { camera, clickPlan, drawRoom, drawRoomOn, fingerDrag, fingerTap, mouseDrag, openFresh, useTool, wallLines } from './helpers'

/** M1a step 5: selecting and moving walls and corners. */

test.beforeEach(async ({ page }) => {
  await openFresh(page)
})

test.describe('with a mouse and keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop only')

  test('dragging a wall slides it; the joined walls stretch and stay square', async ({ page }) => {
    await drawRoom(page)
    await useTool(page, 'Select')
    await mouseDrag(page, [4000, 1500], [5000, 1500])
    const lines = await wallLines(page)
    expect(lines).toContain('0,0->5000,0')
    expect(lines).toContain('5000,0->5000,3000')
    expect(lines).toContain('5000,3000->0,3000')
  })

  test('one drag is one undo step', async ({ page }) => {
    await drawRoom(page)
    await useTool(page, 'Select')
    await mouseDrag(page, [4000, 1500], [5000, 1500])
    await page.keyboard.press('Control+z')
    expect(await wallLines(page)).toContain('4000,0->4000,3000')
  })

  test('dragging the end square of a selected wall moves that corner', async ({ page }) => {
    await drawRoom(page)
    await useTool(page, 'Select')
    await clickPlan(page, 4000, 1500) // select the right wall: its ends get squares
    await expect(page.getByTestId('handles').locator('rect')).toHaveCount(2)
    await mouseDrag(page, [4000, 3000], [4000, 3600])
    expect(await wallLines(page)).toContain('4000,0->4000,3600')
  })

  test('a box dragged rightwards selects the walls inside it; leftwards, the walls it touches', async ({ page }) => {
    await drawRoom(page)
    await useTool(page, 'Select')
    await mouseDrag(page, [-1000, -1000], [5000, 4000])
    await expect(page.getByTestId('properties').getByRole('heading')).toHaveText('4 walls')
    await clickPlan(page, 2000, 1500) // inside the room: selects the room
    await expect(page.getByTestId('properties').getByRole('heading')).toHaveText('Room')
    await clickPlan(page, 6000, 1500) // paper outside: clears
    await expect(page.getByTestId('properties')).toHaveCount(0)
    await mouseDrag(page, [4500, 1400], [3500, 1600])
    await expect(page.getByTestId('properties').getByRole('heading')).toHaveText('Wall')
  })

  test('Shift+click adds a wall; Delete removes the selection', async ({ page }) => {
    await drawRoom(page)
    await useTool(page, 'Select')
    await clickPlan(page, 2000, 0)
    await page.keyboard.down('Shift')
    await clickPlan(page, 2000, 3000)
    await page.keyboard.up('Shift')
    await expect(page.getByTestId('properties').getByRole('heading')).toHaveText('2 walls')
    await page.keyboard.press('Delete')
    await expect(page.getByTestId('walls')).toHaveAttribute('data-wall-count', '2')
  })

  test('arrow keys nudge the selection by 10 mm', async ({ page }) => {
    await drawRoom(page)
    await useTool(page, 'Select')
    await clickPlan(page, 4000, 1500)
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight')
    expect(await wallLines(page)).toContain('4030,0->4030,3000')
  })
})

test('a finger on empty paper moves the view; a finger tap selects a wall or a room, and clears outside', async ({ page, isMobile }) => {
  await drawRoomOn(page, isMobile)
  await useTool(page, 'Select')
  const before = await camera(page)
  // On the floor, away from the room's label (a finger on the label drags the label, D-037).
  await fingerDrag(page, [1000, 700], [1500, 700])
  await expect.poll(async () => (await camera(page)).cx).toBeLessThan(before.cx)
  await fingerTap(page, 2000, 0)
  await expect(page.getByTestId('properties')).toBeVisible()
  await fingerTap(page, 1000, 2300)
  await expect(page.getByTestId('properties').getByRole('heading')).toHaveText('Room')
  await fingerTap(page, 6000, 1500)
  await expect(page.getByTestId('properties')).toHaveCount(0)
})
