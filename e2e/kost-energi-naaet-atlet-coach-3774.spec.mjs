// ORDRE 3774: "Energi nået" skal tælle de samme dage for atlet (Din uge) og coach (kostlinjen), plus minus 10 %.
// Syntetisk uge: dage paa 89 %, 95 % og 111 % af maalet (2000 kcal). Mock, 390x844, lys og moerk, ét skaermbillede pr. tema.
// E2E_EXTERN_VITE=1 bruger en allerede startet vite paa E2E_VITE_PORT (kold start tager ca. 45 s).
// Koersel: E2E_VITE_PORT=5774 E2E_MOCK_PORT=8974 VITE_SUPABASE_URL=http://127.0.0.1:8974 node e2e/kost-energi-naaet-atlet-coach-3774.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, kostPakkeTilAtlet, ATHLETE_USER, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { dayReceipt } from '../src/mealEvidence.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const MAAL = 2000
// [dagsforskydning, kcal, forventet nået efter faelles 10 %-regel]
const DAGE = [[-1, 1780, false], [-2, 1900, true], [-3, 2220, false], [-4, 1840, true]] // 89 %, 95 %, 111 %, 92 %
const fund = []
const krav = (ok, tekst) => { if (!ok) fund.push(tekst) }

function seed(medPakke) {
  const s = buildSeed({ now: new Date() }); if (medPakke) kostPakkeTilAtlet(s.tables) // Kost-fanen hos atleten kræver kostpakken
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
  Object.assign(s.tables.athletes[0], { kcal_target: MAAL, protein_target: 150 })
  s.tables.meal_logs = DAGE.map(([d, kcal], i) => ({
    id: `37740000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, athlete_id: ATHLETE_ID,
    date: plus(today, d), meal: 'Syntetisk dagsmåltid', kcal, protein: 160, carb: 200, fat: 60,
    created_at: `${plus(today, d)}T12:00:00Z` }))
  // Coachens kostlinje tæller kun bekræftede hele dage (3283) og kræver mindst 4; hver dag får sin kvittering.
  DAGE.forEach(([d], i) => {
    const date = plus(today, d), rows = s.tables.meal_logs.filter(r => r.date === date)
    s.tables.meal_logs.push({ id: `37740000-0000-4000-8000-${String(i + 11).padStart(12, '0')}`, athlete_id: ATHLETE_ID,
      ...dayReceipt(rows, date, today), created_at: `${date}T20:00:00Z` })
  })
  return { s, today }
}
async function log(browser, tema, bruger) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' })
  const fejl = [], page = await ctx.newPage()
  page.setDefaultNavigationTimeout(180000)
  page.on('pageerror', e => fejl.push(e.message))
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(bruger.email)
  await page.locator('#athlete-auth-password').fill(bruger.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page, fejl }
}

async function main() {
  let mock = null
  const nyMock = async medPakke => { await mock?.close?.().catch?.(() => {}); mock = createMockSupabase(seed(medPakke).s); await mock.listen(MOCK_PORT) }
  const vite = process.env.E2E_EXTERN_VITE ? { stop: async () => {} } : await startVite(), browser = await launchBrowser()
  const forventet = DAGE.filter(d => d[2]).length
  try {
    for (const tema of ['lys', 'moerk']) {
      // Coach
      await nyMock(false)
      let { ctx, page, fejl } = await log(browser, tema, COACH_USER)
      const linje = page.locator(`[data-coach-nutrition="${ATHLETE_ID}"]`)
      await linje.waitFor({ state: 'attached', timeout: 60000 })
      const flere = page.locator(`[data-u11-flere="${ATHLETE_ID}"] > summary`)
      await flere.scrollIntoViewIfNeeded(); await flere.click()
      await linje.waitFor({ state: 'visible', timeout: 10000 })
      const coach = (await linje.innerText()).replace(/\s+/g, ' ')
      const cm = coach.match(/Kcal ramt (\d+) af (\d+) dage/)
      const coachRamt = cm ? Number(cm[1]) : null
      krav(coachRamt === forventet && cm?.[2] === String(DAGE.length), `COACH (${tema}) kostlinjen: forventet Kcal ramt ${forventet} af ${DAGE.length}, fik: ${coach}`)
      krav(!fejl.length, `Coach browserfejl (${tema}): ${fejl.join(' | ')}`)
      await ctx.close()
      // Atlet
      await nyMock(true)
      ;({ ctx, page, fejl } = await log(browser, tema, ATHLETE_USER))
      await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
      await page.getByRole('region', { name: 'Kost i dag' }).waitFor({ state: 'visible', timeout: 20000 })
      await page.getByRole('button', { name: 'Uge og indkøb' }).click()
      const uger = page.locator('[data-focus="week-averages"] li')
      await uger.first().waitFor({ timeout: 15000 })
      const tekster = await uger.allInnerTexts()
      const atletRamt = tekster.reduce((n, t) => n + Number((t.match(/kcal-mål nået (\d+) dag/) || [0, 0])[1]), 0)
      krav(atletRamt === forventet, `ATLET (${tema}) Din uge: kcal-maal naaet ${atletRamt} dage, coachen og reglen siger ${forventet}: ${tekster.join(' | ')}`)
      const dagLinjer = await page.locator('[data-focus="history-reached"]').allInnerTexts().catch(() => [])
      console.log(`${tema} atlet dagstatus:`, JSON.stringify(dagLinjer), `uger:`, JSON.stringify(tekster))
      krav(await page.evaluate(() => document.documentElement.scrollWidth <= 391), `Vandret scroll ved 390 px (${tema})`)
      krav(!fejl.length, `Atlet browserfejl (${tema}): ${fejl.join(' | ')}`)
      await page.screenshot({ path: join(OUT_DIR, `kost-energi-naaet-atlet-3774-${tema}-390.png`) })
      console.log(`${tema}: coach "${coach.match(/Kcal ramt[^·]*/)?.[0]}" atlet ${atletRamt} dage`)
      await ctx.close()
    }
  } catch (err) { fund.push('SPEC-FEJL: ' + err.message) }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close?.().catch?.(() => {}) }
  if (fund.length) { console.error('\nRØD:\n' + fund.join('\n')); process.exitCode = 1 } else console.log('GRØN')
}
main()
