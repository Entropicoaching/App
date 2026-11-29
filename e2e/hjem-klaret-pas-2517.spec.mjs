// ORDRE 2517: efter klaret pas siger Hjem roligt "Næste pas står under Program." (ikke "kontakt din coach"),
// og foldens øvelseslinjer viser sæt, reps og vægt uden brud ud over skærmen (390 px, lys og mørk).
// Kør: E2E_VITE_PORT=5517 E2E_MOCK_PORT=8917 VITE_SUPABASE_URL=http://127.0.0.1:8917 node e2e/hjem-klaret-pas-2517.spec.mjs
import { join } from 'node:path'
import { ATHLETE_USER, ATHLETE_ID, EXERCISE_ID, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const seed = klaret => {
  const s = buildSeed({ withLogs: true })
  if (klaret) s.tables.exercise_logs.push({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4', exercise_id: EXERCISE_ID, athlete_id: ATHLETE_ID, set_number: 4,
    weight: 80, reps_completed: 5, note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: new Date().toISOString() })
  else s.tables.exercise_logs = []
  return s
}
const vite = await startVite(); const browser = await launchBrowser()
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
try {
  for (const klaret of [true, false]) for (const tema of ['light', 'dark']) {
    const mock = createMockSupabase(seed(klaret)); await mock.listen(MOCK_PORT)
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: tema })
    const page = await ctx.newPage()
    const tag = `${klaret ? 'klaret' : 'aabent'} ${tema}`
    const konsol = []
    page.on('pageerror', e => konsol.push(e.message))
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
      const body = await page.locator('body').innerText()
      if (klaret) {
        kraev(/Godt arbejde i dag/.test(await page.locator('h1').first().innerText()), `${tag}: overskriften siger Godt arbejde i dag`)
        kraev(!/kontakt din coach/i.test(body), `${tag}: klaret pas viser ikke "kontakt din coach"`)
        kraev(/Næste pas står under Program\./.test(await kort.innerText()), `${tag}: kortet siger Næste pas står under Program.`)
      } else {
        await kort.locator('summary', { hasText: 'Se øvelser og coachnoter' }).tap()
        const li = await kort.locator('details li').allInnerTexts()
        kraev(li.length === 1 && /^Squat · 4 sæt × 4-6 · 80 kg · RPE 8$/.test(li[0]), `${tag}: folden viser "${li[0]}"`)
        const brud = await kort.locator('details li').evaluateAll(els => els.map(e => e.getBoundingClientRect().right - window.innerWidth))
        kraev(brud.every(b => b <= 0), `${tag}: foldens linjer holder sig inden for skærmen`)
      }
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tag}: ingen sidelæns rulning`)
      kraev(konsol.length === 0, `${tag}: ingen sidefejl ${JSON.stringify(konsol.slice(0, 3))}`)
      await page.screenshot({ path: join(OUT_DIR, `2517-${klaret ? 'klaret' : 'aabent'}-${tema}.png`), fullPage: true })
    } finally { await ctx.close(); await mock.close().catch(() => {}) }
  }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: Hjem efter klaret pas og foldens øvelseslinjer')
