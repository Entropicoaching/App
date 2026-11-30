// ORDRE 2632: i det åbne sæt i Dagens pas koster +2,5 kg og RPE 8 hver højst ét tryk (390 px, lys og mørk).
// Kør: E2E_VITE_PORT=5632 E2E_MOCK_PORT=8932 VITE_SUPABASE_URL=http://127.0.0.1:8932 node e2e/atlet-saet-et-tryk-2632.spec.mjs
import { join } from 'node:path'
import { ATHLETE_USER, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const vite = await startVite(); const browser = await launchBrowser()
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
try {
  for (const tema of ['light', 'dark']) {
    const s = buildSeed({ withLogs: true }); s.tables.exercise_logs = []
    const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: tema })
    const page = await ctx.newPage()
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    try {
      await page.goto(APP_URL + (tema === 'light' ? '?tema=lys' : '?tema=moerk'))
      await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
      await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      await page.getByRole('button', { name: /Start dagens pas/ }).click({ timeout: 25000 })
      await page.getByText('Sæt 1 af 4', { exact: true }).waitFor({ state: 'visible' })
      const vaegt = page.locator('[data-field="weight"]'), rpe = page.locator('[data-field="rpe"]')
      const foer = Number((await vaegt.inputValue()).replace(',', '.'))
      let tryk = 0
      const plus = page.locator('[data-step="weight-up"]')
      if (!(await plus.isVisible())) { await page.locator('summary', { hasText: /vægt/i }).first().tap(); tryk++ }
      await plus.tap(); tryk++
      kraev(Number((await vaegt.inputValue()).replace(',', '.')) === foer + 2.5, `${tema}: vægt +2,5 efter ${tryk} tryk (${foer} til ${await vaegt.inputValue()})`)
      kraev(tryk <= 1, `${tema}: vægt +2,5 koster højst 1 tryk`)
      tryk = 0
      const otte = page.locator('[data-step="rpe-8"]')
      if (!(await otte.isVisible())) { await page.locator('summary[data-x], details[data-detail="rpe"] > summary').first().tap(); tryk++ }
      await otte.tap(); tryk++
      kraev((await rpe.inputValue()) === '8', `${tema}: RPE 8 sat efter ${tryk} tryk`)
      kraev(tryk <= 1, `${tema}: RPE 8 koster højst 1 tryk`)
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema}: ingen sidelæns rulning`)
      await page.screenshot({ path: join(OUT_DIR, `2632-${tema}.png`), fullPage: true })
    } finally { await ctx.close(); await mock.close().catch(() => {}) }
  }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: +2,5 kg og RPE 8 med ét tryk')
