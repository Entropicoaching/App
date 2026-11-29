// ORDRE 2565: foldet "Se øvelser og coachnoter" på atletens Hjem viser coachens intensitet efter vægten, én gang,
// uden sidelæns rulning (390 px, lys og mørk, syntetiske data).
// Kør: E2E_VITE_PORT=5565 E2E_MOCK_PORT=8965 VITE_SUPABASE_URL=http://127.0.0.1:8965 node e2e/hjem-fold-intensitet-2565.spec.mjs
import { ATHLETE_USER, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')
const seed = () => { const s = buildSeed({ withLogs: true }); s.tables.exercise_logs = []; return s }
const vite = await startVite(); const browser = await launchBrowser()
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
try {
  for (const tema of ['light', 'dark']) {
    const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: tema })
    const page = await ctx.newPage()
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    try {
      await page.goto(APP_URL)
      await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
      await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      await page.getByRole('button', { name: 'Hjem', exact: true }).first().waitFor({ state: 'attached', timeout: 25000 })
      await page.waitForTimeout(1500)
      const skip = page.getByRole('button', { name: /Spring over/ })
      if (await skip.count()) { await skip.first().evaluate(el => el.click()); await page.waitForTimeout(400) }
      const kort = page.locator('[data-u9-pas]')
      await kort.waitFor({ state: 'visible', timeout: 15000 })
      await kort.locator('summary', { hasText: 'Se øvelser og coachnoter' }).tap()
      const li = await kort.locator('details li').allInnerTexts()
      kraev(li.length === 1 && li[0] === 'Squat · 4 sæt × 4-6 · 80 kg · RPE 8', `${tema}: folden viser "${li[0]}"`)
      kraev(((await kort.locator('details').innerText()).match(/RPE 8/g) || []).length === 1, `${tema}: intensiteten står én gang i folden`)
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema}: ingen sidelæns rulning`)
    } finally { await ctx.close(); await mock.close().catch(() => {}) }
  }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: foldens intensitet på Hjem')
