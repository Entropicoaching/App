// ORDRE 3983: plan der starter i morgen: Dagens kostvane viser planens 7 dage (0 af 7), ikke 0 af 4. Mock, 390 og 1280 px, syntetisk atlet.
// Kør: E2E_VITE_PORT=5393 E2E_MOCK_PORT=8993 VITE_SUPABASE_URL=http://127.0.0.1:8993 E2E_HIDE_TABLES=1 node e2e/kostvane-planstart-3983.spec.mjs
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, APP_URL } from './harness.mjs'
import { seed as ugeSeed } from './kost-set-paa-main.spec.mjs'

const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const plus = (dag, n) => new Date(Date.parse(dag + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const s = ugeSeed()
// Syv sendte dage, første dag i morgen: ingen planmåltider i dag.
s.tables.kostplan_v1_plans.forEach((plan, i) => { plan.valid_from = plus(s.today, i + 1) })
s.tables.kostplan_v1_versions.forEach((v, i) => { v.effective_from = plus(s.today, i + 1) })
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), errors = []
let fejl = null
try {
  for (const bredde of [390, 1280]) {
    const ctx = await browser.newContext({ viewport: { width: bredde, height: 900 }, colorScheme: 'dark' }), page = await ctx.newPage()
    page.on('pageerror', err => errors.push(err.message))
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
    await page.getByRole('region', { name: 'Kost i dag' }).waitFor({ timeout: 20000 })
    await page.locator('[data-kost-ny-plan]').first().waitFor({ timeout: 15000 })
    await page.getByRole('button', { name: 'Uge og indkøb' }).first().click()
    const kort = page.getByRole('region', { name: 'Dagens kostvane' })
    await kort.waitFor({ timeout: 15000 })
    await page.waitForTimeout(800)
    const tekst = await kort.innerText()
    krav(/0 af 7 kostdage/.test(tekst), `${bredde}: forventede 0 af 7: ${tekst}`)
    krav(!/af 4 kostdage/.test(tekst), `${bredde}: må ikke vise af 4: ${tekst}`)
    krav(await page.evaluate(() => document.documentElement.scrollWidth) <= bredde + 1, `${bredde}: vandret scroll`)
    await kort.scrollIntoViewIfNeeded()
    await page.screenshot({ path: `plan/3983/kostvane-planstart-3983-${bredde}.png` })
    console.log(bredde, 'OK:', tekst.replace(/\n+/g, ' | ').slice(0, 160))
    await ctx.close()
  }
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
  console.log('PASS 3983')
} catch (e) { fejl = e } finally { await browser.close(); await vite.stop(); await mock.close?.() }
if (fejl) { console.error('FAIL 3983', fejl); process.exitCode = 1 }
