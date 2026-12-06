// ORDRE 2982: stævnedagen viser squat, bænk og dødløft på én side uden løftvælger. Tæller atletens tryk ved 390 px.
// Egen kørsel: E2E_VITE_PORT=5982 E2E_MOCK_PORT=8982 VITE_SUPABASE_URL=http://127.0.0.1:8982 node e2e/staevne-en-side-2982.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const OUT = process.env.E2E_2982_OUT || OUT_DIR
const MAX_TRYK = 10
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const init = () => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } }

async function login(page, user) {
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}

async function main() {
  const seed = buildSeed()
  seed.tables.athletes[0].competition_date = today
  seed.tables.meet_plans = [{ id: '29820000-0000-4000-8000-0000000000a1', athlete_id: ATHLETE_ID, meet_type: 'sbd',
    squat1: 140, squat2: 150, squat3: 157.5, bench1: 85, bench2: 90, bench3: 95, dead1: 170, dead2: 180, dead3: 190, notes: null }]
  seed.tables.meet_results = []
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  const fejl = []
  try {
    const ctx = await browser.newContext({ viewport: MOBILE }); await ctx.addInitScript(init)
    const atlet = await ctx.newPage(); atlet.setDefaultTimeout(15000); atlet.on('pageerror', e => fejl.push(e.message))
    await login(atlet, ATHLETE_USER)
    const aabn = atlet.getByRole('button', { name: 'Åbn stævnedagen · tast dine forsøg' })
    await aabn.waitFor({ state: 'visible', timeout: 30000 })
    await atlet.waitForTimeout(800)
    await aabn.click()
    const dag = atlet.locator('section[aria-label="Atletens stævnedag"]')
    await dag.getByText('Squat · forsøg 1 · 140 kg').waitFor()
    assert.equal(await dag.locator('select').count(), 0, 'ingen løftvælger')
    assert.equal(await dag.locator('fieldset').count(), 9, 'ni forsøg synlige på én side')
    for (const navn of ['Squat · i gang', 'Bænkpres', 'Dødløft']) await dag.getByText(navn).first().waitFor()
    let tryk = 0
    const valg = ['Godkendt', 'Godkendt', 'Ikke godkendt', 'Godkendt', 'Ikke godkendt', 'Godkendt', 'Godkendt', 'Godkendt', 'Godkendt']
    for (const [i, v] of valg.entries()) { await dag.locator('fieldset').nth(i).getByLabel(v, { exact: true }).check(); tryk++ }
    await dag.getByText('Total: 435 kg').waitFor()
    await dag.getByRole('button', { name: 'Send til coach' }).click(); tryk++
    await dag.getByText(/Sendt til din coach/).waitFor()
    const extra = await atlet.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(extra <= 0, `ingen vandret scroll, fandt ${extra}px`)
    await atlet.screenshot({ path: join(OUT, 'staevne-2982-390.png'), fullPage: true })
    assert.ok(tryk <= MAX_TRYK, `${tryk} tryk efter åbning, højst ${MAX_TRYK}`)
    const rows = mock.table('meet_results')
    assert.equal(rows.length, 1)
    assert.deepEqual({ squat: rows[0].squat, bench: rows[0].bench, deadlift: rows[0].deadlift, total: rows[0].total, entered_by: rows[0].entered_by },
      { squat: 150, bench: 95, deadlift: 190, total: 435, entered_by: 'athlete' })
    assert.deepEqual(fejl, [], `ingen sidefejl: ${JSON.stringify(fejl)}`)
    console.log(`staevne-en-side-2982: OK (${tryk} tryk efter Åbn stævnedagen, ${tryk + 1} med åbningen; før: ca. 14)`)
  } catch (e) { console.error('FEJL:', e); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
main()
