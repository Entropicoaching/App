// ORDRE 2588: Kost viser kulhydrat og fedt i ugesnittet pr. kalenderuge (mock, syntetisk atlet, 390x844, lys og moerk).
// 3943: siden 3194 viser Din uge kun uger med log, så den tomme uge udelades (3 linjer, ingen "ingen log").
// Koersel: E2E_VITE_PORT=5588 E2E_MOCK_PORT=8988 VITE_SUPABASE_URL=http://127.0.0.1:8988 node e2e/kost-ugesnit-makroer-2588.spec.mjs
import assert from 'node:assert/strict'
import { ATHLETE_USER, ATHLETE_ID, buildSeed, kostPakkeTilAtlet } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
const DAY = 864e5
const iso = time => new Date(time).toISOString().slice(0, 10)
const today = Date.parse(iso(Date.now()))
const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY
const seed = buildSeed(); kostPakkeTilAtlet(seed.tables)
// Tre uger med log (to maaltider pr. dag: 2450 kcal og 160 g protein) og en tom uge (uge to af fire).
const dage = [monday - 21 * DAY, monday - 20 * DAY, monday - 7 * DAY, monday - 6 * DAY, monday]
seed.tables.meal_logs = dage.flatMap((d, n) => [['Synthetisk morgen', 1500, 100], ['Synthetisk aften', 950, 60]].map(([meal, kcal, protein], i) => ({
  id: `25880000-0000-4000-8000-0000000${n}00${i}`, athlete_id: ATHLETE_ID, meal, kcal, protein, carb: 200, fat: 60, date: iso(d) })))
const mock = createMockSupabase({ users: seed.users, tables: structuredClone(seed.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
try {
  for (const tema of ['lys', 'moerk']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' }); const page = await ctx.newPage()
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
    const kost = page.getByRole('region', { name: 'Kost i dag' }); await kost.waitFor({ state: 'visible', timeout: 20000 })
    await page.evaluate(v => (v === 'lys' ? document.documentElement.setAttribute('data-tema', 'lys') : document.documentElement.removeAttribute('data-tema')), tema)
    await page.getByText('Uge og indkøb', { exact: true }).click()
    const linjer = page.locator('[data-focus="week-averages"] li')
    await linjer.first().waitFor({ timeout: 15000 })
    const tekster = await linjer.allInnerTexts()
    assert.equal(tekster.length, 3, tekster.join(' | '))
    assert.equal(tekster.filter(t => /ingen log/.test(t)).length, 0, tekster.join(' | '))
    assert.equal(tekster.filter(t => /snit 2\.450 kcal · 160 g protein/.test(t)).length, 2, tekster.join(' | '))
    assert.equal(tekster.filter(t => /1 dag logget · 2\.450 kcal · 160 g protein/.test(t)).length, 1, tekster.join(' | ')) // 3943: indeværende uge står som 1 dag logget
    assert.equal(new Set(tekster.map(t => t.split(':')[0])).size, 3, 'hver uge staar én gang')
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 391), 'vandret scroll ved 390 px')
    console.log(tema, JSON.stringify(tekster))
    await ctx.close()
  }
} finally { await browser.close(); await vite.stop(); await mock.close?.() }
process.exit(0)
