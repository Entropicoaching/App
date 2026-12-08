// Ordre 3332 (Marc 7. dec. kl. 13:19: forvirrede atleter): en kostklient i Enkel visning mellem to kostuger ser "Ny kostuge er på vej fra Marc"
// ved 390 px, lys og mørk. En atlet med program ser ikke teksten. Kun syntetisk "Atlet W", mock uden RLS.
// Kør: E2E_VITE_PORT=5332 E2E_MOCK_PORT=8332 VITE_SUPABASE_URL=http://127.0.0.1:8332 node e2e/enkel-ny-kostuge-3332.spec.mjs
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, APP_URL } from './harness.mjs'
import { seed as ugeSeed } from './kost-set-paa-main.spec.mjs'

const MOBILE = { width: 390, height: 844 }
const plus = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const TEKST = 'Ny kostuge er på vej fra Marc'
// Første af 7 dagsplaner starter 7 dage før i dag: dagen efter ugens slut, ingen plan fra i dag.
function seedAtlet(traening) {
  const s = ugeSeed()
  if (!traening) { s.tables.weeks = []; s.tables.sessions = []; s.tables.exercises = []; s.tables.exercise_logs = [] }
  s.tables.kostplan_v1_plans.forEach((p, i) => { p.valid_from = plus(s.today, i - 7) })
  s.tables.kostplan_v1_versions.forEach((v, i) => { v.effective_from = plus(s.today, i - 7) })
  return s
}
const tema = (page, navn) => page.evaluate(v => (v === 'lys' ? document.documentElement.setAttribute('data-tema', 'lys') : document.documentElement.removeAttribute('data-tema')), navn)

async function koer(vite, browser, traening) {
  const s = seedAtlet(traening)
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
    if (traening) {
      await page.waitForTimeout(4000)
      assert.equal(await page.locator('[data-ny-kostuge]').count(), 0, 'atlet med program ser kostuge-teksten')
      return 'ingen tekst for atlet med program'
    }
    for (const scheme of ['moerk', 'lys']) {
      await tema(page, scheme)
      const kort = page.locator('[data-enkel-kost]')
      await kort.waitFor({ state: 'visible', timeout: 20000 })
      assert.match(await kort.innerText(), new RegExp(TEKST), await kort.innerText())
      assert.equal(await kort.locator('button').count(), 0)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px')
      if (process.env.E2E_SKAERM) await page.screenshot({ path: `${process.env.E2E_SKAERM}/enkel-ny-kostuge-${scheme}.png` })
    }
    if (fejl.length) throw new Error('browserfejl: ' + fejl.join('; '))
    return 'teksten ses i lys og moerk'
  } finally { await mock.close?.() }
}

const vite = await startVite(), browser = await launchBrowser()
let svigt = null
try {
  console.log('PASS kostklient:', await koer(vite, browser, false))
  console.log('PASS med program:', await koer(vite, browser, true))
} catch (e) { svigt = e } finally { await browser.close(); await vite.stop() }
if (svigt) { console.error(svigt); process.exitCode = 1 }
