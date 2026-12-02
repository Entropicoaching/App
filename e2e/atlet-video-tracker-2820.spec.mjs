// ORDRE 2820: atleten åbner coachens svar og ser sin egen video med stangbanen ovenpå, reps og målte fund. 390 px, lys og mørk,
// afbryderen tændt med ?vat2820=1 mod mocken. Klippet tegnes her med ffmpeg (syntetisk, ingen atletdata).
// Kør: E2E_VITE_PORT=5820 E2E_MOCK_PORT=8920 VITE_SUPABASE_URL=http://127.0.0.1:8920 node e2e/atlet-video-tracker-2820.spec.mjs
import { join } from 'node:path'
import { mkdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import ffmpegPath from 'ffmpeg-static'
import { ATHLETE_ID, ATHLETE_USER, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')
const OUT_DIR = process.env.E2E_OUT_2820 || 'C:/Users/nugga/Hara/plan/2820'
mkdirSync(OUT_DIR, { recursive: true })

// 4 sekunder, 360 x 640, en orange klods der går ned og op to gange (to "reps").
const klip = join(tmpdir(), `e2e-2820-${process.pid}.webm`)
const y = "if(lt(mod(t,2),1),200+mod(t,2)*300,500-(mod(t,2)-1)*300)"
const lavet = spawnSync(ffmpegPath, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0x202020:s=360x640:d=4:r=25',
  '-f', 'lavfi', '-i', 'color=c=orange:s=24x24:d=4:r=25', '-filter_complex', `[0][1]overlay=x=170:y='${y}':eval=frame`,
  '-c:v', 'libvpx', '-b:v', '300k', klip])
if (lavet.status !== 0) { console.log('FEJL klippet kunne ikke laves', String(lavet.stderr)); process.exit(1) }
const bytes = readFileSync(klip)

// Banen i klippets egne pixels: x 182, y fra 212 ned til 512 og op igen, 0,1 s mellem punkter.
const dy = []
for (let i = 0; i < 40; i++) { const t = i * 0.1; const m = t % 2; dy.push(m < 1 ? 30 : -30) }
const barPath = { encoding: 'delta_int', version: 1, coordinate_system: 'video_pixels_top_left', t0_s: 0, dt_s: 0.1,
  x0: 182, y0: 212, dx: dy.map(() => 0), dy, cm_per_px: null, width_px: 360, height_px: 640 }
const metric = value => ({ value, unit: 'm_s', method: 'bar_velocity_phase_v1', eligible: true, confidence: 0.9 })

const vite = await startVite(); const browser = await launchBrowser()
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
try {
  for (const tema of ['lys', 'moerk']) {
    const s = buildSeed({ withLogs: true, withAnalyzedVideo: true })
    const v = s.tables.video_analyses[0]
    const videoPath = `${ATHLETE_ID}/${v.client_analysis_id}.webm`
    Object.assign(v, { status: 'shared', athlete_seen_at: null, shared_at: new Date().toISOString(), video_path: videoPath,
      reps_count: 2, bar_path: barPath,
      rep_details: [{ index: 1, start_s: 0, end_s: 2, valid: true, metrics: { mean_concentric_velocity_m_s: metric(0.52) } },
        { index: 2, start_s: 2, end_s: 4, valid: true, metrics: { mean_concentric_velocity_m_s: metric(0.47) } }],
      findings: [{ kind: 'works', summary: 'OK: Stangen går lodret op' }, { kind: 'focus', summary: 'FLAG: Farten falder fra rep 1 til 2' }],
      athlete_feedback: { reply: [{ text: 'Flot bane, hold farten i rep 2' }] } })
    const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
    // Klippet lægges i mockens lager som ældre klip (Supabase-vejen); e2e har intet videolager.
    await fetch(`http://127.0.0.1:${MOCK_PORT}/storage/v1/object/videocoach-uploads/${videoPath}`, { method: 'PUT',
      headers: { 'content-type': 'video/webm' }, body: bytes })
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
    const page = await ctx.newPage()
    const sideFejl = []
    page.on('pageerror', e => sideFejl.push(String(e)))
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    try {
      await page.goto(APP_URL + (tema === 'lys' ? '?tema=lys&vat2820=1' : '?tema=moerk&vat2820=1'))
      await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
      await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      const kort = page.locator('[data-video-svar]')
      await kort.first().waitFor({ state: 'visible', timeout: 25000 })
      await kort.getByRole('button', { name: 'Se svaret' }).click()
      // Samtalen: videolinjen foldes ud, og "Åbn videofeedback" åbner kortet med afspilningen.
      await page.getByRole('button', { name: /^Video ·/ }).first().click()
      await page.getByRole('button', { name: 'Åbn videofeedback' }).first().click()
      const tracker = page.locator('[data-atlet-tracker="video"]')
      await tracker.waitFor({ state: 'visible', timeout: 20000 })
      const video = tracker.locator('video')
      await page.waitForFunction(() => (document.querySelector('[data-atlet-tracker="video"] video')?.readyState ?? 0) >= 1, null, { timeout: 15000 })
      kraev(await video.count() === 1, `${tema}: atletens video vises i svaret`)
      kraev(await tracker.locator('[data-atlet-reps] button').count() === 2, `${tema}: to reps med fart`)
      kraev((await tracker.innerText()).includes('0,52 m/s'), `${tema}: farten står med dansk komma`)
      kraev((await tracker.innerText()).includes('Stangen går lodret op'), `${tema}: målt fund uden præfiks`)
      kraev(await page.locator('text=Filerne uploades ikke').count() === 0, `${tema}: ingen lokale filvælgere`)
      const boks = await video.boundingBox()
      kraev(boks && boks.width <= 390 && boks.width > 200, `${tema}: videoen passer i 390 px (${Math.round(boks?.width || 0)} px)`)
      // Rep 2 springer til 2 s; banen er tegnet frem til mindst halvdelen.
      await tracker.locator('[data-atlet-reps] button').nth(1).click()
      await page.waitForFunction(() => Number(document.querySelector('[data-atlet-bane]')?.getAttribute('data-atlet-bane') || 0) >= 20, null, { timeout: 10000 })
        .then(() => kraev(true, `${tema}: banen følger videoens tid`), () => kraev(false, `${tema}: banen følger videoens tid`))
      await page.evaluate(() => { const el = document.querySelector('[data-atlet-tracker="video"] video'); el.pause(); el.currentTime = 2.6 })
      await page.waitForTimeout(600)
      await tracker.scrollIntoViewIfNeeded()
      await page.screenshot({ path: join(OUT_DIR, `2820-atlet-tracker-${tema}.png`) })
      kraev(sideFejl.length === 0, `${tema}: ingen sidefejl ${sideFejl.join(' | ')}`)
    } finally { await ctx.close(); await mock.close?.() }
  }
} finally { await browser.close(); vite.kill?.(); rmSync(klip, { force: true }) }
console.log(fejl ? `${fejl} FEJL` : 'ALT OK'); process.exit(fejl ? 1 : 0)
