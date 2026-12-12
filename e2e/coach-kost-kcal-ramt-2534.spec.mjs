// ORDRE 2534 · coachens kostlinje viser "Kcal ramt N af M dage" lige før "Protein nået N af M dage".
// Kun syntetiske data (Testatlet), 390x844, lys og mørk.
// Koersel: E2E_VITE_PORT=5534 E2E_MOCK_PORT=8934 VITE_SUPABASE_URL=http://127.0.0.1:8934 node e2e/coach-kost-kcal-ramt-2534.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { dayReceipt } from '../src/mealEvidence.mjs'
import { buildSeed, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }

function seed() {
  const s = buildSeed({ now: new Date() })
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
  Object.assign(s.tables.athletes[0], { kcal_target: 2000, protein_target: 150 })
  // Inden for, inden for (10 %), over og under: 2 af 4 dage ramt.
  s.tables.meal_logs = [2000, 2200, 2300, 1500].map((kcal, i) => ({
    id: `53400000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, athlete_id: ATHLETE_ID,
    date: plus(today, -(i + 1)), meal: 'Syntetisk dagsmåltid', kcal, protein: 160, carb: 200, fat: 60,
    created_at: `${plus(today, -(i + 1))}T12:00:00Z` }))
  // 3943: ordre 3283 tæller kun bekræftede hele dage; hver dag får derfor sin dagskvittering som i appen.
  s.tables.meal_logs.push(...s.tables.meal_logs.slice().map((m, i) => ({ ...dayReceipt([m], m.date, today),
    id: `53400000-0000-4000-8000-${String(i + 11).padStart(12, '0')}`, athlete_id: ATHLETE_ID, created_at: m.created_at })))
  return s
}

async function main() {
  const mock = createMockSupabase(seed())
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  try {
    for (const tema of ['lys', 'moerk']) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' })
      const fejl = [], page = await ctx.newPage()
      page.on('pageerror', err => fejl.push(err.message))
      await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
      await page.goto(APP_URL)
      await page.locator('#athlete-auth-email').fill(COACH_USER.email)
      await page.locator('#athlete-auth-password').fill(COACH_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      const linje = page.locator(`[data-coach-nutrition="${ATHLETE_ID}"]`)
      await linje.waitFor({ state: 'attached', timeout: 20000 })
      // Ordre 1692: linjen ligger i "Flere tal" under atletens række; coachen åbner folden.
      const flere = page.locator(`[data-u11-flere="${ATHLETE_ID}"] > summary`)
      await flere.scrollIntoViewIfNeeded(); await flere.click()
      await linje.waitFor({ state: 'visible', timeout: 10000 })
      await linje.scrollIntoViewIfNeeded()
      const tekst = (await linje.innerText()).replace(/\s+/g, ' ')
      krav(/ · Kcal ramt 2 af 4 dage · Protein nået 4 af 4 dage · /.test(tekst), `Kostlinjen mangler kcal-tallet foer protein (${tema}): ${tekst}`)
      const scroll = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
      krav(scroll[0] <= scroll[1], `Vandret scroll ved 390 px (${tema}): ${scroll}`)
      krav(!fejl.length, `Browserfejl (${tema}): ${fejl.join(' | ')}`)
      await page.screenshot({ path: join(OUT_DIR, `coach-kost-kcal-ramt-2534-${tema}-390.png`) })
      console.log(`GRØN: ${tema} ved 390 px · ${tekst}`)
      await ctx.close()
    }
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close?.().catch?.(() => {}) }
}
main()
