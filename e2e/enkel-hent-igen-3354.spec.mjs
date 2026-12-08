// ORDRE 3354: Enkel visning med pas og et gemt program uden net viser samme besked og "Hent igen" som fuld Hjem. 390 px, lys og moerk. Mock.
// Egen koersel: E2E_VITE_PORT=5354 E2E_MOCK_PORT=8354 VITE_SUPABASE_URL=http://127.0.0.1:8354 node e2e/enkel-hent-igen-3354.spec.mjs
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const UD = process.env.UD || 'plan3354'
mkdirSync(UD, { recursive: true })
const FAST = new Date('2026-12-02T09:00:00+01:00')
const flad = t => t.replace(/\s+/g, ' ').trim()

async function koer(skema, browser) {
  const mock = createMockSupabase(buildSeed({ now: FAST })); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: skema === 'moerk' ? 'dark' : 'light' })
  await ctx.addInitScript(({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
  }, { id: ATHLETE_ID })
  const page = await ctx.newPage(); page.setDefaultTimeout(12000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  const ud = { skema }
  try {
    await page.clock.setFixedTime(FAST)
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-enkel-pas]').first().waitFor({ state: 'visible', timeout: 25000 })
    await page.waitForTimeout(1500)
    ud.foerFejl = { linje: await page.locator('[data-enkel-gammelt]').count(), knap: await page.locator('[data-enkel-hent-igen]').count() }
    // Programmet er hentet og gemt. Nu svarer mocken ikke, og siden genindlaeses.
    await page.route('**/rest/v1/weeks*', route => route.abort('internetdisconnected'))
    await page.reload({ timeout: 90000 })
    await page.locator('[data-enkel-visning]').waitFor({ state: 'visible', timeout: 25000 })
    await page.locator('[data-enkel-gammelt]').waitFor({ state: 'visible', timeout: 30000 })
    ud.pas = await page.locator('[data-enkel-pas]').count()
    ud.linje = flad(await page.locator('[data-enkel-gammelt]').innerText())
    ud.knap = await page.locator('[data-enkel-hent-igen]').count()
    ud.bredde = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
    await page.screenshot({ path: join(UD, `hent-igen-${skema}.png`) })
    await page.unroute('**/rest/v1/weeks*')
    await page.locator('[data-enkel-hent-igen]').click()
    await page.waitForTimeout(3500)
    ud.efter = { linje: await page.locator('[data-enkel-gammelt]').count(), knap: await page.locator('[data-enkel-hent-igen]').count(), pas: await page.locator('[data-enkel-pas]').count() }
    ud.fejl = fejl
  } finally { await ctx.close(); await mock.close?.() }
  console.log(`SKAERM ${skema}: ${JSON.stringify(ud)}`)
  return ud
}

async function main() {
  const vite = await startVite(); const browser = await launchBrowser()
  const alt = []
  try { for (const skema of ['lys', 'moerk']) alt.push(await koer(skema, browser)) } finally { await browser.close(); await vite.stop() }
  for (const s of alt) {
    assert.deepEqual(s.fejl, [], `${s.skema}: sidefejl`)
    assert.deepEqual(s.foerFejl, { linje: 0, knap: 0 }, `${s.skema}: besked uden fejl`)
    assert.ok(s.pas > 0, `${s.skema}: pas vises`)
    assert.match(s.linje, /Opdatér programmet|Programmet kunne ikke hentes/)
    assert.equal(s.knap, 1, `${s.skema}: Hent igen`)
    assert.deepEqual(s.efter, { linje: 0, knap: 0, pas: s.pas }, `${s.skema}: efter Hent igen`)
    assert.ok(s.bredde[0] <= s.bredde[1], `${s.skema}: vandret scroll`)
  }
  console.log('enkel-hent-igen-3354: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
