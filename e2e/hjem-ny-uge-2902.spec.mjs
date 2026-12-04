// ORDRE 2902: Hjem siger "Næste uges program er klar · Se ugen", når en senere uge med pas findes; uden ugen ingen linje.
// Kør: E2E_VITE_PORT=5902 E2E_MOCK_PORT=8902 VITE_SUPABASE_URL=http://127.0.0.1:8902 node e2e/hjem-ny-uge-2902.spec.mjs
// WEBKIT=1 måler tryk fra Hjem til næste uges pas som iPhone 13 i WebKit (PLAYWRIGHT_BROWSERS_PATH=0); ellers Chromium ved 390 px.
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const med = process.env.WEBKIT === '1'
const foer = process.env.FOER === '1' // måling på main uden linjen: Program i bundmenuen i stedet
let playwright
if (med) playwright = createRequire(import.meta.url)(join(homedir(), '.cache', 'codex-runtimes', 'codex-primary-runtime', 'dependencies', 'node', 'node_modules', 'playwright'))
const seed = naeste => {
  const s = buildSeed({ withLogs: true })
  if (naeste) {
    const m = new Date(s.tables.weeks[0].start_date + 'T12:00:00Z'); m.setUTCDate(m.getUTCDate() + 7)
    s.tables.weeks.push({ id: 'a2902000-0000-4000-8000-000000000001', athlete_id: ATHLETE_ID, week_number: 2, block_name: 'Base', start_date: m.toISOString().slice(0, 10) })
    s.tables.sessions.push({ id: 'a2902000-0000-4000-8000-000000000002', week_id: 'a2902000-0000-4000-8000-000000000001', title: 'Dag 1 — Bænk', session_order: 1, weekday: 0, athlete_rating: null, athlete_comment: null })
    s.tables.exercises.push({ id: 'a2902000-0000-4000-8000-000000000003', session_id: 'a2902000-0000-4000-8000-000000000002', name: 'Bænkpres', sets: 3, reps: '6-8', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 60 })
  }
  return s
}
const vite = await startVite()
const browser = med ? await playwright.webkit.launch({ headless: true }) : await launchBrowser()
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
try {
  for (const naeste of [true, false]) {
    const mock = createMockSupabase(seed(naeste)); await mock.listen(MOCK_PORT)
    const ctx = await browser.newContext(med ? { ...playwright.devices['iPhone 13'] } : { viewport: { width: 390, height: 844 }, hasTouch: true })
    ctx.setDefaultTimeout(20000)
    await ctx.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    const page = await ctx.newPage()
    const tag = naeste ? 'med næste uge' : 'uden næste uge'
    const konsol = []; page.on('pageerror', e => konsol.push(e.message))
    try {
      await page.goto(APP_URL)
      await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
      await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      await page.getByRole('button', { name: 'Hjem', exact: true }).first().waitFor({ state: 'attached', timeout: 25000 })
      await page.waitForTimeout(1500)
      const skip = page.getByRole('button', { name: /Spring over/ })
      if (await skip.count()) { await skip.first().evaluate(el => el.click()); await page.waitForTimeout(400) }
      await page.locator('[data-u9-pas]').waitFor({ state: 'visible', timeout: 15000 })
      const linje = page.locator('[data-naeste-uge]')
      if (foer) {
        if (!naeste) continue
        await page.getByRole('button', { name: /^Program$/ }).last().tap(); await page.waitForTimeout(1500)
        const nk = page.getByRole('button', { name: /Næste uge →/ }).first(); await nk.waitFor({ state: 'visible', timeout: 10000 }); await nk.tap(); await page.waitForTimeout(1200)
        kraev(await page.getByText(/Bænk/).count() > 0, `${tag} (før): uge 2 vises efter 2 tryk`)
        console.log('TRYK fra Hjem til næste uges pas FØR: 2 (Program i bundmenuen + Næste uge), uden at Hjem nævner ugen')
      } else if (!naeste) kraev(await linje.count() === 0, `${tag}: ingen linje`)
      else {
        await linje.waitFor({ state: 'visible', timeout: 5000 })
        kraev(/Næste uges program er klar · Se ugen/.test(await linje.innerText()), `${tag}: linjen siger det`)
        kraev(await linje.evaluate(el => el.getBoundingClientRect().right <= window.innerWidth), `${tag}: linjen holder sig inden for skærmen`)
        kraev((await linje.boundingBox()).height >= 44, `${tag}: trykflade mindst 44 px`)
        let tryk = 1
        await linje.tap(); await page.waitForTimeout(1500)
        const naesteKnap = page.getByRole('button', { name: /Næste uge →/ }).first()
        await naesteKnap.waitFor({ state: 'visible', timeout: 10000 }); kraev(true, `${tag}: tryk 1 åbner Program`)
        // Ordre 2909: linjen åbner nu uge 2 direkte (Næste uge → er slukket på sidste uge); før 2909 krævede det ét tryk mere.
        if (await naesteKnap.isEnabled()) { tryk++; await naesteKnap.tap(); await page.waitForTimeout(1200) }
        kraev(await page.getByText('Bænkpres').count() > 0 || await page.getByText(/Bænk/).count() > 0, `${tag}: uge 2 vises efter tryk ${tryk}`)
        console.log(`TRYK fra Hjem til næste uges pas: ${tryk} (linjen ${tryk - 1} + Næste uge)`)
        await page.screenshot({ path: join(OUT_DIR, `2902-naeste-uge-${med ? 'webkit' : 'chromium'}.png`), fullPage: true })
      }
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tag}: ingen sidelæns rulning`)
      kraev(konsol.length === 0, `${tag}: ingen sidefejl ${JSON.stringify(konsol.slice(0, 3))}`)
    } finally { await ctx.close(); await mock.close().catch(() => {}) }
  }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: næste uge på Hjem')
