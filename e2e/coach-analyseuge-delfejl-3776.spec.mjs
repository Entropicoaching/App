// ORDRE 3776: coachens ugeevaluering viser vaegt og dagsform, naar kosten (meal_logs) ikke kan laeses.
// Mocken lader meal_logs fejle via E2E_HIDE_TABLES. Kun syntetiske data. Appkoden er uaendret.
// Egen koersel: E2E_HIDE_TABLES=meal_logs E2E_VITE_PORT=5776 E2E_MOCK_PORT=8776 VITE_SUPABASE_URL=http://127.0.0.1:8776 node e2e/coach-analyseuge-delfejl-3776.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const DAG = 864e5
const kopi = d => new Date(Date.now() - d * DAG).toLocaleDateString('en-CA', { timeZone: 'Europe/Copenhagen' })

async function main() {
  krav((process.env.E2E_HIDE_TABLES || '').split(',').includes('meal_logs'), 'saet E2E_HIDE_TABLES=meal_logs, ellers fejler kosten ikke')
  const seed = buildSeed({ withLogs: true }); const t = seed.tables
  // 14 dage vaegt: foerste uge 80 kg, seneste uge 83 kg (over 1 kg ændring giver vaegtflag).
  t.weight_logs = Array.from({ length: 14 }, (_, i) => ({
    id: `37760000-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`, athlete_id: ATHLETE_ID,
    weight: i < 7 ? 83 : 80, logged_at: kopi(i) }))
  // 7 dage dagsform med lav søvn, saa dagsform har et synligt tal.
  t.readiness_logs = Array.from({ length: 7 }, (_, i) => ({
    id: `37761000-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`, athlete_id: ATHLETE_ID, logged_date: kopi(i),
    sleep_hours: 5, energy: 3, motivation: 3, stress: 3, soreness_level: 2, sore_zones: null, readiness_score: 60 }))
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser(); const fejl = []
  try {
    for (const tema of ['light', 'dark']) {
      const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema })).newPage()
      page.setDefaultTimeout(60000); page.on('pageerror', e => fejl.push(e.message))
      await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
      await page.goto(APP_URL, { timeout: 90000 })
      await page.locator('#athlete-auth-email').fill(COACH_USER.email); await page.locator('#athlete-auth-password').fill(COACH_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      const raekke = page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first()
      await raekke.waitFor({ state: 'visible', timeout: 60000 }); await raekke.click()
      await page.waitForSelector('[data-styrke-linje]', { timeout: 10000 })
      const k = page.getByRole('button', { name: /Analyse$/ }).first()
      if (!(await k.isVisible().catch(() => false))) { await page.locator('button[aria-expanded]').filter({ hasText: '▾' }).first().click(); await page.waitForTimeout(300) }
      await page.getByRole('button', { name: /Analyse$/ }).first().click()
      const uge = page.getByRole('region', { name: 'Ugeevaluering' })
      await uge.waitFor({ state: 'visible', timeout: 15000 }); await page.waitForTimeout(1500)
      await page.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true })); await page.waitForTimeout(500)
      const tekst = (await uge.innerText()).replace(/\s+/g, ' ')
      const side = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
      if (tema === 'light') await uge.screenshot({ path: join(OUT_DIR, '3776-ugeevaluering-lys.png') })
      else await uge.screenshot({ path: join(OUT_DIR, '3776-ugeevaluering-moerk.png') })
      console.log(tema, 'UD:', tekst.slice(0, 400))
      krav(side.includes('Kost kunne ikke læses denne uge.'), `${tema}: ingen dansk kostlinje`)
      krav(!/Kunne ikke hente hele perioden/.test(tekst), `${tema}: hele ugen faldt i fejl`)
      krav(/Vægt/.test(tekst) && /80[,.]?0? kg|83[,.]?0? kg/.test(tekst), `${tema}: vaegt vises ikke`)
      krav(/Søvn/.test(tekst), `${tema}: dagsform (soevn) vises ikke`)
      krav(!/ingen log/i.test(side.split('Kost kunne ikke læses')[1]?.slice(0, 200) || ''), `${tema}: kost vises som "ingen log"`)
      krav(await page.evaluate(() => document.documentElement.scrollWidth) <= 391, `${tema}: vandret scroll ved 390 px`)
      await page.context().close()
    }
    krav(!fejl.length, `browserfejl: ${fejl.join(' | ').slice(0, 300)}`)
  } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
main().then(() => console.log('GRØN'), e => { console.error('FEJL:', e.message); process.exit(1) })
