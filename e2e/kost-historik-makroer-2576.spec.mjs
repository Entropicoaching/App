// Ordre 2576: Kost, Se historik viser kulhydrat og fedt i dagssummen (390 px, lys og mørk, mod mocken).
// Kun syntetisk "Testatlet". Kør: E2E_VITE_PORT=5376 E2E_MOCK_PORT=8976 VITE_SUPABASE_URL=http://127.0.0.1:8976 node e2e/kost-historik-makroer-2576.spec.mjs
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
  const dag = (n, kcal, protein, i, carb, fat) => ({ id: `57600000-0000-4000-8000-${String(i).padStart(12, '0')}`, athlete_id: ATHLETE_ID,
    date: plus(today, -n), meal: 'Syntetisk dagsmåltid', kcal, protein, carb, fat, created_at: `${plus(today, -n)}T12:00:00Z` })
  s.tables.meal_logs = [dag(1, 500, 20, 1, 50, 20), dag(2, 2100, 160, 2, 210, 64)]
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
        for (const tekst of ['Kulhydrat 50 g · fedt 20 g', 'Kulhydrat 210 g · fedt 64 g']) {
          await page.getByText(tekst, { exact: true }).waitFor({ timeout: 15000 })
          const antal = await page.getByText(tekst, { exact: true }).count()
          krav(antal === 1, `${tekst} står ${antal} gange`)
        }
        await page.getByText('2.100 kcal · 160 g protein', { exact: true }).waitFor({ timeout: 15000 })
        const bredde = await page.evaluate(() => document.documentElement.scrollWidth)
        krav(bredde <= MOBILE.width + 1, `Vandret scroll på 390 px: ${bredde}px`)
        krav(!errors.length, 'browserfejl: ' + errors.join('; '))
        if (process.env.UD_MAPPE) await page.screenshot({ path: `${process.env.UD_MAPPE}/2576-historik-${tema}.png`, fullPage: true })
        console.log(JSON.stringify({ tema, bredde, linjer: 2 }))
      } finally { await page.close(); await mock.close?.() }
    }
  } catch (e) { fejl = e } finally { await browser.close(); await vite.stop() }
  if (fejl) throw fejl
}

main().catch(err => { console.error(err); process.exitCode = 1 })
