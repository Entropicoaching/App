// ORDRE 3759: Start pas lige efter midnat (rettelse 3735) set ende til ende. Hjem tegnes kl. 23:59:50, uret sættes til 00:00:05,
// atleten trykker Start dagens pas: intet startes på gammel dag, Hjem siger "Dagen er skiftet" på dansk, og andet tryk åbner passet.
// 390 px, lys og mørk, syntetiske data. Kør: E2E_VITE_PORT=5759 E2E_MOCK_PORT=8959 VITE_SUPABASE_URL=http://127.0.0.1:8959 node e2e/hjem-midnat-start-3759.spec.mjs
import { join } from 'node:path'
import { ATHLETE_USER, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const FOER = new Date('2026-12-09T22:59:50Z') // onsdag 23:59:50 dansk tid
const EFTER = new Date('2026-12-09T23:00:05Z') // torsdag 00:00:05
const vite = await startVite(); const browser = await launchBrowser()
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
try {
  for (const [tema, torsdag] of [['light', true], ['dark', true], ['light', false], ['dark', false]]) {
    const s = buildSeed({ now: FOER }); s.tables.exercise_logs = []
    const vf = torsdag ? 'onsdag+torsdag' : 'kun onsdag'
    if (torsdag) {
      const dag2 = '77770000-0000-4000-8000-000000000002'
      s.tables.sessions.push({ id: dag2, week_id: s.tables.weeks[0].id, title: 'Dag 2 - Bænk', session_order: 2, weekday: s.tables.sessions[0].weekday + 1, athlete_rating: null, athlete_comment: null })
      s.tables.exercises.push({ id: '77770000-0000-4000-8000-000000000003', session_id: dag2, name: 'Bænk', sets: 3, reps: '6-8', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 60 })
    }
    const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: tema, timezoneId: 'Europe/Copenhagen' })
    const page = await ctx.newPage()
    const konsol = []
    page.on('pageerror', e => konsol.push(e.message))
    await page.clock.setFixedTime(FOER)
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    try {
      await page.goto(APP_URL, { timeout: 150000 })
      await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
      await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      await page.getByRole('button', { name: 'Hjem', exact: true }).first().waitFor({ state: 'attached', timeout: 25000 })
      await page.waitForTimeout(1500)
      const skip = page.getByRole('button', { name: /Spring over/ })
      if (await skip.count()) { await skip.first().evaluate(el => el.click()); await page.waitForTimeout(400) }
      const start = page.locator('[data-pas-start]')
      await start.waitFor({ state: 'visible', timeout: 15000 })
      kraev(/Start dagens pas/.test(await start.innerText()), `${tema} ${vf}: kl. 23:59:50 står Start dagens pas`)
      // Uret går over midnat uden at 30 s-uret når at tegne igen.
      await page.clock.setFixedTime(EFTER)
      await start.tap()
      const besked = page.locator('[data-dag-skiftet]')
      await besked.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {})
      const tekst = await besked.count() ? await besked.innerText() : ''
      const hjem = await page.locator('main').first().innerText()
      // Ordre 3791: linjen står også, når dagens eneste pas lå i går (intet næste pas); Hjem siger stadig, at intet er planlagt.
      kraev(/Dagen er skiftet, og Hjem er opdateret. Tryk på Start igen./.test(tekst), `${tema} ${vf}: første tryk efter midnat giver dansk linje "${tekst}"`)
      if (!torsdag) kraev(/Intet kommende pas planlagt/.test(hjem), `${tema} ${vf}: Hjem siger stadig, at intet pas er planlagt`)
      if (torsdag || tema === 'light') await page.screenshot({ path: join(OUT_DIR, `3759-efter-midnat-${torsdag ? 'to' : 'on'}-${tema}.png`) })
      const nyStart = page.locator('[data-pas-start]')
      if (await nyStart.count()) {
        await nyStart.first().tap(); await page.waitForTimeout(1500)
        const body = await page.locator('body').innerText()
        const aabnet = /Sæt 1|Log sæt|Afslut pas|Afslut/.test(body) || !(await page.locator('[data-pas-start]').count())
        kraev(aabnet, `${tema} ${vf}: andet tryk åbner passet eller Hjem skifter væk fra Start`)
      } else kraev(true, `${tema} ${vf}: efter midnat er der intet pas at starte i dag (ingen Start-knap)`)
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema} ${vf}: ingen sidelæns rulning`)
      kraev(konsol.length === 0, `${tema} ${vf}: ingen sidefejl ${JSON.stringify(konsol.slice(0, 3))}`)
    } finally { await ctx.close(); await mock.close().catch(() => {}) }
  }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: Start pas efter midnat')
