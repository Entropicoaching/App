// ORDRE 3212: retter coachen planen på stævnedagen, beholder atleten sine afgørelser i kladden.
// Egen kørsel: E2E_VITE_PORT=5321 E2E_MOCK_PORT=8321 VITE_SUPABASE_URL=http://127.0.0.1:8321 node e2e/staevnekladde-planret-3212.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const OUT = process.env.E2E_3212_OUT || OUT_DIR
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const init = () => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } }

async function main() {
  const seed = buildSeed()
  seed.tables.athletes[0].competition_date = today
  seed.tables.meet_plans = [{ id: '32120000-0000-4000-8000-0000000000a1', athlete_id: ATHLETE_ID, meet_type: 'sbd', updated_at: `${today}T07:00:00Z`,
    squat1: 140, squat2: 150, squat3: 157.5, bench1: 85, bench2: 90, bench3: 95, dead1: 170, dead2: 180, dead3: 190, notes: null }]
  seed.tables.meet_results = []
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  const fejl = []
  try {
    const ctx = await browser.newContext({ viewport: MOBILE }); await ctx.addInitScript(init)
    const page = await ctx.newPage(); page.setDefaultTimeout(15000); page.on('pageerror', e => fejl.push(e.message))
    const attempt = (lift, n) => page.locator('fieldset', { hasText: `${lift} · forsøg ${n}` })
    const open = async () => {
      await page.getByRole('button', { name: 'Åbn stævnedagen · tast dine forsøg' }).click({ timeout: 30000 })
      await attempt('Squat', 1).waitFor({ state: 'visible' })
    }
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await open()
    await attempt('Squat', 1).getByText('Godkendt', { exact: true }).click()
    await attempt('Squat', 2).getByText('Ikke godkendt', { exact: true }).click()
    await attempt('Bænkpres', 1).getByText('Godkendt', { exact: true }).click()
    await page.getByText('Kladde gemt på denne enhed.').waitFor()

    // Coachen retter tredje squatforsøg midt på stævnedagen; ny planversion.
    Object.assign(mock.table('meet_plans')[0], { squat3: 160, updated_at: `${today}T09:30:00Z` })
    await page.reload()
    await open()
    await page.getByText('Coachen har rettet planen, dine forsøg er bevaret.').waitFor()
    assert.ok(await attempt('Squat', 3).getByText('160 kg').count(), 'den rettede plan vises')
    assert.equal(await attempt('Squat', 1).getByLabel('Godkendt', { exact: true }).isChecked(), true, 'squat 1 bevaret')
    assert.equal(await attempt('Squat', 2).getByLabel('Ikke godkendt', { exact: true }).isChecked(), true, 'squat 2 bevaret')
    assert.equal(await attempt('Bænkpres', 1).getByLabel('Godkendt', { exact: true }).isChecked(), true, 'bænk 1 bevaret')
    const width = await page.evaluate(() => document.documentElement.scrollWidth)
    assert.ok(width <= MOBILE.width, `ingen vandret rulning: ${width}`)
    await page.screenshot({ path: join(OUT, 'staevnekladde-3212-planret-390.png'), fullPage: true })
    assert.deepEqual(fejl, [], `ingen sidefejl: ${JSON.stringify(fejl)}`)
    console.log('staevnekladde-planret-3212: OK')
  } catch (e) { console.error('FEJL:', e); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
main()
