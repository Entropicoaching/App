// ORDRE 2807: Hjem viser coachens rene skriftlige svar (kun reply), 390 px, lys og mørk.
// Kør: E2E_VITE_PORT=5807 E2E_MOCK_PORT=8907 VITE_SUPABASE_URL=http://127.0.0.1:8907 node e2e/video-skriftligt-svar-hjem-2807.spec.mjs <foer|efter>
import { join } from 'node:path'
import { ATHLETE_USER, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')
const OUT_DIR = 'C:/Users/nugga/Hara/plan/2807'
const fase = process.argv[2] === 'foer' ? 'foer' : 'efter'
const vite = await startVite(); const browser = await launchBrowser()
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
try {
  for (const tema of ['lys', 'moerk']) {
    const s = buildSeed({ withLogs: true, withAnalyzedVideo: true })
    const v = s.tables.video_analyses[0]
    Object.assign(v, { status: 'shared', athlete_seen_at: null, shared_at: new Date().toISOString(),
      athlete_feedback: { reply: [{ text: 'Knaeene ud i bunden, og hold brystet oppe' }] } })
    const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
    const page = await ctx.newPage()
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    try {
      await page.goto(APP_URL + (tema === 'lys' ? '?tema=lys' : '?tema=moerk'))
      await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
      await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      await page.getByText('Coachen har svaret på din video').first().waitFor({ state: 'visible', timeout: 25000 })
      await page.waitForTimeout(500)
      await page.screenshot({ path: join(OUT_DIR, `2807-hjem-${fase}-${tema}.png`), fullPage: true })
      if (fase === 'efter') {
        const kort = page.locator('[data-video-svar]')
        kraev(await kort.count() === 1, `${tema}: kortet Fra din coach med videosvar findes`)
        kraev((await kort.innerText()).includes('Knaeene ud i bunden'), `${tema}: coachens fokus står på kortet`)
        await kort.getByRole('button', { name: 'Se svaret' }).click()
        await page.screenshot({ path: join(OUT_DIR, `2807-efter-klik-${tema}.png`) })
        await page.waitForTimeout(1500)
        kraev(/Knaeene ud i bunden/.test(await page.locator('body').innerText()), `${tema}: Se svaret åbner videofeedbacken`)
      }
    } finally { await ctx.close(); await mock.close?.() }
  }
} finally { await browser.close(); vite.kill?.() }
console.log(fejl ? `${fejl} FEJL` : 'ALT OK'); process.exit(fejl ? 1 : 0)
