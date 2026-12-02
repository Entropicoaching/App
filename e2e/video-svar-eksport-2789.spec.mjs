// ORDRE 2789: "Gem som video" hos atleten (390 px, lys og mørk). Mock, syntetisk atlet, ffmpeg-testbillede og -lyd.
// Kørsel: E2E_VITE_PORT=5789 E2E_MOCK_PORT=8989 VITE_SUPABASE_URL=http://127.0.0.1:8989 node e2e/video-svar-eksport-2789.spec.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import ffmpegPath from 'ffmpeg-static'
import { buildSeed, ATHLETE_USER } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const s = buildSeed({ withAnalyzedVideo: true })
s.tables.video_talesvar = []
const analyse = s.tables.video_analyses[0]
const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
const base = `http://127.0.0.1:${MOCK_PORT}/storage/v1/object`
const klip = join(tmpdir(), `eksport-2789-${process.pid}.webm`), lyd = join(tmpdir(), `eksport-2789-${process.pid}-lyd.webm`)
const ff = (args) => assert.equal(spawnSync(ffmpegPath, ['-y', '-loglevel', 'error', ...args]).status, 0)
ff(['-f', 'lavfi', '-i', 'testsrc2=size=360x640:rate=30', '-t', '4', '-c:v', 'libvpx', '-b:v', '400k', klip])
ff(['-f', 'lavfi', '-i', 'sine=frequency=330:duration=3', '-c:a', 'libopus', '-b:a', '32k', lyd])
const put = (path, fil, type) => fetch(`${base}/${path}`, { method: 'PUT', headers: { 'content-type': type, 'x-upsert': 'true' }, body: readFileSync(fil) })
assert.equal((await put(`videocoach-uploads/${analyse.video_path}`, klip, 'video/webm')).ok, true)
const id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const audioPath = `${analyse.athlete_id}/${analyse.id}/${id}.webm`
assert.equal((await put(`video-talesvar/${audioPath}`, lyd, 'audio/webm')).ok, true)
rmSync(klip, { force: true }); rmSync(lyd, { force: true })
mock.table('video_talesvar').push({ id, analysis_id: analyse.id, athlete_id: analyse.athlete_id, coach_id: analyse.coach_id ?? null, lift: analyse.lift || null,
  video_path: analyse.video_path, audio_path: audioPath, audio_mime: 'audio/webm', duration_ms: 3000, focus: 'Brystet op',
  events: [{ t: 0, k: 'spil', v: 0 }, { t: 1000, k: 'frys', v: 1 }, { t: 1200, k: 'pil', p: [[0.3, 0.65], [0.55, 0.4]] }], athlete_seen_at: null })
mock.table('video_analyses')[0].status = 'shared'
mock.table('video_analyses')[0].athlete_feedback = { ...(analyse.athlete_feedback || {}), talesvar: { id, duration_ms: 3000, focus: 'Brystet op' } }
delete mock.table('video_analyses')[0].video_path

const vite = await startVite(), browser = await launchBrowser()
const login = async (page, user) => {
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(user.email); await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}
let netvaerkEfterKnap = []
try {
  for (const skema of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: skema, acceptDownloads: true })
    const page = await ctx.newPage()
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    await login(page, ATHLETE_USER)
    await page.getByRole('button', { name: /^Beskeder/ }).first().click({ timeout: 25000 })
    await page.waitForFunction(() => document.body.innerText.includes('Coachen har talt og tegnet over din video'), null, { timeout: 25000 })
    const aaben = page.getByRole('button', { name: 'Åbn videofeedback' }).first()
    if (!(await aaben.isVisible())) await page.locator('button[aria-expanded="false"]').filter({ hasText: /Squat|video/i }).first().click()
    await aaben.click()
    await page.getByRole('button', { name: /Afspil coachens gennemgang/ }).first().click()
    const dlg = page.locator('[data-talesvar="2764"]')
    await dlg.waitFor({ state: 'visible', timeout: 15000 })
    await page.waitForFunction(() => document.querySelector('[data-talesvar] video')?.readyState >= 2, null, { timeout: 15000 })
    const gem = dlg.getByRole('button', { name: 'Gem som video', exact: true })
    await gem.waitFor({ state: 'visible', timeout: 5000 })
    const skriv = []
    page.on('request', r => { if (r.method() !== 'GET') skriv.push(`${r.method()} ${r.url()}`) })
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 40000 }), gem.click()])
    const sti = join(tmpdir(), `eksport-2789-ud-${skema}-${process.pid}-${dl.suggestedFilename()}`)
    await dl.saveAs(sti)
    const bytes = statSync(sti).size
    assert.ok(bytes > 0, `filen er over 0 byte (${bytes})`)
    assert.match(dl.suggestedFilename(), /^coachens-gennemgang\.(mp4|webm)$/)
    await dlg.getByText(/Intet er sendt til serveren/).waitFor({ timeout: 10000 })
    netvaerkEfterKnap = skriv.filter(x => !/athlete_seen_at|video_talesvar/.test(x))
    assert.deepEqual(netvaerkEfterKnap, [], 'ingen skrivende netværkskald ved eksport: ' + netvaerkEfterKnap.join(', '))
    assert.ok(await page.evaluate(() => { const d = document.querySelector('[data-talesvar]'); return d.scrollWidth <= d.clientWidth }), 'ingen vandret scroll')
    if (process.env.SKAERM) await page.screenshot({ path: `${process.env.SKAERM}-${skema}.png` })
    console.log(`${skema}: ${dl.suggestedFilename()} ${bytes} byte`)
    rmSync(sti, { force: true })
    await ctx.close()
  }
  // Uden MediaRecorder skjules knappen.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' }); const page = await ctx.newPage()
  await page.addInitScript(() => { delete window.MediaRecorder; try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  await login(page, ATHLETE_USER)
  await page.getByRole('button', { name: /^Beskeder/ }).first().click({ timeout: 25000 })
  await page.waitForFunction(() => document.body.innerText.includes('Coachen har talt og tegnet over din video'), null, { timeout: 25000 })
  const aaben = page.getByRole('button', { name: 'Åbn videofeedback' }).first()
  if (!(await aaben.isVisible())) await page.locator('button[aria-expanded="false"]').filter({ hasText: /Squat|video/i }).first().click()
  await aaben.click()
  await page.getByRole('button', { name: /Afspil coachens gennemgang/ }).first().click()
  await page.locator('[data-talesvar="2764"]').waitFor({ state: 'visible', timeout: 15000 })
  assert.equal(await page.locator('[data-gem-video]').count(), 0, 'knappen skjules uden MediaRecorder')
  await ctx.close()
  console.log('video-svar-eksport-2789: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
