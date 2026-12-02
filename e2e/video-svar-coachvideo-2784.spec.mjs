// ORDRE 2784: coachens korte videosvar (mock, syntetisk, 390x844, mørkt).
// Kameraet er en syntetisk canvas-stream med lidt støj plus en syntetisk tone; ingen rigtige videoer.
// Optagelsen kører de fulde 60 s og stopper af sig selv ved loftet. Størrelsen måles og skrives ud til TJEK.md.
// Kørsel: E2E_VITE_PORT=5784 E2E_MOCK_PORT=8984 VITE_SUPABASE_URL=http://127.0.0.1:8984 SKAERM=<sti-præfiks> node e2e/video-svar-coachvideo-2784.spec.mjs
import assert from 'node:assert/strict'
import { buildSeed, COACH_USER, ATHLETE_USER } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const FOKUS = 'Brystet op ud af hullet'
const s = buildSeed({ withAnalyzedVideo: true })
s.tables.video_coachsvar = []
s.tables.messages = []
const analyse = s.tables.video_analyses[0]
const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)

// Syntetisk kamera: 360x640 canvas med få tilfældige felter, 15 billeder i sekundet, og en tone som mikrofon (holder klippet under 15 MB).
const falskKamera = () => {
  navigator.mediaDevices.getUserMedia = async () => {
    const c = document.createElement('canvas'); c.width = 360; c.height = 640
    const ctx = c.getContext('2d')
    setInterval(() => {
      for (let i = 0; i < 12; i++) {
        ctx.fillStyle = `rgb(${Math.random() * 255 | 0},${Math.random() * 255 | 0},${Math.random() * 255 | 0})`
        ctx.fillRect(Math.random() * 360, Math.random() * 640, 20 + Math.random() * 100, 20 + Math.random() * 100)
      }
    }, 66)
    const ac = new AudioContext(); await ac.resume()
    const osc = ac.createOscillator(); osc.frequency.value = 220
    const dst = ac.createMediaStreamDestination(); osc.connect(dst); osc.start()
    const ud = c.captureStream(15)
    dst.stream.getAudioTracks().forEach(t => ud.addTrack(t))
    return ud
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
  await page.addInitScript(falskKamera)
  await login(page, COACH_USER)
  await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().waitFor({ timeout: 20000 })
  await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click()
  await page.waitForTimeout(1500)
  await page.locator('button[aria-expanded]').filter({ hasText: '▾' }).first().click()
  await page.getByRole('button', { name: /Analyse$/ }).click()
  let tryk = 0
  await page.getByRole('button', { name: 'Gennemgå måling' }).first().click(); tryk++
  await page.getByRole('button', { name: 'Kort video' }).click(); tryk++
  const dlg = page.locator('[data-coachvideo="2784"]')
  await dlg.waitFor({ state: 'visible', timeout: 15000 })

  // Kamerarullen (2799): en for stor fil trykkes ned; her er filen nuller og kan ikke afkodes, saa der kommer dansk besked og intet sendes.
  await dlg.locator('input[type=file]').setInputFiles({ name: 'for-stor.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(16 * 1048576) })
  await page.waitForFunction(() => /kunne ikke læses|understøttes ikke/.test(document.querySelector('[data-coachvideo]')?.innerText || ''), null, { timeout: 10000 })
  assert.ok(await dlg.getByRole('button', { name: 'Send til atleten', exact: true }).isDisabled(), 'ulæselig stor fil kan ikke sendes')
  assert.equal(mock.table('video_coachsvar').length, 0)

  await dlg.getByRole('button', { name: 'Optag', exact: true }).click(); tryk++
  await page.waitForFunction(() => /Optager 0:0\d/.test(document.querySelector('[data-coachvideo]')?.innerText || ''), null, { timeout: 15000 })
  await dlg.getByLabel('Fokus til næste sæt').fill(FOKUS)
  await page.waitForTimeout(1500)
  if (process.env.SKAERM) await page.screenshot({ path: process.env.SKAERM + '-coach-moerk.png' })
  assert.ok(await ingenVandretScroll(page), 'coach: ingen vandret scroll')
  // Optagelsen stopper selv ved 60 s.
  const t0 = Date.now()
  try {
    await page.waitForFunction(() => /Optaget \d+:\d\d, [\d.]+ MB/.test(document.querySelector('[data-coachvideo]')?.innerText || ''), null, { timeout: 90000 })
  } catch (e) { console.error('dialog:', await dlg.innerText().catch(() => '?')); throw e }
  const sek = (Date.now() - t0) / 1000
  const optaget = (await dlg.innerText()).match(/Optaget (\d+:\d\d), ([\d.]+) MB/)
  assert.equal(optaget[1], '1:00', 'loftet er 60 s')
  assert.ok(Number(optaget[2]) < 15, 'under filloftet')
  await dlg.getByRole('button', { name: 'Send til atleten', exact: true }).click(); tryk++
  await dlg.waitFor({ state: 'detached', timeout: 60000 })
  const rows = mock.table('video_coachsvar')
  assert.equal(rows.length, 1)
  const row = rows[0]
  assert.equal(row.focus, FOKUS)
  assert.ok(row.duration_ms >= 59000 && row.duration_ms <= 60000, 'varighed ' + row.duration_ms)
  assert.ok(row.size_bytes > 100000 && row.size_bytes <= 15 * 1048576, 'størrelse ' + row.size_bytes)
  assert.match(row.video_path, new RegExp(`^${analyse.athlete_id}/${analyse.id}/${row.id}\\.(webm|mp4)$`))
  const keys = await (await fetch(`http://127.0.0.1:${MOCK_PORT}/__e2e/storage-keys`)).json()
  assert.ok(keys.includes(`video-coachsvar/${row.video_path}`), 'videoen ligger i egen bucket')
  assert.ok(!keys.some(k => k.startsWith('videocoach-uploads/') && k.includes(row.id)), 'ikke i atleternes upload-bucket')
  const va = mock.table('video_analyses')[0]
  assert.equal(va.status, 'shared'); assert.equal(va.athlete_feedback.coachvideo.id, row.id)
  console.log(`coach: ${tryk} tryk fra Analyse til sendt; 60 s optagelse (${sek.toFixed(0)} s ventet efter fokus), ${row.size_bytes} B = ${(row.size_bytes / 1048576).toFixed(2)} MB, type ${row.video_mime}, varighed ${row.duration_ms} ms`)
  await ctx.close()

  const actx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' }); const apage = await actx.newPage()
  await apage.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  await login(apage, ATHLETE_USER)
  await apage.waitForTimeout(3000)
  assert.ok((await apage.evaluate(() => document.body.innerText)).includes('Coachen har svaret på din video'), 'Hjem viser det varige ulæst-signal')
  await apage.getByRole('button', { name: /^Beskeder/ }).first().click({ timeout: 25000 })
  await apage.waitForFunction(() => document.body.innerText.includes('Coachen har sendt dig en kort video'), null, { timeout: 25000 })
  let atryk = 0
  const aaben = apage.getByRole('button', { name: 'Åbn videofeedback' }).first()
  if (!(await aaben.isVisible())) { await apage.locator('button[aria-expanded="false"]').filter({ hasText: /Squat|video/i }).first().click(); atryk++ }
  await aaben.click(); atryk++
  const se = apage.getByRole('button', { name: /Se coachens videosvar/ })
  await se.first().waitFor({ state: 'visible', timeout: 25000 })
  assert.ok((await apage.evaluate(() => document.body.innerText)).includes(`Fokus: ${FOKUS}`), 'fokus står på kortet')
  // 2769: kvitteringsknappen virker også på videosvaret.
  const kvit = apage.locator('[data-video-kvittering="klar"]').first()
  await kvit.waitFor({ state: 'visible', timeout: 15000 })
  await kvit.click()
  await apage.locator('[data-video-kvittering="sendt"]').first().waitFor({ timeout: 15000 })
  const beskeder = mock.table('messages').filter(m => m.sender_role === 'athlete' && m.content.startsWith('Forstået, jeg prøver det'))
  assert.equal(beskeder.length, 1)
  assert.ok(beskeder[0].content.includes(FOKUS), 'kvitteringen bærer coachvideoens fokus')
  assert.ok(beskeder[0].content.endsWith(`Video-id: ${analyse.id}`))
  await se.first().click(); atryk++
  const adlg = apage.locator('[data-coachvideo="2784"]')
  await adlg.waitFor({ state: 'visible', timeout: 15000 })
  await apage.waitForFunction(() => document.querySelector('[data-coachvideo] video')?.readyState >= 1, null, { timeout: 20000 })
  const dur = await apage.evaluate(() => document.querySelector('[data-coachvideo] video').duration)
  assert.ok(await apage.evaluate(() => { const d = document.querySelector('[data-coachvideo]'); return d.scrollWidth <= d.clientWidth && d.getBoundingClientRect().width <= window.innerWidth }), 'atlet afspiller: ingen vandret scroll')
  assert.ok((await adlg.innerText()).includes(FOKUS), 'fokus står under videoen')
  if (process.env.SKAERM) await apage.screenshot({ path: process.env.SKAERM + '-atlet-moerk.png' })
  await apage.waitForTimeout(500)
  assert.ok(mock.table('video_coachsvar')[0].athlete_seen_at, 'atleten har set videosvaret')
  console.log(`atlet: ${atryk} tryk fra Beskeder til afspilning; videoens længde ${Number.isFinite(dur) ? dur.toFixed(1) : 'ukendt (webm uden varighed)'} s; kvittering sendt`)
  await actx.close()
  console.log('video-svar-coachvideo-2784: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
