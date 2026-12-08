// Ordre 3342 (Marc 7. dec. kl. 13:19: forvirrede atleter): en kostklient i Enkel visning uden plan i dag (næste uge starter i morgen, så ingen
// hul-besked) ser "Kost i dag" med kcal og protein fra dagens meal_logs ved 390 px, lys og mørk. Kun syntetisk "Atlet W", mock uden RLS.
// Kør: E2E_VITE_PORT=5342 E2E_MOCK_PORT=8342 VITE_SUPABASE_URL=http://127.0.0.1:8342 node e2e/enkel-kost-uden-plan-3342.spec.mjs
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, APP_URL } from './harness.mjs'
import { seed as ugeSeed } from './kost-set-paa-main.spec.mjs'

const MOBILE = { width: 390, height: 844 }
const plus = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const TEKST = 'Kost i dag: 1.200 kcal · 70 g protein'
// Syntetiske planer starter først i morgen: ingen plan i dag, men ingen hul-besked. To måltider logget i dag.
function seedAtlet() {
  const s = ugeSeed()
  s.tables.weeks = []; s.tables.sessions = []; s.tables.exercises = []; s.tables.exercise_logs = []
  s.tables.kostplan_v1_plans.forEach((p, i) => { p.valid_from = plus(s.today, i + 1) })
  s.tables.kostplan_v1_versions.forEach((v, i) => { v.effective_from = plus(s.today, i + 1) })
  s.tables.meal_logs = [['Synthetisk morgen', 700, 40], ['Synthetisk frokost', 500, 30]].map(([meal, kcal, protein], i) => ({
    id: `33420000-0000-4000-8000-00000000000${i}`, athlete_id: ATHLETE_ID, meal, kcal, protein, carb: 80, fat: 20, date: s.today }))
  return s
}
const tema = (page, navn) => page.evaluate(v => (v === 'lys' ? document.documentElement.setAttribute('data-tema', 'lys') : document.documentElement.removeAttribute('data-tema')), navn)

async function koer(vite, browser) {
  const s = seedAtlet()
  const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
  const fejl = []
  try {
    const ctx = await browser.newContext({ viewport: MOBILE })
    await ctx.addInitScript(({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
      localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
    }, { id: ATHLETE_ID })
    const page = await ctx.newPage(); page.setDefaultTimeout(15000); page.on('pageerror', e => fejl.push(e.message))
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-enkel-visning]').waitFor({ state: 'visible', timeout: 20000 })
    for (const scheme of ['moerk', 'lys']) {
      await tema(page, scheme)
      const linje = page.locator('[data-enkel-kost-tal-uden-plan]')
      await linje.waitFor({ state: 'visible', timeout: 20000 })
      assert.equal((await linje.innerText()).replace(/ /g, ' ').trim(), TEKST)
      assert.equal(await page.locator('[data-ny-kostuge]').count(), 0, 'hul-besked og kosttal samtidig')
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px')
      if (process.env.E2E_SKAERM) await page.screenshot({ path: `${process.env.E2E_SKAERM}/enkel-kost-uden-plan-${scheme}.png` })
    }
    if (fejl.length) throw new Error('browserfejl: ' + fejl.join('; '))
    return 'linjen med tal ses i lys og moerk'
  } finally { await mock.close?.() }
}

const vite = await startVite(), browser = await launchBrowser()
let svigt = null
try {
  console.log('PASS kost uden plan:', await koer(vite, browser))
} catch (e) { svigt = e } finally { await browser.close(); await vite.stop() }
if (svigt) { console.error(svigt); process.exitCode = 1 }
