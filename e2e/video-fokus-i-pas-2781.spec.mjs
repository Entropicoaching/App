// ORDRE 2781: dagens pas viser coachens fokus fra videosvaret ved øvelsen med samme løft, 390 px, lys og mørk.
// Kør: E2E_VITE_PORT=5781 E2E_MOCK_PORT=8981 VITE_SUPABASE_URL=http://127.0.0.1:8981 node e2e/video-fokus-i-pas-2781.spec.mjs
import { join } from 'node:path'
import { ATHLETE_USER, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')
const OUT_DIR = 'C:/Users/nugga/Hara/plan/2781'
const vite = await startVite(); const browser = await launchBrowser()
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
try {
  for (const [tema, lift, forventFokus] of [['lys', 'squat', true], ['moerk', 'squat', true], ['andet-loeft', 'bench', false]]) {
    const s = buildSeed({ withLogs: true, withAnalyzedVideo: true })
    Object.assign(s.tables.video_analyses[0], { lift, status: 'shared', athlete_seen_at: null, shared_at: new Date().toISOString(),
      athlete_feedback: { works: [{ text: 'Stangen holder sig tæt på kroppen' }],
        focus: [{ text: 'Hold brystet oppe i bunden, så stangen ikke følger efter' }], next_set: [{ text: 'Pause et sekund i bunden' }] } })
    const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
    const page = await ctx.newPage()
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    try {
      await page.goto(APP_URL + (tema === 'moerk' ? '?tema=moerk' : '?tema=lys'))
      await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
      await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      await page.getByText('Coachen har svaret på din video').first().waitFor({ state: 'visible', timeout: 25000 })
      await page.getByRole('button', { name: /Start dagens pas/ }).click()
      await page.locator('[data-heading]').waitFor({ state: 'visible', timeout: 15000 })
      await page.waitForTimeout(500)
      const linje = page.locator('[data-video-fokus]')
      if (forventFokus) {
        kraev(await linje.count() === 1, `${tema}: én fokuslinje i passet`)
        kraev((await linje.innerText()) === 'Coachens fokus: Hold brystet oppe i bunden, så stangen ikke følger efter', `${tema}: linjen har coachens fokus`)
        await page.screenshot({ path: join(OUT_DIR, `2781-pas-${tema}.png`), fullPage: true })
      } else kraev(await linje.count() === 0, `${tema}: andet løft giver ingen linje`)
    } finally { await ctx.close(); await mock.close?.() }
  }
} finally { await browser.close(); vite.kill?.() }
console.log(fejl ? `${fejl} FEJL` : 'ALT OK'); process.exit(fejl ? 1 : 0)
