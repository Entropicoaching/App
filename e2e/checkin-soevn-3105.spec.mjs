// ORDRE 3105 (Marc 6. dec.): ugens check-in under Mere foreslår søvn fra ugens dagsform, mærket "fra din dagsform".
// Kun forslag: atleten kan rette, og det, der gemmes, er uændret (sleep_hours i weekly_checkin_v1).
// Mock, 390x844, lys, Chromium, kun syntetiske data.
// Egen kørsel: E2E_VITE_PORT=5305 E2E_MOCK_PORT=8305 VITE_SUPABASE_URL=http://127.0.0.1:8305 node e2e/checkin-soevn-3105.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const rows = mock => mock.table('weekly_checkin_v1').filter(r => r.athlete_id === ATHLETE_ID)
const iDag = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Copenhagen' })
const skift = (dag, n) => { const d = new Date(`${dag}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const mandag = dag => skift(dag, -((new Date(`${dag}T12:00:00Z`).getUTCDay() + 6) % 7))

async function until(fn, timeout = 10000) {
  const end = Date.now() + timeout
  for (;;) {
    const value = await fn()
    if (value) return value
    if (Date.now() > end) throw new Error('tiden løb ud')
    await new Promise(r => setTimeout(r, 200))
  }
}

async function main() {
  const seed = buildSeed()
  // Ugens dagsform: i dag 7,5 t; dagen før ugens mandag (4 t) hører til sidste uge og tæller ikke med.
  const dag = iDag()
  seed.tables.readiness_logs = [
    { id: '99999999-9999-4999-8999-999999993105', athlete_id: ATHLETE_ID, logged_date: skift(mandag(dag), -1),
      sleep_hours: 4, energy: 2, motivation: 2, stress: 4, soreness_level: 3, sore_zones: [], readiness_score: 40 },
    { id: '99999999-9999-4999-8999-999999993106', athlete_id: ATHLETE_ID, logged_date: dag,
      sleep_hours: 7.5, energy: 4, motivation: 4, stress: 2, soreness_level: 2, sore_zones: [], readiness_score: 70 },
  ]
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []
  try {
    const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' })
    await ctx.addInitScript(({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    }, { id: ATHLETE_ID })
    const page = await ctx.newPage(); page.setDefaultTimeout(10000); page.on('pageerror', e => fejl.push(e.message))
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    const mere = page.locator('summary', { hasText: 'Mere i dag' }).first()
    await mere.waitFor({ state: 'visible', timeout: 20000 })
    if (!(await page.locator('[data-home-mere][open]').count())) await mere.click()
    const card = page.locator('[data-home-checkin]')
    await page.locator('[data-home-checkin] > summary').click()
    await card.getByRole('button', { name: 'Send til coach', exact: true }).waitFor({ state: 'visible' })
    const soevn = card.getByLabel('Søvn (timer pr. nat)')
    // Forslaget kommer, når dagsformen er læst; vent kort, før billedet tages.
    await until(async () => (await soevn.inputValue()) !== '', 5000).catch(() => {})
    await soevn.scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(OUT_DIR, 'checkin-soevn-3105.png') })
    assert.equal(await soevn.inputValue(), '7.5', 'søvn er ugens snit fra dagsformen')
    assert.match(await card.innerText(), /Forslag fra din dagsform/)
    assert.equal(await card.getByLabel('Energi').inputValue(), '', 'kun søvn foreslås')
    const bredde = await page.evaluate(() => document.documentElement.scrollWidth)
    assert.ok(bredde <= MOBILE.width + 1, `vandret scroll (${bredde} px)`)
    console.log('OK forslag')

    // Atleten retter forslaget; det, der sendes, er det rettede tal, gemt som før.
    await soevn.fill('7')
    await card.getByRole('button', { name: 'Send til coach', exact: true }).click()
    await until(() => rows(mock).length === 1)
    assert.equal(Number(rows(mock)[0].sleep_hours), 7)
    console.log('OK rettet og sendt')

    assert.deepEqual(fejl, [], 'ingen sidefejl')
    console.log('GRØN: check-in foreslår søvn fra ugens dagsform, atleten kan rette, og afsendelsen er uændret.')
    process.exitCode = 0
  } catch (err) {
    console.error('\nFEJL:', err.message)
    process.exitCode = 1
  } finally {
    await browser.close()
    await vite.stop()
    await mock.close()
  }
}

main()
