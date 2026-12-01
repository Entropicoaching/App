// ORDRE 2764: coachens gennemgang med tale og tegning oven på atletens video (mock, syntetisk, 390x844, mørkt).
// Mikrofonen er syntetisk støj (værste fald for Opus), klippet er et ffmpeg-testbillede. Tæller tryk fra åbnet video
// til sendt, måler lydens størrelse pr. minut og tjekker at atleten afspiller tale og pil oven på sin egen video.
// Kørsel: E2E_VITE_PORT=5764 E2E_MOCK_PORT=8964 VITE_SUPABASE_URL=http://127.0.0.1:8964 SKAERM=<sti-præfiks> node e2e/video-svar-tale-2764.spec.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import ffmpegPath from 'ffmpeg-static'
import { buildSeed, COACH_USER, ATHLETE_USER } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const FOKUS = 'Brystet op ud af hullet'
const s = buildSeed({ withAnalyzedVideo: true })
s.tables.video_talesvar = []
const analyse = s.tables.video_analyses[0]
const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)

const klip = join(tmpdir(), `talesvar-2764-${process.pid}.webm`)
const ff = spawnSync(ffmpegPath, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=360x640:rate=30', '-t', '4',
  '-c:v', 'libvpx', '-b:v', '400k', klip])
assert.equal(ff.status, 0, String(ff.stderr))
const put = await fetch(`http://127.0.0.1:${MOCK_PORT}/storage/v1/object/videocoach-uploads/${analyse.video_path}`,
  { method: 'PUT', headers: { 'content-type': 'video/webm', 'x-upsert': 'true' }, body: readFileSync(klip) })
assert.equal(put.ok, true, 'syntetisk klip lagt i mockens lager')
rmSync(klip, { force: true })

// Syntetisk mikrofon: hvid støj gennem WebAudio, så MediaRecorder optager rigtig Opus.
const falskMikrofon = () => {
  navigator.mediaDevices.getUserMedia = async () => {
    const ac = new AudioContext(); await ac.resume()
    const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = buf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 0.4 * Math.sin(i / 900)
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true
    const dst = ac.createMediaStreamDestination(); src.connect(dst); src.start()
    return dst.stream
  }
}

const vite = await startVite(), browser = await launchBrowser()
const login = async (page, user) => {
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(user.email); await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}
const ingenVandretScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' }); const page = await ctx.newPage()
  await page.addInitScript(falskMikrofon)
  await login(page, COACH_USER)
  await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().waitFor({ timeout: 20000 })
  await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click()
  await page.waitForTimeout(1500)
  await page.locator('button[aria-expanded]').filter({ hasText: '▾' }).first().click()
  await page.getByRole('button', { name: /Analyse$/ }).click()
  let tryk = 0
  await page.getByRole('button', { name: 'Gennemgå måling' }).first().click(); tryk++
  await page.getByRole('button', { name: 'Tal og tegn' }).click(); tryk++
  const dlg = page.locator('[data-talesvar="2764"]')
  await dlg.waitFor({ state: 'visible', timeout: 15000 })
  await page.waitForFunction(() => document.querySelector('[data-talesvar] video')?.readyState >= 2, null, { timeout: 15000 })
  await dlg.getByRole('button', { name: 'Start', exact: true }).click(); tryk++
  await dlg.getByRole('button', { name: 'Spil', exact: true }).click(); tryk++
  await page.waitForTimeout(1500)
  await dlg.getByRole('button', { name: 'Frys', exact: true }).click(); tryk++
  await dlg.getByRole('button', { name: 'Pil', exact: true }).click(); tryk++
  const box = await dlg.locator('canvas').boundingBox()
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.65)
  await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.4, { steps: 6 }); await page.mouse.up(); tryk++
  await dlg.getByLabel('Fokus til næste sæt').fill(FOKUS)
  await page.waitForTimeout(1500)
  if (process.env.SKAERM) await page.screenshot({ path: process.env.SKAERM + '-coach-moerk.png' })
  assert.ok(await ingenVandretScroll(page), 'coach: ingen vandret scroll')
  await dlg.getByRole('button', { name: 'Stop', exact: true }).click(); tryk++
  await page.waitForFunction(() => /Optaget \d+:\d\d, \d+ kB/.test(document.querySelector('[data-talesvar]')?.innerText || ''), null, { timeout: 15000 })
  const optaget = (await dlg.innerText()).match(/Optaget (\d+:\d\d), (\d+) kB/)
  await dlg.getByRole('button', { name: 'Send til atleten', exact: true }).click(); tryk++
  await dlg.waitFor({ state: 'detached', timeout: 15000 })
  const rows = mock.table('video_talesvar')
  assert.equal(rows.length, 1)
  const row = rows[0]
  assert.equal(row.focus, FOKUS)
  assert.ok(row.events.some(e => e.k === 'pil'), 'pilen er gemt som data')
  assert.ok(row.events.some(e => e.k === 'frys'), 'frys er gemt som data')
  assert.match(row.audio_path, new RegExp(`^${analyse.athlete_id}/${analyse.id}/${row.id}\\.(webm|ogg|m4a)$`))
  const keys = await (await fetch(`http://127.0.0.1:${MOCK_PORT}/__e2e/storage-keys`)).json()
  assert.ok(keys.includes(`video-talesvar/${row.audio_path}`), 'lyden ligger i egen bucket')
  const va = mock.table('video_analyses')[0]
  assert.equal(va.status, 'shared'); assert.equal(va.athlete_feedback.talesvar.id, row.id)
  const eventsBytes = Buffer.byteLength(JSON.stringify(row.events))
  console.log(`coach: ${tryk} tryk fra Analyse til sendt; optaget ${optaget[1]}, ${optaget[2]} kB lyd, ${eventsBytes} B tegnedata, ${row.events.length} hændelser, type ${row.audio_mime}`)

  // Måling: 10 s optagelse med samme indstilling (32 kbps), regnet om til pr. minut.
  const maal = await page.evaluate(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const mimeType = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find(t => MediaRecorder.isTypeSupported(t))
    const rec = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 }); const chunks = []
    rec.ondataavailable = e => chunks.push(e.data)
    const done = new Promise(r => { rec.onstop = r })
    rec.start(1000); await new Promise(r => setTimeout(r, 10000)); rec.stop(); await done
    return { mimeType, bytes: chunks.reduce((n, c) => n + c.size, 0) }
  })
  console.log(`maaling: ${maal.mimeType} 10 s = ${maal.bytes} B, pr. minut ca. ${Math.round(maal.bytes * 6 / 1024)} kB, 4 min ca. ${(maal.bytes * 24 / 1048576).toFixed(2)} MB`)
  await ctx.close()

  // Som produktionens RPC get_my_shared_video_analyses_v3: atleten får ikke video_path med.
  assert.equal(row.video_path, analyse.video_path)
  delete mock.table('video_analyses')[0].video_path
  assert.equal(mock.table('video_analyses')[0].video_path, undefined, 'mockens række er uden video_path')
  const actx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' }); const apage = await actx.newPage()
  await apage.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  await login(apage, ATHLETE_USER)
  await apage.waitForTimeout(3000)
  const hjem = await apage.evaluate(() => document.body.innerText)
  assert.ok(hjem.includes('Coachen har svaret på din video'), 'Hjem viser det varige ulæst-signal')
  await apage.getByRole('button', { name: /^Beskeder/ }).first().click({ timeout: 25000 })
  await apage.waitForFunction(() => document.body.innerText.includes('Coachen har talt og tegnet over din video'), null, { timeout: 25000 })
  let atryk = 0
  const aaben = apage.getByRole('button', { name: 'Åbn videofeedback' }).first()
  if (!(await aaben.isVisible())) { await apage.locator('button[aria-expanded="false"]').filter({ hasText: /Squat|video/i }).first().click(); atryk++ }
  await aaben.click(); atryk++
  const afspil = apage.getByRole('button', { name: /Afspil coachens gennemgang/ })
  await afspil.first().waitFor({ state: 'visible', timeout: 25000 })
  assert.ok((await apage.evaluate(() => document.body.innerText)).includes(`Fokus: ${FOKUS}`), 'fokus står på kortet')
  // Det udfoldede feedbackkort er 2 px for bredt også uden talesvar (gammelt fund); talesvar-blokken må ikke gøre det værre.
  const bredde = await apage.evaluate(() => {
    const b = [...document.querySelectorAll('div')].find(d => d.firstElementChild?.textContent === 'Coachens gennemgang af dit sæt')
    const p = b.parentNode, nx = b.nextSibling, med = document.documentElement.scrollWidth
    b.remove(); const uden = document.documentElement.scrollWidth; p.insertBefore(b, nx); return { med, uden }
  })
  assert.equal(bredde.med, bredde.uden, 'talesvar-blokken gør ikke kortet bredere')
  console.log(`atlet kort: bredde med blok ${bredde.med}, uden ${bredde.uden}, skærm 390`)
  await afspil.first().click(); atryk++
  const adlg = apage.locator('[data-talesvar="2764"]')
  await adlg.waitFor({ state: 'visible', timeout: 15000 })
  await apage.waitForFunction(() => document.querySelector('[data-talesvar] video')?.readyState >= 2, null, { timeout: 15000 })
  await adlg.getByRole('button', { name: 'Afspil', exact: true }).click(); atryk++
  await adlg.getByRole('button', { name: 'Se igen', exact: true }).waitFor({ timeout: 30000 })
  const tegnet = await apage.evaluate(() => {
    const c = document.querySelector('[data-talesvar] canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let n = 0, farve = null; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) { n++; if (!farve && d[i] === 255) farve = [d[i - 3], d[i - 2], d[i - 1]] } return { n, farve }
  })
  assert.ok(tegnet.n > 50, `pilen tegnes oven på atletens video (${tegnet.n} px)`)
  assert.deepEqual(tegnet.farve, [103, 223, 245], 'pilen er cyan, fik ' + JSON.stringify(tegnet.farve))
  const videoTid = await apage.evaluate(() => document.querySelector('[data-talesvar] video').currentTime)
  assert.ok(videoTid > 0.5, `videoen fulgte coachens afspilning (${videoTid.toFixed(2)} s)`)
  assert.ok(await apage.evaluate(() => { const d = document.querySelector('[data-talesvar]'); return d.scrollWidth <= d.clientWidth && d.getBoundingClientRect().width <= window.innerWidth }), 'atlet afspiller: ingen vandret scroll i afspilleren')
  if (process.env.SKAERM) await apage.screenshot({ path: process.env.SKAERM + '-atlet-moerk.png' })
  await apage.waitForTimeout(500)
  assert.ok(mock.table('video_talesvar')[0].athlete_seen_at, 'atleten har set gennemgangen')
  console.log(`atlet: ${atryk} tryk fra Beskeder til afspilning; afspillede ${(await adlg.innerText()).match(/\d+:\d\d \/ \d+:\d\d/)?.[0]}, pil ${tegnet.n} px i farven ${tegnet.farve}, video ved ${videoTid.toFixed(2)} s`)
  await actx.close()
  console.log('video-svar-tale-2764: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
