import { writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { clickPlan, drawRoom, drawRoomOn, fingerDrag, fingerTap, makePdf, makePng, mouseDrag, openFresh, pickTool, project, toPage, useFallbackFiles, wallCount, wallLines } from './helpers'

/** M1b: rooms, the room tool, doors and windows, dividers, columns, dimensions, notes, tracing. */

test.beforeEach(async ({ page }) => {
  await useFallbackFiles(page)
  await openFresh(page)
})

test('a closed room gets a label with its net area and inside size, and can be named', async ({ page, isMobile }) => {
  await drawRoomOn(page, isMobile)
  const label = page.getByTestId('room-label')
  await expect(label).toHaveCount(1)
  // 4000 × 3000 on centre lines with 200 mm walls: 3800 × 2800 inside = 10.64 m² = 3.2평.
  await expect(label.getByTestId('room-area')).toHaveText('10.64 m² · 3.2평')
  await expect(label.getByTestId('room-size')).toHaveText('3,800 × 2,800')
  await pickTool(page, 'Select')
  if (isMobile) await fingerTap(page, 2000, 1500)
  else await clickPlan(page, 2000, 1500)
  await expect(page.getByTestId('room-net-area')).toContainText('10.64 m²')
  await page.getByRole('button', { name: 'Study', exact: true }).click()
  await expect(label).toContainText('Study')
})

test('a room label is dragged to a new spot (a finger too), and reset', async ({ page, isMobile }) => {
  await drawRoomOn(page, isMobile)
  await pickTool(page, 'Select')
  const cam = await page.getByTestId('plan').getAttribute('data-cx')
  // The label sits in the middle of the room (2000, 1500); drag it down and to the left.
  if (isMobile) await fingerDrag(page, [2000, 1500], [1000, 800])
  else await mouseDrag(page, [2000, 1500], [1000, 800])
  const rooms = (await project(page)).rooms as Record<string, { labelOffset?: { x: number; y: number } }>
  const offset = Object.values(rooms)[0]!.labelOffset!
  expect(Math.abs(offset.x + 1000)).toBeLessThanOrEqual(20)
  expect(Math.abs(offset.y + 700)).toBeLessThanOrEqual(20)
  expect(await page.getByTestId('plan').getAttribute('data-cx')).toBe(cam) // the label moved, not the view
  await page.getByRole('button', { name: 'Reset label position' }).click()
  const after = (await project(page)).rooms as Record<string, { labelOffset?: unknown }>
  expect(Object.values(after)[0]!.labelOffset).toBeUndefined()
})

test('the room tool makes a room from a typed inside size', async ({ page, isMobile }) => {
  await pickTool(page, 'Room')
  await page.getByRole('button', { name: 'Inside face' }).click()
  if (isMobile) await fingerTap(page, 0, 0)
  else await clickPlan(page, 0, 0)
  await page.getByTestId('room-size-input').fill('3400 x 2800')
  await page.getByTestId('room-size-input').press('Enter')
  await expect(wallCount(page)).toHaveAttribute('data-wall-count', '4')
  await expect(page.getByTestId('room-size')).toHaveText('3,400 × 2,800')
  // It grows right and up from the tapped corner; 200 mm walls sit outside the inside faces.
  expect(await wallLines(page)).toContain('-100,-100->3500,-100')
})

test('a door goes on the wall that is tapped, and can be flipped', async ({ page, isMobile }) => {
  await drawRoomOn(page, isMobile)
  await pickTool(page, 'Door')
  if (isMobile) await fingerTap(page, 2000, 150)
  else await clickPlan(page, 2000, 150)
  await expect(page.getByTestId('openings')).toHaveAttribute('data-count', '1')
  const p = await project(page)
  const door = Object.values(p.openings as Record<string, { kind: string; side: number; offset: number }>)[0]!
  expect(door.kind).toBe('door')
  expect(door.offset).toBe(2000)
  await pickTool(page, 'Select')
  if (isMobile) await fingerTap(page, 2000, 0)
  else await clickPlan(page, 2000, 0)
  await expect(page.getByTestId('properties').getByRole('heading')).toHaveText('Door')
  await page.getByTestId('flip-side').click()
  const after = Object.values((await project(page)).openings as Record<string, { side: number }>)[0]!
  expect(after.side).toBe(-door.side)
})

test('a window and a sliding door', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop')
  await drawRoom(page)
  await pickTool(page, 'Door')
  await page.getByRole('button', { name: 'Window', exact: true }).click()
  await clickPlan(page, 2000, 3000)
  await page.getByRole('button', { name: 'Sliding door', exact: true }).click()
  await clickPlan(page, 4000, 1500)
  const kinds = Object.values((await project(page)).openings as Record<string, { kind: string }>).map((o) => o.kind).sort()
  expect(kinds).toEqual(['sliding-door', 'window'])
})

test('a room divider splits an open-plan room in two', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop')
  await drawRoom(page, 6000, 3000)
  await page.getByRole('button', { name: 'Room divider' }).click()
  await clickPlan(page, 3000, 0)
  await clickPlan(page, 3000, 3000)
  await expect(page.getByTestId('room-label')).toHaveCount(2)
})

test('a column, a dimension and notes', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop')
  await drawRoom(page)
  await pickTool(page, 'Column')
  await clickPlan(page, 2000, 1500)
  expect(Object.keys((await project(page)).columns as object)).toHaveLength(1)

  await pickTool(page, 'Measure')
  await clickPlan(page, 0, 0)
  await clickPlan(page, 4000, 0)
  await clickPlan(page, 2000, -800)
  await expect(page.locator('.dim-user')).toContainText('4,000')

  await pickTool(page, 'Note')
  await mouseDrag(page, [500, 500], [1500, 520])
  await expect(page.getByTestId('note-stroke')).toHaveCount(1)
  await page.getByRole('button', { name: 'Text', exact: true }).click()
  await clickPlan(page, 800, 2400)
  await page.getByTestId('note-input').fill('Socket here')
  await page.getByTestId('note-input').press('Enter')
  await expect(page.getByTestId('note-text')).toHaveText('Socket here')
})

test('a plan picture is imported and its scale set from two points', async ({ page }) => {
  await page.getByRole('button', { name: 'Layers' }).click()
  const choosing = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import plan image…' }).click()
  await (await choosing).setFiles({ name: 'plan.png', mimeType: 'image/png', buffer: await makePng(page) })
  await expect(page.getByTestId('underlay')).toBeVisible()
  await page.getByRole('button', { name: 'Set scale' }).first().click()
  // The rectangle in the picture runs from pixel 50 to 750: pick its two top corners and say they are 7 m apart.
  const u = (await project(page)).underlay as unknown as { x: number; y: number; mmPerPx: number }
  const pixel = (px: number, py: number) => ({ x: u.x + px * u.mmPerPx, y: u.y - py * u.mmPerPx })
  for (const q of [pixel(50, 50), pixel(750, 50)]) {
    const s = await toPage(page, q.x, q.y)
    await page.mouse.click(s.x, s.y)
  }
  await page.getByTestId('calibrate-length').fill('7000')
  await page.getByRole('button', { name: 'Set scale', exact: true }).last().click()
  await expect.poll(async () => (await project(page)).underlay!.mmPerPx).toBeCloseTo(10, 1)
  await expect(page.getByTestId('notice')).toContainText('Scale set')
})

test('a PDF floor plan: choose the page, and it is imported as an image', async ({ page }) => {
  await page.getByRole('button', { name: 'Layers' }).click()
  const choosing = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import plan image…' }).click()
  await (await choosing).setFiles({ name: 'brochure.pdf', mimeType: 'application/pdf', buffer: makePdf(2) })
  await expect(page.getByRole('dialog', { name: 'Choose a PDF page' })).toBeVisible()
  await page.getByRole('dialog', { name: 'Choose a PDF page' }).getByRole('button', { name: '2', exact: true }).click()
  await expect(page.getByTestId('underlay')).toBeVisible({ timeout: 15_000 })
  const u = (await project(page)).underlay as unknown as { src: string }
  expect(u.src.startsWith('data:image/png;base64,')).toBe(true)
})

test('a file saved by M1a (format 1) opens, and its rooms are found', async ({ page }, info) => {
  const v1 = {
    format: 'design-project',
    schemaVersion: 1,
    projectId: 'old1',
    name: 'Old flat',
    levels: [{ id: 'L1', name: 'Level 1', elevation: 0, height: 2700 }],
    nodes: {
      a: { id: 'a', levelId: 'L1', x: 0, y: 0 },
      b: { id: 'b', levelId: 'L1', x: 4000, y: 0 },
      c: { id: 'c', levelId: 'L1', x: 4000, y: 3000 },
      d: { id: 'd', levelId: 'L1', x: 0, y: 3000 },
    },
    walls: {
      w1: { id: 'w1', levelId: 'L1', a: 'a', b: 'b', thickness: 200, height: 2400 },
      w2: { id: 'w2', levelId: 'L1', a: 'b', b: 'c', thickness: 200, height: 2400 },
      w3: { id: 'w3', levelId: 'L1', a: 'c', b: 'd', thickness: 200, height: 2400 },
      w4: { id: 'w4', levelId: 'L1', a: 'd', b: 'a', thickness: 200, height: 2400 },
    },
  }
  const path = info.outputPath('Old flat.design.json')
  await writeFile(path, JSON.stringify(v1))
  const choosing = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await (await choosing).setFiles(path)
  await expect(page.getByTestId('room-label')).toHaveCount(1)
  await expect(page.getByTestId('notice')).toContainText('earlier version')
})
