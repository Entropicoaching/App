// ORDRE 2792: hele videocoachen på én video, ende til ende (mock, syntetisk, 390x844, lys og mørk).
// Atleten sporer og sender et sæt med stangbane (samme vej som 2756), coachen ser video og analyse, svarer skriftligt (2757),
// så med tale og tegning (2764), så med en kort coachvideo (2784). Atleten ser alle tre i Beskeder, kvitterer (2769),
// ser fokus i dagens pas (2781) og kan trykke Gem som video (2789). Tæller tryk for coach og atlet.
// Kørsel: E2E_VITE_PORT=5792 E2E_MOCK_PORT=8992 E2E_LAGER_PORT=8996 VITE_SUPABASE_URL=http://127.0.0.1:8992 SKAERM=<sti-præfiks> node e2e/video-coach-ende-til-ende.spec.mjs
import assert from 'node:assert/strict'
import { readFileSync, statSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { buildSeed, COACH_USER, ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, ensureCoachSporingClip } from './harness.mjs'
import { memoryBucket, startLager, coachSend } from './video-payload-regel-2678.spec.mjs'

const SKRIFT = 'Flot dybde. Hold stangen tættere på kroppen i bunden.'
const FOKUS = 'Brystet op ud af hullet'
const mockUrl = `http://127.0.0.1:${MOCK_PORT}`
const { path: clipPath } = ensureCoachSporingClip('glat')
const klip = readFileSync(clipPath)
assert.ok(klip.length < 15 * 1048576, 'testklippet er under 15 MB')

// Syntetisk kamera og mikrofon: med video-krav en canvas-stream (360x640, 15 billeder i sekundet) plus tone, ellers kun lyd.
const falskeMedier = () => {
  navigator.mediaDevices.getUserMedia = async (krav) => {
    const ac = new AudioContext(); await ac.resume()
    const osc = ac.createOscillator(); osc.frequency.value = 220
    const dst = ac.createMediaStreamDestination(); osc.connect(dst); osc.start()
    if (!krav?.video) return dst.stream
    const c = document.createElement('canvas'); c.width = 360; c.height = 640
    const ctx = c.getContext('2d')
    setInterval(() => {
      for (let i = 0; i < 12; i++) {
        ctx.fillStyle = `rgb(${Math.random() * 255 | 0},${Math.random() * 255 | 0},${Math.random() * 255 | 0})`
        ctx.fillRect(Math.random() * 360, Math.random() * 640, 20 + Math.random() * 100, 20 + Math.random() * 100)
      }
    }, 66)
    const ud = c.captureStream(15)
    dst.stream.getAudioTracks().forEach(t => ud.addTrack(t))
    return ud
  }
}
const ingenNotifikation = () => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} }

const login = async (page, user) => {
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(user.email); await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}
const ingenVandretScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

const lagerEnv = { VIDEO: memoryBucket(), SUPABASE_URL: mockUrl, SUPABASE_PUBLISHABLE_KEY: 'e2e-offentlig', ALLOWED_ORIGINS: APP_URL.replace(/\/$/, '') }
const lager = await startLager(lagerEnv)
process.env.VITE_VIDEOLAGER_URL = `http://127.0.0.1:${Number(process.env.E2E_LAGER_PORT || 8995)}`
const vite = await startVite(), browser = await launchBrowser()
console.log(`egne processer: node ${process.pid}, vite ${vite.child.pid}`)

async function koer(skema) {
  const tal = { coach: {}, atlet: {} }
  const s = buildSeed({ withLogs: true })
  s.tables.video_talesvar = []; s.tables.video_coachsvar = []; s.tables.messages = []
  const mock = createMockSupabase(s, { videoRegel: 'ny' }); await mock.listen(MOCK_PORT)
  try {
    // 1. Atleten sporer og sender sættet med stangbane (2756-vejen).
    const sendt = await coachSend(browser, clipPath, process.env.SKAERM ? tmpdir() : tmpdir(), `e2e-${skema}`)
    assert.equal(sendt.state, 'sent', `ikke sendt (${sendt.status})`)
    const raekke = mock.table('video_analyses').find(r => r.athlete_id === ATHLETE_ID)
    assert.ok(raekke, 'rækken findes')
    assert.equal(raekke.analysis_state, 'complete'); assert.ok(raekke.bar_path?.dx?.length > 0, 'stangbanen er med')
    // I produktion ligger klippet i videocoach-uploads; her lægges samme klip i mockens lager på rækkens sti.
    const put = await fetch(`${mockUrl}/storage/v1/object/videocoach-uploads/${raekke.video_path}`,
      { method: 'PUT', headers: { 'content-type': 'video/mp4', 'x-upsert': 'true' }, body: klip })
    assert.equal(put.ok, true, 'klippet lagt i mockens lager')

    // 2. Coachen: video og analyse, skriftligt svar, tale og tegning, kort coachvideo.
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: skema }); const page = await ctx.newPage()
    await page.addInitScript(falskeMedier)
    const fejl = []; page.on('pageerror', e => fejl.push(e.message))
    await login(page, COACH_USER)
    await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().waitFor({ timeout: 20000 })
    await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click()
    await page.waitForTimeout(1500)
    await page.locator('button[aria-expanded]').filter({ hasText: '▾' }).first().click()
    await page.getByRole('button', { name: /Analyse$/ }).click()
    let tryk = 0
    await page.getByRole('button', { name: 'Gennemgå måling' }).first().click(); tryk++
    const felt = page.getByLabel('Svar til atleten')
    await felt.waitFor({ state: 'visible', timeout: 15000 })
    const reps = raekke.reps_count
    assert.ok(await page.getByText(new RegExp(`${reps} reps?`)).first().isVisible(), 'coachen ser analysen (reps)')
    assert.equal(await page.getByText('Afventer sporing').count(), 0)
    // Skriftligt svar først.
    await felt.fill(SKRIFT)
    await page.getByRole('button', { name: 'Send svar' }).click(); tryk++
    await page.waitForFunction(() => document.body.innerText.includes('Svar sendt til atleten'), null, { timeout: 15000 })
    assert.equal(mock.table('video_analyses').find(r => r.id === raekke.id).athlete_feedback.reply[0].text, SKRIFT)
    tal.coach.skrift = tryk
    // Tale og tegning. Dialogen lukkede efter delingen (2924), så coachen åbner gennemgangen igen.
    await page.getByRole('button', { name: 'Gennemgå måling' }).first().click(); tryk++
    await page.getByRole('button', { name: 'Tal og tegn' }).click(); tryk++
    const dlg = page.locator('[data-talesvar="2764"]')
    await dlg.waitFor({ state: 'visible', timeout: 15000 })
    await page.waitForFunction(() => document.querySelector('[data-talesvar] video')?.readyState >= 2, null, { timeout: 20000 })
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
    assert.ok(await ingenVandretScroll(page), 'coach tale: ingen vandret scroll')
    await dlg.getByRole('button', { name: 'Stop', exact: true }).click(); tryk++
    await page.waitForFunction(() => /Optaget \d+:\d\d, \d+ kB/.test(document.querySelector('[data-talesvar]')?.innerText || ''), null, { timeout: 15000 })
    // Ordre 2794: coachens egen Gem som video (2789) efter forhåndsvisning, uden at tælle med i trykkene til afsendelse.
    await dlg.getByRole('button', { name: 'Se forhåndsvisning', exact: true }).click()
    const cgem = dlg.getByRole('button', { name: 'Gem som video', exact: true })
    await cgem.waitFor({ state: 'visible', timeout: 20000 })
    const [cdl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), cgem.click()])
      .catch(async e => { throw new Error(`${e.message} | knap: ${await cgem.innerText().catch(() => '?')} | status: ${await dlg.locator('div').last().innerText().catch(() => '?')}`) })
    const csti = join(tmpdir(), `e2e-2794-${skema}-${process.pid}-${cdl.suggestedFilename()}`)
    await cdl.saveAs(csti)
    const cbytes = statSync(csti).size; rmSync(csti, { force: true })
    assert.ok(cbytes > 100 * 1024, `coachens Gem som video er over 100 kB (${cbytes} byte)`)
    assert.match(cdl.suggestedFilename(), /^coachens-gennemgang\.(mp4|webm)$/)
    tal.coach.gem_kb = Math.round(cbytes / 1024)
    await dlg.getByRole('button', { name: 'Send til atleten', exact: true }).click(); tryk++
    await dlg.waitFor({ state: 'detached', timeout: 15000 })
    assert.equal(mock.table('video_talesvar').length, 1)
    tal.coach.tale = tryk
    // Kort coachvideo på samme video.
    await page.getByRole('button', { name: 'Kort video' }).click(); tryk++
    const cdlg = page.locator('[data-coachvideo="2784"]')
    await cdlg.waitFor({ state: 'visible', timeout: 15000 })
    await cdlg.getByRole('button', { name: 'Optag', exact: true }).click(); tryk++
    await page.waitForFunction(() => /Optager 0:0[3-9]/.test(document.querySelector('[data-coachvideo]')?.innerText || ''), null, { timeout: 20000 })
    await cdlg.getByLabel('Fokus til næste sæt').fill(FOKUS)
    assert.ok(await ingenVandretScroll(page), 'coach video: ingen vandret scroll')
    await cdlg.getByRole('button', { name: 'Stop', exact: true }).click(); tryk++
    await page.waitForFunction(() => /Optaget \d+:\d\d, [\d.]+ MB/.test(document.querySelector('[data-coachvideo]')?.innerText || ''), null, { timeout: 15000 })
    await cdlg.getByRole('button', { name: 'Send til atleten', exact: true }).click(); tryk++
    await cdlg.waitFor({ state: 'detached', timeout: 60000 })
    const cs = mock.table('video_coachsvar')
    assert.equal(cs.length, 1); assert.ok(cs[0].size_bytes <= 15 * 1048576)
    assert.equal(cs[0].analysis_id, raekke.id, 'coachvideoen sidder på samme video')
    assert.equal(mock.table('video_talesvar')[0].analysis_id, raekke.id, 'talesvaret sidder på samme video')
    tal.coach.video = tryk
    const va = mock.table('video_analyses').find(r => r.id === raekke.id)
    assert.ok(va.athlete_feedback.reply?.[0]?.text === SKRIFT && va.athlete_feedback.talesvar?.id && va.athlete_feedback.coachvideo?.id,
      'rækken bærer alle tre svar: ' + JSON.stringify(Object.keys(va.athlete_feedback || {})))
    if (process.env.SKAERM) await page.screenshot({ path: `${process.env.SKAERM}-coach-${skema}.png` })
    assert.deepEqual(fejl, [], 'coachvisningen kastede fejl')
    tal.coach.i_alt = tryk
    await ctx.close()

    // 3. Atleten: som produktionens RPC får atleten ikke video_path med.
    delete mock.table('video_analyses').find(r => r.id === raekke.id).video_path
    const actx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: skema, acceptDownloads: true }); const apage = await actx.newPage()
    await apage.addInitScript(ingenNotifikation)
    const afejl = []; apage.on('pageerror', e => afejl.push(e.message))
    await login(apage, ATHLETE_USER)
    await apage.waitForTimeout(3000)
    assert.ok((await apage.evaluate(() => document.body.innerText)).includes('Coachen har svaret på din video'), 'Hjem viser ulæst-signalet')
    let atryk = 0
    await apage.getByRole('button', { name: /^Beskeder/ }).first().click({ timeout: 25000 }); atryk++
    try { await apage.waitForFunction(() => /Coachen har sendt dig en kort video/.test(document.body.innerText), null, { timeout: 25000 }) }
    catch (e) { console.error('BESKEDER:', (await apage.evaluate(() => document.body.innerText)).slice(0, 1800)); console.error('FEEDBACK:', JSON.stringify(mock.table('video_analyses').find(r => r.id === raekke.id).athlete_feedback)); throw e }
    const aaben = apage.getByRole('button', { name: 'Åbn videofeedback' }).first()
    if (!(await aaben.isVisible())) { await apage.locator('button[aria-expanded="false"]').filter({ hasText: /Squat|video/i }).first().click(); atryk++ }
    await aaben.click(); atryk++
    const tekst = await apage.evaluate(() => document.body.innerText)
    assert.ok(tekst.includes('Hold stangen tættere'), 'atleten ser det skriftlige svar')
    assert.ok(tekst.includes('Coachen har talt og tegnet over din video'), 'atleten ser talesvaret')
    assert.ok(tekst.includes('Coachen har sendt dig en kort video'), 'atleten ser coachvideoen')
    await apage.getByRole('button', { name: /Afspil coachens gennemgang/ }).first().waitFor({ state: 'visible', timeout: 25000 })
    await apage.getByRole('button', { name: /Se coachens videosvar/ }).first().waitFor({ state: 'visible', timeout: 25000 })
    assert.ok(tekst.includes(`Fokus: ${FOKUS}`), 'fokus står på kortene')
    assert.ok(await ingenVandretScroll(apage), 'atlet beskeder: ingen vandret scroll')
    if (process.env.SKAERM) await apage.screenshot({ path: `${process.env.SKAERM}-atlet-beskeder-${skema}.png` })
    // Kvittering (2769).
    const kvit = apage.locator('[data-video-kvittering="klar"]').first()
    await kvit.waitFor({ state: 'visible', timeout: 15000 })
    await kvit.click(); atryk++
    await apage.locator('[data-video-kvittering="sendt"]').first().waitFor({ timeout: 15000 })
    const kv = mock.table('messages').filter(m => m.sender_role === 'athlete' && m.content.startsWith('Forstået, jeg prøver det'))
    assert.equal(kv.length, 1)
    // Talesvaret afspilles, og Gem som video findes (2789).
    await apage.getByRole('button', { name: /Afspil coachens gennemgang/ }).first().click(); atryk++
    const adlg = apage.locator('[data-talesvar="2764"]')
    await adlg.waitFor({ state: 'visible', timeout: 15000 })
    await apage.waitForFunction(() => document.querySelector('[data-talesvar] video')?.readyState >= 2, null, { timeout: 20000 })
    await adlg.getByRole('button', { name: 'Afspil', exact: true }).click(); atryk++
    await adlg.getByRole('button', { name: 'Se igen', exact: true }).waitFor({ timeout: 30000 })
    const gem = adlg.getByRole('button', { name: 'Gem som video', exact: true })
    await gem.waitFor({ state: 'visible', timeout: 5000 })
    const [dl] = await Promise.all([apage.waitForEvent('download', { timeout: 40000 }), gem.click()]); atryk++
    const sti = join(tmpdir(), `e2e-2792-${skema}-${process.pid}-${dl.suggestedFilename()}`)
    await dl.saveAs(sti)
    const bytes = statSync(sti).size; rmSync(sti, { force: true })
    assert.ok(bytes > 0); assert.match(dl.suggestedFilename(), /^coachens-gennemgang\.(mp4|webm)$/)
    assert.ok(await apage.evaluate(() => { const d = document.querySelector('[data-talesvar]'); return d.scrollWidth <= d.clientWidth }), 'atlet afspiller: ingen vandret scroll')
    await apage.waitForTimeout(500)
    assert.ok(mock.table('video_talesvar')[0].athlete_seen_at, 'talesvaret er set')
    await adlg.getByRole('button', { name: /^(Luk|Færdig|Tilbage)/ }).first().click().catch(() => apage.keyboard.press('Escape'))
    await adlg.waitFor({ state: 'detached', timeout: 10000 }).catch(() => {})
    // Coachvideoen afspilles.
    await apage.getByRole('button', { name: /Se coachens videosvar/ }).first().click(); atryk++
    const vdlg = apage.locator('[data-coachvideo="2784"]')
    await vdlg.waitFor({ state: 'visible', timeout: 15000 })
    await apage.waitForFunction(() => document.querySelector('[data-coachvideo] video')?.readyState >= 1, null, { timeout: 20000 })
    await apage.waitForTimeout(500)
    assert.ok(mock.table('video_coachsvar')[0].athlete_seen_at, 'videosvaret er set')
    assert.ok(await apage.evaluate(() => { const d = document.querySelector('[data-coachvideo]'); return d.scrollWidth <= d.clientWidth }), 'atlet video: ingen vandret scroll')
    if (process.env.SKAERM) await apage.screenshot({ path: `${process.env.SKAERM}-atlet-video-${skema}.png` })
    assert.deepEqual(afejl, [], 'atletvisningen kastede fejl')
    tal.atlet.beskeder = atryk
    await actx.close()

    // 4. Fokus i dagens pas (2781): ny kontekst, samme mock.
    const pctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: skema, hasTouch: true }); const ppage = await pctx.newPage()
    await ppage.addInitScript(ingenNotifikation)
    await login(ppage, ATHLETE_USER)
    await ppage.getByRole('button', { name: /Start dagens pas/ }).click({ timeout: 25000 })
    await ppage.locator('[data-heading]').waitFor({ state: 'visible', timeout: 15000 })
    await ppage.waitForTimeout(500)
    const linje = ppage.locator('[data-video-fokus]')
    assert.equal(await linje.count(), 1, 'én fokuslinje i dagens pas')
    const fokusTekst = await linje.innerText()
    assert.equal(fokusTekst, `Coachens fokus: ${FOKUS}`, 'dagens pas viser coachens eget fokus fra tale og video')
    if (process.env.SKAERM) await ppage.screenshot({ path: `${process.env.SKAERM}-pas-${skema}.png` })
    tal.atlet.pas = 1
    await pctx.close()
    console.log(`${skema}: coach ${JSON.stringify(tal.coach)} tryk (skrift, +tale, +video; i alt ${tal.coach.i_alt} fra Analyse); atlet ${tal.atlet.beskeder} tryk fra Hjem til alle tre set, kvitteret, talesvar afspillet og Gem som video (${bytes} B), plus Start dagens pas (1 tryk) viser: ${fokusTekst}; coachvideo ${cs[0].size_bytes} B ${(cs[0].duration_ms / 1000).toFixed(1)} s`)
  } finally { await mock.close().catch(() => {}) }
}
try {
  for (const skema of ['dark', 'light']) await koer(skema)
  console.log('video-coach-ende-til-ende-2792 (+2794 coach Gem som video): OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally {
  await browser.close().catch(() => {}); await vite.stop().catch(() => {})
  await new Promise(r => { lager.closeAllConnections?.(); lager.close(r) })
}
