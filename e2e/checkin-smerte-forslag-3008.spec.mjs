// Ordre 3008: ugens check-in foreslår ugens højeste smerte fra dagsformen (tracking_daily_v1), 390 px, mock, syntetiske data.
// Egen kørsel: E2E_VITE_PORT=5008 E2E_MOCK_PORT=8008 VITE_SUPABASE_URL=http://127.0.0.1:8008 node e2e/checkin-smerte-forslag-3008.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const rows = mock => mock.table('weekly_checkin_v1').filter(r => r.athlete_id === ATHLETE_ID)

async function until(fn, timeout = 10000) {
  const end = Date.now() + timeout
  for (;;) {
    const value = await fn()
    if (value) return value
    if (Date.now() > end) throw new Error('tiden løb ud')
    await new Promise(r => setTimeout(r, 200))
  }
}

const dansk = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())

async function main() {
  const vite = await startVite(); const browser = await launchBrowser()
  const mock = createMockSupabase(buildSeed({ withLogs: true })); await mock.listen(MOCK_PORT)
  const fejl = []
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  try {
    mock.table('tracking_daily_v1').push({ athlete_id: ATHLETE_ID, logged_date: dansk(), sleep_quality: 3, pain: 7, pain_location: 'syntetisk' })
    await ctx.addInitScript(({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    }, { id: ATHLETE_ID })
    const page = await ctx.newPage(); page.setDefaultTimeout(10000); page.on('pageerror', e => fejl.push(e.message))
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-u9-pas]').waitFor({ state: 'visible', timeout: 20000 })
    await page.getByRole('button', { name: /Start dagens pas/ }).first().click()
    await page.getByText('Sæt 4 af 4', { exact: true }).waitFor({ state: 'visible', timeout: 15000 })
    await page.getByRole('button', { name: /^Som (planlagt|sidste sæt)$/ }).first().click(); await page.waitForTimeout(700)
    const lukPas = page.getByRole('button', { name: 'Luk pas', exact: true })
    if (await lukPas.count()) await lukPas.first().click().catch(() => {})
    const kort = page.locator('[data-checkin-aabner-selv]')
    await kort.waitFor({ state: 'visible', timeout: 15000 })
    assert.equal(await kort.getByLabel('Smerte').inputValue(), '7', 'smerte foreslået fra dagsformen')
    assert.match(await kort.innerText(), /Smerte: højest 7\/10/)
    await kort.scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(OUT_DIR, 'checkin-smerte-forslag-3008-390.png') })
    await kort.getByRole('button', { name: 'Send til coach', exact: true }).click()
    const end = Date.now() + 10000
    while (!mock.table('weekly_checkin_v1').some(r => r.athlete_id === ATHLETE_ID && r.pain === 7)) {
      if (Date.now() > end) throw new Error('check-in med smerte 7 blev ikke sendt')
      await new Promise(r => setTimeout(r, 200))
    }
    assert.deepEqual(fejl, [])
    console.log('checkin-smerte-forslag-3008: PASS')
  } finally {
    await ctx.close(); await mock.close?.(); await browser.close(); await vite.stop()
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
