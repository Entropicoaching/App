// ORDRE 2541: Mine data viser snit af kcal og protein pr. logget dag (mock, syntetisk atlet, 390x844, lys og moerk).
// Koersel: E2E_VITE_PORT=5532 E2E_MOCK_PORT=8932 VITE_SUPABASE_URL=http://127.0.0.1:8932 node e2e/atlet-minedata-kost-snit-2541.spec.mjs
import assert from 'node:assert/strict'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
const DAY = 864e5
const seed = buildSeed()
// Fem loggede dage, to maaltider pr. dag: 1500 + 950 kcal og 100 + 60 g protein = 2450 kcal og 160 g pr. dag.
seed.tables.meal_logs = [0, 1, 2, 3, 4].flatMap(dage => [['Synthetisk morgen', 1500, 100], ['Synthetisk aften', 950, 60]].map(([meal, kcal, protein], i) => ({
  id: `25410000-0000-4000-8000-0000000${dage}00${i}`, athlete_id: ATHLETE_ID, meal, kcal, protein, carb: 200, fat: 60,
  date: new Date(Date.now() - (dage + 1) * DAY).toISOString().slice(0, 10) })))
const mock = createMockSupabase({ users: seed.users, tables: structuredClone(seed.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
try {
  for (const tema of ['lys', 'moerk']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' }); const page = await ctx.newPage()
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
    assert.ok((tekst.match(/I snit 2\.450 kcal( og 160 g protein)? pr\. logget dag/g) || []).length === 1, `${tema}: Mine data viser linjen praecis een gang`)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema}: ingen vandret overloeb`)
    await ctx.close(); console.log(`${tema}: OK`)
  }
  console.log('atlet-minedata-kost-snit-2541: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
