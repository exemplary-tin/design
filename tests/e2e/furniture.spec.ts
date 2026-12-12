import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { camera, clickPlan, drawRoomOn, fingerDrag, fingerTap, mouseDrag, openFresh, pickTool, project, settle, toPage, useFallbackFiles } from './helpers'

/**
 * M2 round 1: the furniture catalogue, placing against walls, moving, turning, resizing, things on
 * things, materials and the presentation style (D-033…D-047). The room is 4 m × 3 m on centre lines,
 * 200 mm walls: inside faces at x 100…3900 and y 100…2900.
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
  on?: string
  materials: Record<string, string>
}

const pieces = async (page: Page) => Object.values((await project(page)).furniture as Record<string, Piece>)
const pieceOf = async (page: Page, type: string) => (await pieces(page)).find((f) => f.type === type)!
const selection = (page: Page) => page.evaluate(() => (window as unknown as { editor: { getState(): { selection: string[] } } }).editor.getState().selection)

/** Pick a piece in the catalogue (unfolding it if it folded away) and put it down at a plan point. */
async function place(page: Page, type: string, x: number, y: number, isMobile: boolean) {
  const tab = page.getByRole('button', { name: 'Show the furniture catalogue' })
  if (await tab.isVisible()) await tab.click()
  await page.locator(`.piece-btn[data-type="${type}"]`).click()
  await expect(page.getByTestId('placing')).toBeVisible()
  await settle(page)
  if (isMobile) await fingerTap(page, x, y)
  else await clickPlan(page, x, y)
  await expect(page.getByTestId('placing')).toHaveCount(0)
}

test('a desk from the catalogue goes flush against the wall it is put near, turned to it, and is selected', async ({ page, isMobile }) => {
  await drawRoomOn(page, isMobile)
  await pickTool(page, 'Furniture')
  await expect(page.getByTestId('catalogue')).toBeVisible()
  // Search and categories narrow the list.
  await page.getByRole('searchbox', { name: 'Search furniture' }).fill('sideboard')
  await expect(page.locator('.piece-btn')).toHaveCount(1)
  await page.getByRole('searchbox', { name: 'Search furniture' }).fill('')
  await page.getByTestId('catalogue').getByRole('button', { name: 'On the desk' }).click()
  await expect(page.locator('.piece-btn')).toHaveCount(3)
  await page.getByTestId('catalogue').getByRole('button', { name: 'All' }).click()

  // 50 mm short of the north wall: the desk's back goes flush against it (y = 2900 − 350).
  await place(page, 'desk', 2000, 2900 - 350 - 50, isMobile)
  const desk = await pieceOf(page, 'desk')
  expect(desk).toMatchObject({ x: 2000, y: 2550, rotation: 0, width: 1400, depth: 700 })
  expect(await selection(page)).toEqual([desk.id])
  await expect(page.getByTestId('properties')).toContainText('Straight desk')

  // Near the east wall a cabinet turns its back east.
  await place(page, 'cabinet', 3900 - 225 - 40, 1200, isMobile)
  expect(await pieceOf(page, 'cabinet')).toMatchObject({ x: 3675, rotation: 270 })
  await expect(page.getByTestId('furniture')).toHaveAttribute('data-count', '2')
})

test('Select moves a piece, Q and E turn it, and its side dot changes its width', async ({ page, isMobile }) => {
  test.skip(isMobile, 'keys and the mouse; the iPad has its own test')
  await drawRoomOn(page, false)
  await pickTool(page, 'Furniture')
  await place(page, 'desk', 2000, 1500, false)
  expect(await pieceOf(page, 'desk')).toMatchObject({ x: 2000, y: 1500, rotation: 0 })

  await pickTool(page, 'Select')
  await page.getByTestId('properties').waitFor()
  // The right-hand dot sits just outside the middle of the right side: drag it 200 mm further right.
  const zoom = (await camera(page)).zoom
  const dot = await toPage(page, 2700, 1500)
  await page.mouse.move(dot.x + 12, dot.y)
  await page.mouse.down()
  await page.mouse.move(dot.x + 12 + 200 * zoom, dot.y, { steps: 8 })
  await page.mouse.up()
  expect(await pieceOf(page, 'desk')).toMatchObject({ width: 1600, x: 2100 })

  // Grab it beside the room's label (right on the label's text, the label would be picked).
  await mouseDrag(page, [2850, 1200], [2550, 1000])
  expect(await pieceOf(page, 'desk')).toMatchObject({ x: 1800, y: 1300 })

  await page.keyboard.press('q')
  expect((await pieceOf(page, 'desk')).rotation).toBe(15)
  // Turned 15°, it keeps its angle near a wall: no snap (D-050).
  // (Grabbed by its left end, clear of the room's label; unturned, it would snap 30 mm from here.)
  await mouseDrag(page, [1200, 1300], [1200, 1300 + 1220])
  expect(await pieceOf(page, 'desk')).toMatchObject({ x: 1800, y: 2900 - 350 - 30, rotation: 15 })
  await page.keyboard.press('Control+z')
  expect(await pieceOf(page, 'desk')).toMatchObject({ x: 1800, y: 1300, rotation: 15 })
  await page.keyboard.press('Shift+E')
  expect((await pieceOf(page, 'desk')).rotation).toBe(285)
  await page.getByTestId('piece-rotation').fill('0')
  await page.getByTestId('piece-rotation').press('Enter')
  expect((await pieceOf(page, 'desk')).rotation).toBe(0)

  // Ctrl+D puts a copy beside it.
  await page.keyboard.press('Control+d')
  expect(await pieces(page)).toHaveLength(2)
  await page.keyboard.press('Delete')
  expect(await pieces(page)).toHaveLength(1)
})

test('a monitor dropped on a desk sits on it and moves with it; in the Furniture tool walls stay put', async ({ page, isMobile }) => {
  await drawRoomOn(page, isMobile)
  await pickTool(page, 'Furniture')
  await place(page, 'desk', 2000, 1500, isMobile)
  await place(page, 'monitor', 2000, 1700, isMobile)
  const desk = await pieceOf(page, 'desk')
  expect(await pieceOf(page, 'monitor')).toMatchObject({ on: desk.id, elevation: 740 })
  await expect(page.getByTestId('properties')).toContainText('Sits on the straight desk')

  // Drag the desk by its top (away from the monitor): the monitor comes along.
  if (isMobile) await fingerDrag(page, [1500, 1350], [1200, 1150])
  else await mouseDrag(page, [1500, 1350], [1200, 1150])
  expect(await pieceOf(page, 'desk')).toMatchObject({ x: 1700, y: 1300 })
  expect(await pieceOf(page, 'monitor')).toMatchObject({ x: 1700, y: 1500, on: desk.id })

  // A drag on a wall in the Furniture tool doesn't move it.
  const walls = JSON.stringify((await project(page)).nodes)
  if (isMobile) await fingerDrag(page, [2000, 0], [2000, 400])
  else await mouseDrag(page, [2000, 0], [2000, 400])
  expect(JSON.stringify((await project(page)).nodes)).toBe(walls)

  // Deleting the desk takes the monitor along (D-048); one undo brings both back.
  if (isMobile) await fingerTap(page, 1300, 1200)
  else await clickPlan(page, 1300, 1200)
  expect(await selection(page)).toEqual([desk.id])
  await page.getByTestId('properties').getByRole('button', { name: 'Delete', exact: true }).click()
  expect(await pieces(page)).toHaveLength(0)
  await page.getByTitle('Undo (Ctrl+Z)').click()
  expect(await pieces(page)).toHaveLength(2)
})

test('a tower set under a desk stays there; tapping again picks it from under the desk top', async ({ page, isMobile }) => {
  await drawRoomOn(page, isMobile)
  await pickTool(page, 'Furniture')
  await place(page, 'desk', 2600, 2300, isMobile)
  const desk = await pieceOf(page, 'desk')
  await place(page, 'tower', 3000, 2300, isMobile)
  expect(await pieceOf(page, 'tower')).toMatchObject({ on: desk.id, elevation: 740 })
  // Lift 0: it stands on the floor under the desk.
  await page.getByTestId('piece-lift').fill('0')
  await page.getByTestId('piece-lift').press('Enter')
  const tower = await pieceOf(page, 'tower')
  expect(tower).toMatchObject({ elevation: 0 })
  expect(tower.on).toBeUndefined()
  // Under the desk top it shows through, hatched (D-053).
  const hatched = page.locator(`[data-testid="furniture-hidden"][data-piece="${tower.id}"]`)
  await expect(hatched).toHaveCount(1)

  const tap = (x: number, y: number) => (isMobile ? fingerTap(page, x, y) : clickPlan(page, x, y))
  const drag = (a: [number, number], b: [number, number]) => (isMobile ? fingerDrag(page, a, b) : mouseDrag(page, a, b))
  // Tapping the spot cycles: the desk on top, then the tower under it, then the desk again (D-052).
  await tap(3000, 2300)
  expect(await selection(page)).toEqual([desk.id])
  await tap(3000, 2300)
  expect(await selection(page)).toEqual([tower.id])

  // The selected tower is what a drag there moves; under the desk it stays on the floor (D-051).
  await drag([3000, 2300], [2900, 2300])
  expect(await pieceOf(page, 'tower')).toMatchObject({ x: 2900, y: 2300, elevation: 0 })
  expect(await pieceOf(page, 'desk')).toMatchObject({ x: 2600, y: 2300 })
  // Out from under the desk, then onto it: on top again.
  await drag([2900, 2300], [2900, 1700])
  expect(await pieceOf(page, 'tower')).toMatchObject({ y: 1700, elevation: 0 })
  await drag([2900, 1700], [2900, 2300])
  expect(await pieceOf(page, 'tower')).toMatchObject({ y: 2300, on: desk.id, elevation: 740 })
  // On the desk nothing is hidden: not the tower, nor the desk under it.
  await expect(page.getByTestId('furniture-hidden')).toHaveCount(0)
})

test('on the iPad: turn buttons, materials and the presentation style; all kept after a reload', async ({ page, isMobile }) => {
  await drawRoomOn(page, isMobile)
  await pickTool(page, 'Furniture')
  await place(page, 'office-chair', 2000, 1500, isMobile)
  const props = page.getByTestId('properties')
  await props.getByRole('button', { name: 'Turn left 15°' }).click()
  await props.getByRole('button', { name: 'Turn left 15°' }).click()
  expect((await pieceOf(page, 'office-chair')).rotation).toBe(30)
  await props.getByRole('button', { name: 'Seat: Blue fabric' }).click()
  expect((await pieceOf(page, 'office-chair')).materials.fabric).toBe('blue')

  // Drawing style: white parts. Presentation: material colours.
  const seatFill = () => page.locator('.furn').evaluateAll((els) => els.map((e) => getComputedStyle(e).fill))
  expect(new Set(await seatFill())).toEqual(new Set(['rgb(255, 255, 255)']))
  await page.getByRole('button', { name: 'Layers' }).click()
  await page.getByTestId('layers-panel').getByRole('button', { name: 'Presentation' }).click()
  expect(await seatFill()).toContain('rgb(98, 131, 168)') // blue fabric
  await page.getByTestId('layers-panel').getByRole('button', { name: 'Close' }).click()

  await page.waitForTimeout(1500) // autosave
  await page.reload()
  await expect(page.getByTestId('notice')).toContainText('Restored your last drawing')
  const chair = await pieceOf(page, 'office-chair')
  expect(chair).toMatchObject({ rotation: 30, materials: { fabric: 'blue', frame: 'black' } })
  expect((await project(page)).view).toMatchObject({ style: 'presentation' })
  expect(await seatFill()).toContain('rgb(98, 131, 168)')
})

test('a locked furniture layer can’t be picked; the Furniture tool offers to unlock it', async ({ page, isMobile }) => {
  await drawRoomOn(page, isMobile)
  await pickTool(page, 'Furniture')
  await place(page, 'side-table', 2000, 1500, isMobile)
  await page.getByRole('button', { name: 'Layers' }).click()
  await page.getByRole('button', { name: 'Lock Furniture' }).click()
  await page.getByTestId('layers-panel').getByRole('button', { name: 'Close' }).click()
  await settle(page)
  // Locking left the Furniture tool.
  await expect(page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Select', exact: true })).toHaveAttribute('aria-pressed', 'true')
  if (isMobile) await fingerTap(page, 2000, 1500)
  else await clickPlan(page, 2000, 1500)
  expect(await selection(page)).not.toContain((await pieceOf(page, 'side-table')).id)

  await page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Furniture' }).click()
  await expect(page.getByTestId('notice')).toContainText('The Furniture layer is locked.')
  await page.getByTestId('notice').getByRole('button', { name: 'Unlock it' }).click()
  await expect(page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Furniture' })).toHaveAttribute('aria-pressed', 'true')
})
