// ORDRE 2532b: Mine data viser vaegtens aendring mod ugen foer (mock, syntetisk atlet, 390x844, lys og moerk).
// Koersel: E2E_VITE_PORT=5532 E2E_MOCK_PORT=8932 VITE_SUPABASE_URL=http://127.0.0.1:8932 node e2e/atlet-minedata-vaegt-skift-2532b.spec.mjs
import assert from 'node:assert/strict'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
const DAY = 864e5
// Fast tid (ordre 2546): seed og side bruger samme "nu", saa proeven ikke afhaenger af klokkeslaet. E2E_NU overstyrer til bevis.
const NU = new Date(process.env.E2E_NU || '2026-11-28T12:00:00Z')
const seed = buildSeed()
// Seneste uge (i dag og 6 dage tilbage) 80,4 kg; ugen foer 80,0 kg; fire vejedage i hver.
seed.tables.weight_logs = [0, 1, 2, 3, 7, 8, 9, 10].map((dage, i) => ({
  id: `25320000-0000-4000-8000-00000000000${i}`, athlete_id: ATHLETE_ID, weight: dage < 7 ? 80.4 : 80,
  logged_at: new Date(NU.getTime() - dage * DAY - 36e5).toISOString() }))
const mock = createMockSupabase({ users: seed.users, tables: structuredClone(seed.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
try {
  for (const tema of ['lys', 'moerk']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' }); const page = await ctx.newPage()
    await page.clock.setFixedTime(NU)
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: 'Hjem', exact: true }).first().waitFor({ state: 'attached', timeout: 25000 })
    await page.waitForTimeout(1500)
    await page.getByText('Fremgang', { exact: true }).last().click(); await page.waitForTimeout(2500)
    await page.locator('summary', { hasText: 'Ugerapport og flere analyser' }).click({ timeout: 5000 })
    await page.locator('summary', { hasText: 'Mine data' }).click({ timeout: 5000 })
    await page.waitForTimeout(800)
    const tekst = await page.evaluate(() => document.body.innerText)
    if (process.env.DUMP) console.log(tekst)
    assert.ok((tekst.match(/Ændring mod ugen før: \+0,4 kg/g) || []).length === 1, `${tema}: Mine data viser linjen praecis een gang`)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema}: ingen vandret overloeb`)
    await ctx.close(); console.log(`${tema}: OK`)
  }
  console.log('atlet-minedata-vaegt-skift-2532b: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
