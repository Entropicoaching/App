// ORDRE 3279: kan atleten i Enkel visning logge smerte (og søvn) med højst to tryk, når Hjem uden Enkel tilbyder det? Måling først.
// Vand og måltid i Enkel dækkes af enkel-kost-3259.spec.mjs (Kost, ét tryk). Mock, 390 px, syntetisk atlet.
// Egen kørsel: E2E_VITE_PORT=5279 E2E_MOCK_PORT=8279 VITE_SUPABASE_URL=http://127.0.0.1:8279 node e2e/enkel-hurtig-3279.spec.mjs
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { u7Seed } from './u7-kost-data.spec.mjs'

const danishToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())

async function maal(browser, enkel) {
  const mock = createMockSupabase(u7Seed(true)); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await ctx.addInitScript(({ id, enkel }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    if (enkel) localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
  }, { id: ATHLETE_ID, enkel })
  const page = await ctx.newPage(); page.setDefaultTimeout(10000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  try {
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator(enkel ? '[data-enkel-visning]' : '[data-u5-today]').waitFor({ state: 'visible', timeout: 25000 })
    await page.waitForTimeout(2500)
    const felt = page.locator('[data-u7-day-feeling]')
    const synlig = await felt.count()
    let tryk = 0
    if (synlig) {
      await felt.first().scrollIntoViewIfNeeded()
      await felt.first().getByRole('button', { name: 'Smerte 9' }).click(); tryk += 1
      const t0 = Date.now()
      while (!mock.table('tracking_daily_v1').some(r => r.logged_date === danishToday() && r.pain === 9) && Date.now() - t0 < 10000) await page.waitForTimeout(200)
    }
    const gemt = mock.table('tracking_daily_v1').filter(r => r.pain === 9).length
    return { enkel, synlig, tryk, gemt, fejl }
  } finally { await ctx.close(); await mock.close?.() }
}

async function main() {
  const vite = await startVite(); const browser = await launchBrowser(); const r = []
  try { for (const enkel of [false, true]) r.push(await maal(browser, enkel)) } finally { await browser.close(); await vite.stop() }
  for (const x of r) console.log(`MAAL enkel=${x.enkel} smerteKort=${x.synlig} tryk=${x.tryk} gemt=${x.gemt} fejl=${x.fejl.length}`)
  const hjem = r.find(x => !x.enkel), enkel = r.find(x => x.enkel)
  assert.ok(hjem.synlig > 0 && hjem.gemt === 1, 'Hjem uden Enkel tilbyder og gemmer smerte')
  assert.ok(enkel.synlig > 0 && enkel.tryk <= 2 && enkel.gemt === 1, `Enkel visning tilbyder og gemmer smerte: ${JSON.stringify(enkel)}`)
  assert.deepEqual(enkel.fejl, [], 'ingen browserfejl')
  console.log('enkel-hurtig-3279: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
