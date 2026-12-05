import { readFile, writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { clickPlan, drawRoomOn, openFresh, useFallbackFiles, wallCount } from './helpers'

/** M1a step 4: save, open, autosave and restore (D-010, D-024, D-026). */

test.beforeEach(async ({ page }) => {
  await useFallbackFiles(page)
  await openFresh(page)
})

test('Save writes a project file named after the project; Open reads it back', async ({ page, isMobile }, info) => {
  await drawRoomOn(page, isMobile)
  await page.getByTestId('project-name').fill('Study')
  await page.getByTestId('project-name').press('Enter')
  await expect(page.getByTestId('save-status')).toHaveText('Not saved to a file yet')

  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe('Study.design.json')
  const path = info.outputPath('Study.design.json')
  await download.saveAs(path)
  const saved = JSON.parse(await readFile(path, 'utf8'))
  expect(saved.format).toBe('design-project')
  expect(Object.keys(saved.walls)).toHaveLength(4)
  await expect(page.getByTestId('save-status')).toHaveText(/^Saved /)

  await page.getByRole('button', { name: 'New', exact: true }).click()
  await expect(wallCount(page)).toHaveAttribute('data-wall-count', '0')

  const choosing = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await (await choosing).setFiles(path)
  await expect(wallCount(page)).toHaveAttribute('data-wall-count', '4')
  await expect(page.getByTestId('project-name')).toHaveValue('Study')
  await expect(page.getByTestId('notice')).toContainText('Opened Study.design.json')
})

test('the last drawing comes back after a reload', async ({ page, isMobile }) => {
  await drawRoomOn(page, isMobile)
  await page.waitForTimeout(1500) // autosave runs ~0.8 s after a change
  await page.reload()
  await expect(wallCount(page)).toHaveAttribute('data-wall-count', '4')
  await expect(page.getByTestId('notice')).toContainText('Restored your last drawing')
  await expect(page.getByTestId('save-status')).toHaveText('Not saved to a file yet')
  // The view fits the restored room: its centre is in the middle of the screen.
  await expect.poll(async () => Number(await page.getByTestId('plan').getAttribute('data-cx'))).toBeCloseTo(2000, -1)
})

test('the status says when there are unsaved changes', async ({ page, isMobile }) => {
  test.skip(isMobile, 'covered on desktop')
  await drawRoomOn(page, isMobile)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByTestId('save-status')).toHaveText(/^Saved /)
  await clickPlan(page, 1000, 1000)
  await clickPlan(page, 1000, 2000)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('save-status')).toHaveText(/^Unsaved changes since /)
})

test('New asks before throwing away unsaved work', async ({ page, isMobile }) => {
  await drawRoomOn(page, isMobile)
  page.once('dialog', (d) => void d.dismiss())
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await expect(wallCount(page)).toHaveAttribute('data-wall-count', '4')
  page.once('dialog', (d) => void d.accept())
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await expect(wallCount(page)).toHaveAttribute('data-wall-count', '0')
})

test('opening a file that is not a project explains what is wrong', async ({ page }, info) => {
  const path = info.outputPath('notes.json')
  await writeFile(path, '{"hello": "world"}')
  const choosing = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await (await choosing).setFiles(path)
  await expect(page.getByTestId('notice')).toContainText('not a Design project file')
})
