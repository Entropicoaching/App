// Ordre 2590 (Marc 28. nov. kl. 08: "gør Entropi Coaching bedre (... atlet, kost ...)"): Hjems "Din kostplan i dag" nævner også planens protein.
// Kostklient uden træning, 390 px, lys og mørk. Kun syntetiske data.
// Kør: E2E_VITE_PORT=5590 E2E_MOCK_PORT=8990 VITE_SUPABASE_URL=http://127.0.0.1:8990 node e2e/hjem-plan-protein-2590.spec.mjs
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, APP_URL } from './harness.mjs'
import { seed as ugeSeed } from './kost-set-paa-main.spec.mjs'

const MOBILE = { width: 390, height: 844 }
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
function seedKlient(loggede) {
  const s = ugeSeed()
  s.tables.meal_logs.push({ id: 'e5900000-0000-4000-8000-000000000099', athlete_id: ATHLETE_ID, date: s.today, meal: 'Pizza hos venner', kcal: 600, protein: 25, carb: 70, fat: 25, created_at: `${s.today}T20:00:00Z` })
  s.tables.weeks = []; s.tables.sessions = []; s.tables.exercises = []; s.tables.exercise_logs = []
  const maaltider = s.tables.kostplan_v1_versions[0].meals
  const antal = maaltider.length
  for (const [i, m] of maaltider.slice(0, loggede ?? antal).entries())
    s.tables.meal_logs.push({ id: `e5000000-0000-4000-8000-00000000000${i + 1}`, athlete_id: ATHLETE_ID, date: s.today, meal: m.name, kcal: 300, protein: 20, carb: 30, fat: 8, created_at: `${s.today}T1${i}:00:00Z` })
  return { s, antal }
}
async function login(page) {
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch { /* ignoreret */ } }); await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}
const hjem = page => page.locator('[data-u5-today]').first()
const ingenScroll = async (page, hvor) => krav(await page.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, `Vandret scroll på 390 px: ${hvor}`)
const tema = (page, navn) => page.evaluate(v => (v === 'light' ? document.documentElement.setAttribute('data-tema', 'lys') : document.documentElement.removeAttribute('data-tema')), navn)
const vite = await startVite(), browser = await launchBrowser(), errors = []
let fejl = null
try {
  for (const sc of ['light', 'dark']) {
    const { s } = seedKlient(1)
    const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
    const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: sc }); const page = await ctx.newPage()
    page.on('pageerror', err => errors.push(`${sc}: ${err.message}`))
    try {
      await login(page); await hjem(page).waitFor({ timeout: 20000 }); await tema(page, sc)
      // 4169: dagens tal står ét sted, i kosttallet fra 4152 (den gamle planlinje står kun uden kosttal).
      await page.waitForFunction(() => document.querySelector('[data-u5-today] [data-hjem-kost-tal]'), null, { timeout: 20000 })
      const linje = await page.locator('[data-u5-today] [data-hjem-kost-tal]').innerText()
      krav(/^\d+ af \d+ måltider? · [\d.]+ af [\d.]+ kcal · [\d.]+ af [\d.]+ g protein$/.test(linje), `Kosttallet skal nævne protein: "${linje}"`)
      krav(!/Din kostplan i dag/.test(await hjem(page).innerText()), 'Den gamle planlinje må ikke stå ved siden af kosttallet')
      krav((await hjem(page).innerText()).split('g protein').length === 2, 'Protein må kun stå én gang i Hjems kort')
      await ingenScroll(page, sc); console.log(`OK ${linje} ${sc}`)
      if (process.env.UD_MAPPE) await page.screenshot({ path: `${process.env.UD_MAPPE}/2590-hjem-plan-protein-${sc}.png` })
    } catch (e) { try { await page.screenshot({ path: `${process.env.TEMP}/2590-fejl-${sc}.png` }) } catch { /* ignoreret */ } throw new Error(`${sc}: ${e.message}`) }
    finally { await ctx.close(); await mock.close() }
  }
  krav(!errors.length, 'pageerror: ' + errors.join(' | '))
} catch (err) { fejl = err } finally { await browser.close(); await vite.stop() }
if (fejl) { console.error('FEJL:', fejl.message); process.exit(1) }
console.log('2590 e2e grøn')
