// Ordre 2518: Kost, Se historik viser "Mål nået" eller "Under mål" pr. dag mod profilens mål (390 px, lys og mørk, mod mocken).
// Kun syntetisk "Testatlet". Kør: E2E_VITE_PORT=5318 E2E_MOCK_PORT=8918 VITE_SUPABASE_URL=http://127.0.0.1:8918 node e2e/kost-historik-maal-2518.spec.mjs
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, ATHLETE_USER, ATHLETE_ID, kostPakkeTilAtlet } from './fixtures.mjs'
import { startVite, launchBrowser, chromium, APP_URL, MOCK_PORT } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }

function seed() {
  const s = buildSeed({ now: new Date() })
  kostPakkeTilAtlet(s.tables)
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
  Object.assign(s.tables.athletes[0], { kcal_target: 2000, protein_target: 150 })
  const dag = (n, kcal, protein, i) => ({ id: `51800000-0000-4000-8000-${String(i).padStart(12, '0')}`, athlete_id: ATHLETE_ID,
    date: plus(today, -n), meal: 'Syntetisk dagsmåltid', kcal, protein, carb: 50, fat: 20, created_at: `${plus(today, -n)}T12:00:00Z` })
  s.tables.meal_logs = [dag(1, 500, 20, 1), dag(2, 2100, 160, 2)]
  return s
}

async function main() {
  const s = seed()
  const vite = await startVite()
  const browser = await launchBrowser().catch(() => chromium.launch({ headless: true, channel: 'msedge' }))
  let fejl = null
  try {
    for (const tema of ['lys', 'moerk']) {
      const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
      await mock.listen(MOCK_PORT)
      const page = await browser.newPage({ viewport: MOBILE })
      const errors = []
      page.on('pageerror', err => errors.push(err.message))
      try {
        await page.goto(APP_URL)
        await page.evaluate(() => { try { localStorage.clear() } catch { /* ignoreret */ } })
        await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
        await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
        await page.getByRole('button', { name: 'Log ind' }).click()
        await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
        const kost = page.getByRole('region', { name: 'Kost i dag' })
        await kost.waitFor({ state: 'visible', timeout: 20000 })
        await page.evaluate(v => (v === 'lys' ? document.documentElement.setAttribute('data-tema', 'lys') : document.documentElement.removeAttribute('data-tema')), tema)
        await page.getByRole('button', { name: 'Uge og indkøb' }).click({ timeout: 20000 })
        await page.getByText('Din uge').waitFor({ timeout: 30000 })
        await page.getByRole('button', { name: 'Se historik' }).click()
        await page.getByText('Historik · seneste 30 dage').waitFor({ timeout: 15000 })
        await page.getByText('Under mål', { exact: true }).waitFor({ timeout: 15000 })
        await page.getByText('Mål nået', { exact: true }).waitFor({ timeout: 15000 })
        const bredde = await page.evaluate(() => document.documentElement.scrollWidth)
        krav(bredde <= MOBILE.width + 1, `Vandret scroll på 390 px: ${bredde}px`)
        krav(!errors.length, 'browserfejl: ' + errors.join('; '))
        if (process.env.UD_MAPPE) await page.screenshot({ path: `${process.env.UD_MAPPE}/2518-historik-${tema}.png`, fullPage: true })
        console.log(JSON.stringify({ tema, bredde, underMaal: 1, maalNaaet: 1 }))
      } finally { await page.close(); await mock.close?.() }
    }
  } catch (e) { fejl = e } finally { await browser.close(); await vite.stop() }
  if (fejl) throw fejl
}

main().catch(err => { console.error(err); process.exitCode = 1 })
