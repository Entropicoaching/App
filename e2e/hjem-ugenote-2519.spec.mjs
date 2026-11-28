// ORDRE 2519: coachens ugenote vises på atletens Hjem ("Fra din coach"), højst tre linjer synligt, resten foldet; uden note ingen boks (390 px, lys og mørk).
// Kør: E2E_VITE_PORT=5519 E2E_MOCK_PORT=8919 VITE_SUPABASE_URL=http://127.0.0.1:8919 node e2e/hjem-ugenote-2519.spec.mjs
import { join } from 'node:path'
import { ATHLETE_USER, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const KORT = 'Skruet ned for volumen i denne uge.'
const LANG = 'Denne uge skruer vi ned for volumen, fordi du skrev at benene er trætte. Hold dig til de planlagte vægte, og skriv til mig, hvis noget føles forkert i træningen. Husk søvn og mad.'
const seed = note => { const s = buildSeed({ withLogs: true }); if (note != null) s.tables.weeks[0].coach_note = note; return s }
const vite = await startVite(); const browser = await launchBrowser()
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
try {
  for (const [navn, note] of [['kort', KORT], ['lang', LANG], ['ingen', null]]) for (const tema of ['light', 'dark']) {
    const mock = createMockSupabase(seed(note)); await mock.listen(MOCK_PORT)
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: tema })
    const page = await ctx.newPage()
    const tag = `${navn} ${tema}`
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
      await page.locator('[data-u9-pas]').waitFor({ state: 'visible', timeout: 15000 })
      const boks = page.locator('[data-coach-ugenote]')
      if (note == null) kraev(await boks.count() === 0, `${tag}: ingen tom note-boks`)
      else {
        await boks.waitFor({ state: 'visible', timeout: 5000 })
        const tekst = await boks.innerText()
        kraev(/fra din coach/i.test(tekst), `${tag}: boksen hedder Fra din coach`)
        const p = boks.locator('p').nth(1)
        const linjer = await p.evaluate(el => { const cs = getComputedStyle(el); return Math.round(el.getBoundingClientRect().height / (parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2)) })
        kraev(linjer <= 3, `${tag}: højst 3 linjer synligt (${linjer})`)
        if (navn === 'kort') {
          kraev(tekst.includes(KORT), `${tag}: hele noten ses`)
          kraev(await boks.locator('details').count() === 0, `${tag}: kort note er ikke foldet`)
        } else {
          kraev(await boks.locator('details').count() === 1, `${tag}: resten er foldet`)
          await boks.locator('summary').tap()
          kraev((await boks.innerText()).replace(/\s+/g, ' ').includes('Husk søvn og mad.'), `${tag}: resten ses efter tryk`)
        }
        const ned = await boks.evaluate(el => el.getBoundingClientRect().top - document.querySelector('[data-u9-pas]').getBoundingClientRect().bottom)
        kraev(ned >= 0, `${tag}: noten står under pas-kortet`)
        kraev(await boks.evaluate(el => el.getBoundingClientRect().right <= window.innerWidth), `${tag}: boksen holder sig inden for skærmen`)
      }
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tag}: ingen sidelæns rulning`)
      kraev(konsol.length === 0, `${tag}: ingen sidefejl ${JSON.stringify(konsol.slice(0, 3))}`)
      await page.screenshot({ path: join(OUT_DIR, `2519-${navn}-${tema}.png`), fullPage: true })
    } finally { await ctx.close(); await mock.close().catch(() => {}) }
  }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: coachens ugenote på Hjem')
