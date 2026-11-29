// Ordre 2577: coachens forside viser løftet i videorækken. 390 px, lys og mørk, syntetiske data (Testatlet).
// Kørsel: E2E_VITE_PORT=5277 E2E_MOCK_PORT=8977 VITE_SUPABASE_URL=http://127.0.0.1:8977 node e2e/coach-forside-video-loeft-2577.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const mock = createMockSupabase(buildSeed({ withAnalyzedVideo: true }))
await mock.listen(MOCK_PORT)
const vite = await startVite()
const browser = await launchBrowser()
try {
  for (const colorScheme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme })
    const page = await context.newPage()
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    const loeft = page.getByText('Squat 80 kg × 3', { exact: true })
    await page.getByRole('button', { name: /Video venter på feedback/ }).first().waitFor({ state: 'visible', timeout: 15000 })
    await loeft.first().waitFor({ state: 'visible', timeout: 15000 })
    assert.equal(await loeft.count(), 1, `${colorScheme}: løftet står præcis én gang`)
    const bredde = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
    assert.ok(bredde[0] <= bredde[1], `${colorScheme}: ingen vandret scroll (${bredde.join('>')})`)
    await page.screenshot({ path: join(OUT_DIR, `coach-forside-video-loeft-2577-${colorScheme}.png`) })
    await context.close()
  }
  console.log('PASS coach-forside-video-loeft-2577')
} finally {
  await browser.close()
  await vite.stop()
  await mock.close?.()
}
