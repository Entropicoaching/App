// ORDRE 2981: på stævnedagen er der én stævneindgang på Hjem; dagens pas står under og uden den store knap.
// Egen kørsel: E2E_VITE_PORT=5981 E2E_MOCK_PORT=8981 VITE_SUPABASE_URL=http://127.0.0.1:8981 node e2e/staevnedag-en-indgang-2981.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const OUT = process.env.E2E_2981_OUT || OUT_DIR
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const init = () => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } }

async function main() {
  const seed = buildSeed()
  seed.tables.athletes[0].competition_date = today
  seed.tables.meet_plans = [{ id: '29810000-0000-4000-8000-0000000000a1', athlete_id: ATHLETE_ID, meet_type: 'sbd',
    squat1: 140, squat2: 150, squat3: 157.5, bench1: 85, bench2: 90, bench3: 95, dead1: 170, dead2: 180, dead3: 190, notes: null }]
  seed.tables.meet_results = []
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  const fejl = []
  try {
    const ctx = await browser.newContext({ viewport: MOBILE }); await ctx.addInitScript(init)
    const page = await ctx.newPage(); page.setDefaultTimeout(15000); page.on('pageerror', e => fejl.push(e.message))
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: 'Åbn stævnedagen · tast dine forsøg' }).waitFor({ state: 'visible', timeout: 30000 })
    await page.waitForTimeout(800)
    assert.equal(await page.locator('[data-staevne-home]').count(), 0, 'det gamle stævnekort er væk')
    assert.equal(await page.getByText('Se Stævne').count(), 0)
    assert.equal(await page.getByText('Stævne i dag').count(), 1, 'én stævneindgang')
    const start = page.locator('[data-pas-start]')
    if (await start.count()) {
      const [a, b] = [await page.locator('[data-staevnedag-hjem]').boundingBox(), await start.boundingBox()]
      assert.ok(b.y > a.y, 'dagens pas står under stævnekortet')
      const bg = await start.evaluate(el => getComputedStyle(el).backgroundColor)
      assert.ok(!/200, 146, 58|c8923a/i.test(bg) && bg !== 'rgb(200, 146, 58)', `ingen primær knap: ${bg}`)
    }
    await page.screenshot({ path: join(OUT, 'staevnedag-2981-hjem-390.png') })
    assert.deepEqual(fejl, [], `ingen sidefejl: ${JSON.stringify(fejl)}`)
    console.log(`staevnedag-en-indgang-2981: OK (pas-knap ${await start.count() ? 'fundet' : 'ikke i seed'})`)
  } catch (e) { console.error('FEJL:', e); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
main()
