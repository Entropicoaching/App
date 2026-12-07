// ORDRE 3069 · efter "Kopiér seneste uge" åbnes den nye uge og dens første træning, og "Hæv anbefalet vægt" er synlig uden rul.
// Koersel: E2E_VITE_PORT=5306 E2E_MOCK_PORT=8906 VITE_SUPABASE_URL=http://127.0.0.1:8906 node e2e/kopieret-uge-synlig-3069.spec.mjs
import assert from 'node:assert/strict'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
const NU = new Date('2026-12-02T09:00:00+01:00')
const BILLEDE = process.env.E2E_BILLEDE
async function koer(bredde) {
  const mock = createMockSupabase(buildSeed({ now: NU })); await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  try {
    const ctx = await browser.newContext({ viewport: { width: bredde, height: 844 } }); const page = await ctx.newPage(); page.setDefaultTimeout(15000)
    await page.clock.setFixedTime(NU)
    await page.goto(APP_URL); await page.locator('#athlete-auth-email').fill(COACH_USER.email); await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click(); await page.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
    await page.getByRole('button', { name: 'Åbn programmet for Testatlet' }).first().click()
    await page.getByRole('button', { name: 'Kopiér seneste uge' }).waitFor()
    await page.getByRole('button', { name: 'Kopiér seneste uge' }).click()
    const haev = page.locator('[data-hav-vaegt]').first()
    await haev.waitFor({ timeout: 10000 })
    await page.waitForTimeout(1000)
    const boks = await haev.boundingBox(), vp = page.viewportSize()
    assert.ok(boks, 'Hæv anbefalet vægt findes')
    assert.ok(boks.y >= 0 && boks.y + boks.height <= vp.height, `Hæv anbefalet vægt uden for viewporten: y ${boks.y}`)
    if (BILLEDE && bredde === 390) await page.screenshot({ path: BILLEDE })
  } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
try {
  for (const bredde of [390, 1280]) await koer(bredde)
  console.log('kopieret-uge-synlig-3069: OK, Hæv anbefalet vægt er i viewporten efter Kopiér seneste uge ved 390 og 1280')
} catch (e) { console.error(e); process.exitCode = 1 }
