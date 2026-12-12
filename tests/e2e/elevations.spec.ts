import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { camera, clickPlan, drawRoomOn, fingerDrag, fingerTap, mouseDrag, openFresh, pickTool, project, settle, useFallbackFiles } from './helpers'

/**
 * M3 round 1: interior elevations in a pane beside the plan (D-064…D-094). The study is the 4 m × 3 m
 * room (inside faces at x 100…3900, y 100…2900) with a window in the north wall, a desk under it, an
 * office chair at the desk, a wall shelf on the north wall and a reading armchair by the south wall.
 * Looking north, the drawing's x is the plan's x.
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
  elevation: number
}

const pieceOf = async (page: Page, type: string) => Object.values((await project(page)).furniture as Record<string, Piece>).find((f) => f.type === type)!
const selection = (page: Page) => page.evaluate(() => (window as unknown as { editor: { getState(): { selection: string[] } } }).editor.getState().selection)
const title = (page: Page) => page.getByTestId('elevation-title')
const inPane = (page: Page, id: string) => page.getByTestId('elevation').locator(`[data-piece="${id}"]`)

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

/** The study, drawn the way the device would; then Select. */
async function study(page: Page, isMobile: boolean) {
  await drawRoomOn(page, isMobile)
  await pickTool(page, 'Door')
  await page.getByRole('button', { name: 'Window', exact: true }).click()
  if (isMobile) await fingerTap(page, 2000, 3000)
  else await clickPlan(page, 2000, 3000)
  await expect(page.getByTestId('openings')).toHaveAttribute('data-count', '1')
  await pickTool(page, 'Furniture')
  await place(page, 'desk', 2000, 2550, isMobile)
  await place(page, 'office-chair', 2000, 1900, isMobile)
  await place(page, 'wall-shelf', 3400, 2775, isMobile)
  await place(page, 'armchair', 2000, 600, isMobile)
  await pickTool(page, 'Select')
}

async function openPane(page: Page) {
  await page.getByRole('button', { name: 'Elevations', exact: true }).click()
  await expect(page.getByTestId('elevation')).toHaveAttribute('data-zoom', /\d/)
}

async function paneCamera(page: Page) {
  const svg = page.getByTestId('elevation')
  const [zoom, cx, cy] = await Promise.all(['data-zoom', 'data-cx', 'data-cy'].map((a) => svg.getAttribute(a)))
  return { zoom: Number(zoom), cx: Number(cx), cy: Number(cy) }
}

/** Page coordinates of a point of the elevation (x along, height up, mm), once the pane has settled. */
async function toPane(page: Page, x: number, y: number) {
  await settle(page)
  const svg = page.getByTestId('elevation')
  await expect
    .poll(async () => {
      const [box, vh] = await Promise.all([svg.boundingBox(), svg.getAttribute('data-vh')])
      return Math.abs(box!.height - Number(vh))
    })
    .toBeLessThan(0.5)
  const [box, c] = await Promise.all([svg.boundingBox(), paneCamera(page)])
  return { x: box!.x + box!.width / 2 + (x - c.cx) * c.zoom, y: box!.y + box!.height / 2 - (y - c.cy) * c.zoom }
}

/** Synthetic touch pointers on the elevation: each a list of page points, all moving together. */
async function touchPane(page: Page, tracks: { x: number; y: number }[][]) {
  await page.evaluate((tracks) => {
    const svg = document.querySelector('[data-testid="elevation"]')!
    const send = (type: string, id: number, p: { x: number; y: number }) =>
      svg.dispatchEvent(new PointerEvent(type, { pointerId: 40 + id, pointerType: 'touch', isPrimary: id === 0, clientX: p.x, clientY: p.y, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true }))
    tracks.forEach((t, i) => send('pointerdown', i, t[0]!))
    for (let k = 1; k < tracks[0]!.length; k++) tracks.forEach((t, i) => send('pointermove', i, t[k]!))
    tracks.forEach((t, i) => send('pointerup', i, t.at(-1)!))
  }, tracks)
}

/** A tap in the pane: a finger on the iPad, a click on a computer. */
async function tapPane(page: Page, x: number, y: number, isMobile: boolean) {
  const p = await toPane(page, x, y)
  if (isMobile) await touchPane(page, [[p]])
  else await page.mouse.click(p.x, p.y)
}

/** The screen box of everything drawn for a piece in the pane. */
async function paneBox(page: Page, id: string) {
  return inPane(page, id).evaluateAll((els) => {
    const rs = els.map((e) => e.getBoundingClientRect())
    return { left: Math.min(...rs.map((r) => r.left)), right: Math.max(...rs.map((r) => r.right)), top: Math.min(...rs.map((r) => r.top)), bottom: Math.max(...rs.map((r) => r.bottom)) }
  })
}

test('the pane opens beside the plan on the room, looking north; ‹ › walk round it; the plan marks the wall', async ({ page, isMobile }) => {
  await study(page, isMobile)
  await openPane(page)
  await expect(page.getByTestId('views')).toHaveAttribute('data-layout', isMobile ? 'below' : 'right')
  await expect(title(page)).toHaveText('north wall')
  await expect(title(page)).toHaveAttribute('data-title', 'Room · north wall')
  await expect(page.getByTestId('elevation-mark')).toHaveAttribute('data-title', 'north wall')

  // The depth rule (D-072): looking north, the desk, chair and shelf; the armchair by the south wall isn't.
  const desk = await pieceOf(page, 'desk')
  const armchair = await pieceOf(page, 'armchair')
  await expect(inPane(page, desk.id).first()).toBeAttached()
  await expect(inPane(page, (await pieceOf(page, 'office-chair')).id).first()).toBeAttached()
  await expect(inPane(page, armchair.id)).toHaveCount(0)
  await expect(page.getByTestId('elevation').locator('[data-opening]')).toHaveCount(1)

  const next = page.getByRole('button', { name: 'Next wall' })
  for (const t of ['east wall', 'south wall']) {
    await next.click()
    await expect(title(page)).toHaveText(t)
  }
  await expect(inPane(page, armchair.id).first()).toBeAttached()
  await expect(inPane(page, desk.id)).toHaveCount(0)
  await next.click()
  await next.click()
  await expect(title(page)).toHaveText('north wall')
  await page.getByRole('button', { name: 'Previous wall' }).click()
  await expect(title(page)).toHaveText('west wall')
  await expect(page.getByTestId('elevation-mark')).toHaveAttribute('data-title', 'west wall')

  if (isMobile) {
    // The iPad turned sideways: the pane moves to the right.
    await page.setViewportSize({ width: 1194, height: 834 })
    await expect(page.getByTestId('views')).toHaveAttribute('data-layout', 'right')
  }
  // Closing it leaves the plan alone.
  await page.getByRole('button', { name: 'Close elevations' }).click()
  await expect(page.getByTestId('elevation-pane')).toHaveCount(0)
  await expect(page.getByTestId('elevation-mark')).toHaveCount(0)
})

test('a tap in the pane selects; Lift typed moves the shelf there; moving the desk in the plan moves it there', async ({ page, isMobile }) => {
  await study(page, isMobile)
  await openPane(page)
  const desk = await pieceOf(page, 'desk')
  const shelf = await pieceOf(page, 'wall-shelf')

  // The desk top's left end (the chair is in front of its middle).
  await tapPane(page, 1400, 730, isMobile)
  expect(await selection(page)).toEqual([desk.id])
  await expect(page.getByTestId('properties')).toContainText('Straight desk')
  await expect(page.getByTestId('elevation-selected')).toBeAttached()

  // The window above the chair; then the shelf's board (1575…1600 above the floor).
  await tapPane(page, 2000, 1800, isMobile)
  await expect(page.getByTestId('properties').getByRole('heading')).toHaveText('Window')
  await tapPane(page, 3400, 1590, isMobile)
  expect(await selection(page)).toEqual([shelf.id])

  // Lift 1400 → 1700: the shelf goes up 300 mm in the pane.
  const before = await paneBox(page, shelf.id)
  const { zoom } = await paneCamera(page)
  const lift = page.getByTestId('piece-lift')
  await lift.fill('1700')
  await lift.press('Enter')
  await expect.poll(async () => (await pieceOf(page, 'wall-shelf')).elevation).toBe(1700)
  await expect.poll(async () => before.top - (await paneBox(page, shelf.id)).top).toBeCloseTo(300 * zoom, 0)

  // A tap on empty wall clears the selection; a drawing tool gives way to Select (choice 6).
  await tapPane(page, 600, 2000, isMobile)
  expect(await selection(page)).toEqual([])
  await pickTool(page, 'Wall')
  await tapPane(page, 1400, 730, isMobile)
  expect(await selection(page)).toEqual([desk.id])
  await expect(page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Select', exact: true })).toHaveAttribute('aria-pressed', 'true')

  // Drag the desk 500 mm west in the plan.
  const deskBefore = await paneBox(page, desk.id)
  if (isMobile) await fingerDrag(page, [1500, 2550], [1000, 2550])
  else await mouseDrag(page, [1500, 2550], [1000, 2550])
  await expect.poll(async () => (await pieceOf(page, 'desk')).x).toBeLessThan(2000)
  const moved = (await pieceOf(page, 'desk')).x - desk.x
  await expect.poll(async () => (await paneBox(page, desk.id)).left - deskBefore.left).toBeCloseTo(moved * zoom, 0)
})

test('hidden layers leave the pane; full screen covers the plan and keeps Properties; the plan view is undisturbed', async ({ page, isMobile }) => {
  await study(page, isMobile)
  await openPane(page)
  const plan = await camera(page)
  const desk = await pieceOf(page, 'desk')

  await page.getByRole('button', { name: 'Full screen' }).click()
  const [paneBox_, planBox_] = await Promise.all([page.getByTestId('elevation-pane').boundingBox(), page.getByTestId('plan').boundingBox()])
  expect(paneBox_!.x).toBeLessThanOrEqual(planBox_!.x + 1)
  expect(paneBox_!.y).toBeLessThanOrEqual(planBox_!.y + 1)
  expect(paneBox_!.x + paneBox_!.width).toBeGreaterThanOrEqual(planBox_!.x + planBox_!.width - 1)
  expect(paneBox_!.y + paneBox_!.height).toBeGreaterThanOrEqual(planBox_!.y + planBox_!.height - 1)
  await tapPane(page, 1400, 730, isMobile)
  await expect(page.getByTestId('elevation-pane').getByTestId('properties')).toBeVisible()
  await expect(page.getByTestId('properties')).toContainText('Straight desk')

  // Layers hide things in the pane too (D-077).
  await page.getByRole('button', { name: 'Layers' }).click()
  const panel = page.getByTestId('layers-panel')
  await expect(page.getByTestId('elevation-pane').getByTestId('layers-panel')).toBeVisible()
  await panel.getByRole('button', { name: 'Show Furniture' }).click()
  await expect(page.getByTestId('elevation').locator('[data-piece]')).toHaveCount(0)
  await panel.getByRole('button', { name: 'Show Furniture' }).click()
  await expect(inPane(page, desk.id).first()).toBeAttached()
  await panel.getByRole('button', { name: 'Close' }).click()

  await page.getByRole('button', { name: 'Leave full screen' }).click()
  await expect(page.getByTestId('elevation-pane')).toBeVisible()
  expect(await camera(page)).toEqual(plan)
})

test('pinch, wheel and drag move the pane’s view, not the plan’s; reload keeps the pane and its wall', async ({ page, isMobile }) => {
  await study(page, isMobile)
  await openPane(page)
  const plan = await camera(page)
  const picked = await selection(page)
  const start = await paneCamera(page)
  const c = await toPane(page, 2000, 1200)
  if (isMobile) {
    await touchPane(page, [
      [{ x: c.x - 40, y: c.y }, { x: c.x - 70, y: c.y }, { x: c.x - 100, y: c.y }],
      [{ x: c.x + 40, y: c.y }, { x: c.x + 70, y: c.y }, { x: c.x + 100, y: c.y }],
    ])
    await expect.poll(async () => (await paneCamera(page)).zoom).toBeGreaterThan(start.zoom * 2)
    const z = await paneCamera(page)
    await touchPane(page, [[c, { x: c.x + 40, y: c.y }, { x: c.x + 80, y: c.y }]])
    await expect.poll(async () => (await paneCamera(page)).cx).toBeLessThan(z.cx)
  } else {
    await page.mouse.move(c.x, c.y)
    await page.mouse.wheel(0, -300)
    await expect.poll(async () => (await paneCamera(page)).zoom).toBeGreaterThan(start.zoom)
    const z = await paneCamera(page)
    await page.mouse.down()
    await page.mouse.move(c.x + 80, c.y, { steps: 5 })
    await page.mouse.up()
    await expect.poll(async () => (await paneCamera(page)).cx).toBeLessThan(z.cx)
  }
  expect(await camera(page)).toEqual(plan)
  expect(await selection(page)).toEqual(picked) // a drag isn't a tap

  await page.getByRole('button', { name: 'Fit elevation' }).click()
  await expect.poll(async () => (await paneCamera(page)).zoom).toBeCloseTo(start.zoom, 5)

  await page.getByRole('button', { name: 'Next wall' }).click()
  await page.getByRole('button', { name: 'Next wall' }).click()
  await expect(title(page)).toHaveText('south wall')
  await page.waitForTimeout(1500) // autosave
  await page.reload()
  await expect(page.getByTestId('notice')).toContainText('Restored your last drawing')
  await expect(title(page)).toHaveText('south wall')
  await expect(page.getByRole('button', { name: 'Elevations', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test('with no room the pane says so; a divider drag shares the space', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop')
  await page.getByRole('button', { name: 'Elevations', exact: true }).click()
  await expect(page.getByTestId('elevation-empty')).toHaveText('Draw a room to see its elevations')
  const divider = await page.getByTestId('divider').boundingBox()
  const x = divider!.x + divider!.width / 2
  const y = divider!.y + divider!.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 150, y, { steps: 5 })
  await page.mouse.up()
  const share = await page.evaluate(() => (window as unknown as { editor: { getState(): { elevation: { share: number } } } }).editor.getState().elevation.share)
  expect(share).toBeGreaterThan(0.55)
})
