// ORDRE 4209: et sæt med forudfyldt kg og reps logges med højst to tryk (RPE + godkend), og forslaget
// til næste sæt (kg ud fra RPE, afrundet til 2,5 kg) står under det loggede sæt. 390 px. Syntetiske data.
// Kør: E2E_VITE_PORT=5209 E2E_MOCK_PORT=8909 VITE_SUPABASE_URL=http://127.0.0.1:8909 node e2e/saet-to-tryk-4209.spec.mjs
import { join } from 'node:path'
import { ATHLETE_USER, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const vite = await startVite(); const browser = await launchBrowser()
const navn = process.env.E2E_4209_NAVN || 'efter'
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
try {
  const s = buildSeed({ withLogs: true }); s.tables.exercise_logs = []
  const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const page = await ctx.newPage()
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  try {
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: /Start dagens pas/ }).click({ timeout: 25000 })
    await page.getByText('Sæt 1 af 4', { exact: true }).waitFor({ state: 'visible' })
    const vaegt = page.locator('[data-field="weight"]')
    const kg = async () => Number((await vaegt.inputValue()).replace(',', '.'))
    // Et sæt: vælg RPE (åbn feltet, hvis det er foldet), tryk godkend. Hvert tap tælles.
    const logSaet = async (rpe, naeste) => {
      let tryk = 0
      const knap = page.locator(`[data-step="rpe-${rpe}"]`)
      if (!(await knap.isVisible())) { await page.locator('details[data-detail="rpe"] > summary').first().tap(); tryk++ }
      await knap.tap(); tryk++
      const godkend = page.locator('form[aria-label="Registrer sæt"] button.approve')
      await godkend.tap(); tryk++
      await page.getByText(naeste, { exact: true }).waitFor({ state: 'visible', timeout: 15000 })
      return tryk
    }
    const top = await kg()
    const t1 = await logSaet('9', 'Sæt 2 af 4')
    kraev(t1 <= 2, `topsæt (${top} kg, RPE 9) logget med ${t1} tryk, højst 2`)
    // Planen siger RPE 8; topsættet blev RPE 9, så forslaget er 80 * (1 - 0,03) = 77,6, afrundet 77,5 kg.
    const forslag = page.locator('[data-naeste-saet-forslag]')
    const synlig = await forslag.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false)
    const tekst = synlig ? (await forslag.textContent()) : ''
    kraev(synlig && tekst.includes('77,5 kg'), `forslag under det loggede sæt: "${tekst}"`)
    const logget = page.locator('[data-loget-saet]')
    kraev(await logget.isVisible().catch(() => false), 'det loggede sæt står over forslaget')
    if (synlig) {
      const [a, b] = [await logget.boundingBox(), await forslag.boundingBox()]
      kraev(a && b && b.y >= a.y, 'forslaget står under det loggede sæt')
    }
    await page.screenshot({ path: join(OUT_DIR, `4209-${navn}-forslag-390.png`), fullPage: false })
    // Back-off: forudfyldt med forslaget (eller sidste sæt før), RPE 8 og godkend.
    const backoff = await kg()
    const t2 = await logSaet('8', 'Sæt 3 af 4')
    kraev(t2 <= 2, `back-off (${backoff} kg, RPE 8) logget med ${t2} tryk, højst 2`)
    const rows = mock.table('exercise_logs')
    kraev(rows.length >= 2 && rows.some(r => Number(r.rpe_actual) === 9) && rows.some(r => Number(r.rpe_actual) === 8), `mock har to sæt med RPE 9 og 8 (${rows.length} rækker)`)
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning')
    console.log(`TRYK topsæt=${t1} backoff=${t2} kg top=${top} backoff=${backoff}`)
  } finally { await ctx.close(); await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: sæt med to tryk og forslag til næste sæt')
