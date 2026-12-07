// ORDRE 3102: Din uge staar oeverst i Uge og indkoeb; maaler hvor langt atleten skal rulle til den (mock, syntetisk atlet, 390x844).
// Koersel: E2E_VITE_PORT=5302 E2E_MOCK_PORT=8902 VITE_SUPABASE_URL=http://127.0.0.1:8902 node e2e/kost-din-uge-under-vandkortet-3102.spec.mjs
// Med FOER=1 males kun tallet. Efter: Din uge ligger under 900 px og vandkortet staar under Din uge, med og uden gemt vandmaal.
import assert from 'node:assert/strict'
import { ATHLETE_USER, ATHLETE_ID, buildSeed, kostPakkeTilAtlet } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { join } from 'node:path'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
const DAY = 864e5
const FOER = process.env.FOER === '1'
const iso = time => new Date(time).toISOString().slice(0, 10)
const today = Date.parse(iso(Date.now()))
const seed = buildSeed(); kostPakkeTilAtlet(seed.tables)
seed.tables.meal_logs = [today - 7 * DAY, today - 6 * DAY, today - DAY].flatMap((d, n) => [['Synthetisk morgen', 1500, 100], ['Synthetisk aften', 950, 60]].map(([meal, kcal, protein], i) => ({
  id: `31020000-0000-4000-8000-0000000${n}00${i}`, athlete_id: ATHLETE_ID, meal, kcal, protein, carb: 200, fat: 60, date: iso(d) })))
const mock = createMockSupabase({ users: seed.users, tables: structuredClone(seed.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light' }); const page = await ctx.newPage()
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  await page.getByRole('region', { name: 'Kost i dag' }).waitFor({ state: 'visible', timeout: 20000 })
  await page.getByRole('button', { name: 'Uge og indkøb' }).click()
  const uge = page.locator('[data-din-uge]'); await uge.waitFor({ timeout: 15000 })
  // Afstand fra sidens top til Din uge = hvor langt der skal rulles, foer kortet staar i toppen af skaermen.
  const px = await uge.evaluate(n => Math.round(n.getBoundingClientRect().top + window.scrollY))
  console.log(`${FOER ? 'FOER' : 'EFTER'} 3102: Din uge ligger ${px} px nede`)
  if (!FOER) {
    const logMad = await page.getByRole('button', { name: 'Log mad', exact: true }).evaluate(n => Math.round(n.getBoundingClientRect().top + window.scrollY))
    assert.ok(px < logMad, `Din uge skal staa over Log mad: ${px} mod ${logMad}`)
    assert.ok(px < 900, `Din uge ligger for langt nede: ${px}`)
    const topAf = async sel => page.locator(sel).first().evaluate(n => Math.round(n.getBoundingClientRect().top + window.scrollY))
    const vandTop = await page.getByText('Ret dagens vand', { exact: true }).first().evaluate(n => Math.round(n.getBoundingClientRect().top + window.scrollY))
    assert.ok(vandTop > px, `Vandkortet skal staa under Din uge: ${vandTop} mod ${px}`)
    await page.screenshot({ path: join(OUT_DIR, 'kost-din-uge-under-vandkortet-3102-390.png') })
    const maal = page.getByLabel('Dagens væskemål i milliliter')
    if (await maal.count()) {
      await maal.fill('2500'); await page.getByRole('button', { name: 'Gem mål' }).click(); await page.waitForTimeout(800)
      const medMaal = await topAf('[data-din-uge]')
      console.log(`EFTER 3102 med vandmaal: Din uge ligger ${medMaal} px nede`)
      assert.ok(medMaal < 900, `Med vandmaal: ${medMaal}`)
    }
    const raekkefoelge = await page.evaluate(() => {
      const top = sel => document.querySelector(sel)?.getBoundingClientRect().top ?? Infinity
      return { uge: top('[data-din-uge]'), dato: top('select[aria-label="Vælg plandato"]') }
    })
    assert.ok(raekkefoelge.uge < raekkefoelge.dato, JSON.stringify(raekkefoelge))
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 391), 'vandret scroll ved 390 px')
  }
  await ctx.close()
} finally { await browser.close(); await vite.stop(); await mock.close?.() }
process.exit(0)
