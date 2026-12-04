// ORDRE 2795: videocoachen set i WebKit ved 390 px (lys og mørk), det nærmeste vi kommer atletens iPhone.
// Playwright-WebKit på Windows kan hverken afkode video (fejl 4), optage (ingen MediaRecorder, canvas.captureStream, getUserMedia, AudioContext)
// eller bruge WebCodecs. Prøven rører derfor kun det, der kan prøves uden afkodning: visning, knapper, reserver og danske svar.
// Seedet analyse, talesvar og coachvideo (som 2789); intet rigtigt materiale. Hvert trin skrives som "virker", "reserve" eller "brud".
// Kørsel: PLAYWRIGHT_BROWSERS_PATH=0 E2E_VITE_PORT=5795 E2E_MOCK_PORT=8995 VITE_SUPABASE_URL=http://127.0.0.1:8995 node --import ./e2e/webkit-indpakning-2671.mjs e2e/video-coach-webkit-2795.spec.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import ffmpegPath from 'ffmpeg-static'
import { buildSeed, COACH_USER, ATHLETE_USER } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const SKRIFT = 'Flot dybde. Hold stangen tættere på kroppen i bunden.'
const FOKUS = 'Brystet op ud af hullet'
const s = buildSeed({ withAnalyzedVideo: true, withMeasuredVideo: true })
s.tables.video_talesvar = []; s.tables.video_coachsvar = []; s.tables.messages = []
// Kun den målte række (stangbane og reps), som atletens sporede send giver i 2792; kladde, som coachen ser den.
s.tables.video_analyses = s.tables.video_analyses.filter(r => r.bar_path)
Object.assign(s.tables.video_analyses[0], { status: 'draft', analysis_state: 'complete' })
const analyse = s.tables.video_analyses[0]
const original = structuredClone(analyse)
const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
const base = `http://127.0.0.1:${MOCK_PORT}/storage/v1/object`
const klip = join(tmpdir(), `webkit-2795-${process.pid}.webm`), lyd = join(tmpdir(), `webkit-2795-${process.pid}-lyd.webm`)
const ff = args => assert.equal(spawnSync(ffmpegPath, ['-y', '-loglevel', 'error', ...args]).status, 0)
ff(['-f', 'lavfi', '-i', 'testsrc2=size=360x640:rate=15', '-t', '3', '-c:v', 'libvpx', '-b:v', '300k', klip])
ff(['-f', 'lavfi', '-i', 'sine=frequency=330:duration=3', '-c:a', 'libopus', '-b:a', '32k', lyd])
const put = (path, fil, type) => fetch(`${base}/${path}`, { method: 'PUT', headers: { 'content-type': type, 'x-upsert': 'true' }, body: readFileSync(fil) })
const tid = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', vid = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const audioPath = `${analyse.athlete_id}/${analyse.id}/${tid}.webm`, videoPath = `${analyse.athlete_id}/${analyse.id}/${vid}.webm`
assert.equal((await put(`videocoach-uploads/${analyse.video_path}`, klip, 'video/webm')).ok, true)
assert.equal((await put(`video-talesvar/${audioPath}`, lyd, 'audio/webm')).ok, true)
assert.equal((await put(`video-coachsvar/${videoPath}`, klip, 'video/webm')).ok, true)
rmSync(klip, { force: true }); rmSync(lyd, { force: true })

const tilbage = () => {
  mock.table('video_talesvar').length = 0; mock.table('video_coachsvar').length = 0; mock.table('messages').length = 0
  const rader = mock.table('video_analyses'); rader.length = 0; rader.push(structuredClone(original))
}
const saaSvar = () => {
  mock.table('video_talesvar').push({ id: tid, analysis_id: analyse.id, athlete_id: analyse.athlete_id, coach_id: analyse.coach_id ?? null, lift: analyse.lift || null,
    video_path: analyse.video_path, audio_path: audioPath, audio_mime: 'audio/webm', duration_ms: 3000, focus: FOKUS,
    events: [{ t: 0, k: 'spil', v: 0 }, { t: 1000, k: 'frys', v: 1 }, { t: 1200, k: 'pil', p: [[0.3, 0.65], [0.55, 0.4]] }], athlete_seen_at: null })
  mock.table('video_coachsvar').push({ id: vid, analysis_id: analyse.id, athlete_id: analyse.athlete_id, coach_id: analyse.coach_id ?? null, lift: analyse.lift || null,
    video_path: videoPath, video_mime: 'video/webm', duration_ms: 3000, size_bytes: 120000, focus: FOKUS, athlete_seen_at: null })
  const va = mock.table('video_analyses')[0]
  va.status = 'shared'
  va.athlete_feedback = { reply: [{ text: SKRIFT, at: new Date().toISOString() }], talesvar: { id: tid, duration_ms: 3000, focus: FOKUS }, coachvideo: { id: vid, duration_ms: 3000, focus: FOKUS } }
}

const trin = (skema, navn, dom, note = '') => console.log(`TRIN ${skema} | ${navn} | ${dom}${note ? ' | ' + note : ''}`)
const login = async (page, user) => {
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(user.email); await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}
const ingenVandretScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
const dialogTekst = (page, sel) => page.locator(sel).first().innerText({ timeout: 3000 }).then(t => t.replace(/\s+/g, ' ').slice(0, 220)).catch(() => '')
const DANSK_BESKED = /kan ikke|ikke understøttet|ikke tilgængelig|virker ikke|ikke muligt|denne telefon|denne enhed|browser|tilladelse|Prøv/i

const vite = await startVite(), browser = await launchBrowser()
console.log(`egne processer: node ${process.pid}, vite ${vite.child.pid}`)
const sk = process.env.SKAERM
try {
  for (const skema of ['light', 'dark']) {
    tilbage()
    // Coach: analysen, skriftligt svar, så tale og kort video.
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: skema }); const page = await ctx.newPage()
    const fejl = []; page.on('pageerror', e => fejl.push(e.message))
    await login(page, COACH_USER)
    await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().waitFor({ timeout: 25000 })
    await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click()
    await page.waitForTimeout(1500)
    await page.locator('button[aria-expanded]').filter({ hasText: '▾' }).first().click()
    await page.getByRole('button', { name: /Analyse$/ }).click()
    await page.getByRole('button', { name: 'Gennemgå måling' }).first().click()
    const felt = page.getByLabel('Svar til atleten')
    await felt.waitFor({ state: 'visible', timeout: 15000 })
    assert.ok(await ingenVandretScroll(page), 'coach analyse: ingen vandret scroll')
    trin(skema, 'coach ser analysen og svarfeltet', 'virker')
    await felt.fill(SKRIFT)
    await page.getByRole('button', { name: 'Send svar' }).click()
    await page.waitForFunction(() => document.body.innerText.includes('Svar sendt til atleten'), null, { timeout: 15000 })
    assert.equal(mock.table('video_analyses')[0].athlete_feedback.reply[0].text, SKRIFT)
    trin(skema, 'coach sender skriftligt svar', 'virker', 'rækken står som delt og bærer teksten')
    assert.ok(await ingenVandretScroll(page), 'coach delt: ingen vandret scroll')
    if (sk) await page.screenshot({ path: `${sk}-coach-${skema}.png` })
    // Dialogen lukkede efter delingen (2924), så coachen åbner gennemgangen igen.
    await page.getByRole('button', { name: 'Gennemgå måling' }).first().click()
    for (const [knap, sel, navn, start] of [['Tal og tegn', '[data-talesvar="2764"]', 'coach tale og tegning', 'Start'], ['Kort video', '[data-coachvideo="2784"]', 'coach kort video', 'Optag']]) {
      const k = page.getByRole('button', { name: knap })
      if (await k.count() === 0) { trin(skema, navn, 'reserve', 'knappen er skjult, skriftligt svar virker'); continue }
      await k.first().click(); await page.waitForTimeout(2500)
      assert.ok(await ingenVandretScroll(page), `${navn}: ingen vandret scroll`)
      // Åbningen virker; selve optagelsen kræver MediaRecorder og kamera/mikrofon, som WebKit her ikke har. Svaret skal være dansk.
      const foer = await page.evaluate(() => ({ mr: typeof MediaRecorder, gum: typeof navigator.mediaDevices?.getUserMedia }))
      await page.locator(sel).getByRole('button', { name: start, exact: true }).click(); await page.waitForTimeout(2500)
      const tekst = await dialogTekst(page, sel)
      assert.ok(await ingenVandretScroll(page), `${navn} efter start: ingen vandret scroll`)
      const stadigKnap = await page.locator(sel).getByRole('button', { name: start, exact: true }).isVisible().catch(() => false)
      trin(skema, navn, DANSK_BESKED.test(tekst) ? 'reserve' : (stadigKnap ? 'brud' : 'virker'), `MediaRecorder ${foer.mr}, getUserMedia ${foer.gum}; efter ${start}: "${tekst}"`)
      if (sk) await page.screenshot({ path: `${sk}-${navn.replace(/ /g, '-')}-${skema}.png` })
      const luk = page.locator(sel).getByRole('button', { name: /^(Luk|Annuller|Tilbage|✕|×)/ }).first()
      if (await luk.count()) await luk.click().catch(() => {})
      await page.keyboard.press('Escape').catch(() => {})
      await page.waitForTimeout(500)
    }
    assert.deepEqual(fejl, [], 'coachvisningen kastede fejl i WebKit')
    await ctx.close()

    // Atlet: alle tre svar findes (som i produktion efter coachens tre afsendelser).
    saaSvar()
    const actx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: skema, acceptDownloads: true }); const apage = await actx.newPage()
    const afejl = []; apage.on('pageerror', e => afejl.push(e.message))
    await login(apage, ATHLETE_USER)
    await apage.waitForTimeout(3000)
    assert.ok((await apage.evaluate(() => document.body.innerText)).includes('Coachen har svaret på din video'), 'Hjem viser ulæst-signalet')
    trin(skema, 'atlet Hjem viser ulæst svar', 'virker')
    await apage.getByRole('button', { name: /^Beskeder/ }).first().click({ timeout: 25000 })
    await apage.waitForFunction(() => /Coachen har sendt dig en kort video/.test(document.body.innerText), null, { timeout: 25000 })
    const aaben = apage.getByRole('button', { name: 'Åbn videofeedback' }).first()
    if (!(await aaben.isVisible())) await apage.locator('button[aria-expanded="false"]').filter({ hasText: /Squat|video/i }).first().click()
    await aaben.click()
    const tekst = await apage.evaluate(() => document.body.innerText)
    assert.ok(tekst.includes('Hold stangen tættere') && tekst.includes('Coachen har talt og tegnet over din video') && tekst.includes('Coachen har sendt dig en kort video'), 'alle tre svar vises')
    assert.ok(tekst.includes(`Fokus: ${FOKUS}`), 'fokus står på kortene')
    assert.ok(await ingenVandretScroll(apage), 'atlet beskeder: ingen vandret scroll')
    trin(skema, 'atlet Beskeder viser skrift, tale og video med fokus', 'virker')
    if (sk) await apage.screenshot({ path: `${sk}-atlet-beskeder-${skema}.png` })
    const kvit = apage.locator('[data-video-kvittering="klar"]').first()
    await kvit.waitFor({ state: 'visible', timeout: 15000 }); await kvit.click()
    await apage.locator('[data-video-kvittering="sendt"]').first().waitFor({ timeout: 15000 })
    assert.equal(mock.table('messages').filter(m => m.sender_role === 'athlete' && m.content.startsWith('Forstået, jeg prøver det')).length, 1)
    trin(skema, 'atlet kvitterer', 'virker', 'beskeden gemt én gang')
    // Talesvaret: kan det ikke afkodes, skal der stå noget dansk; Gem som video skal enten være skjult eller give dansk svar.
    await apage.getByRole('button', { name: /Afspil coachens gennemgang/ }).first().click()
    const adlg = apage.locator('[data-talesvar="2764"]'); await adlg.waitFor({ state: 'visible', timeout: 15000 })
    await apage.waitForTimeout(3000)
    const ttekst = await dialogTekst(apage, '[data-talesvar="2764"]')
    assert.ok(await apage.evaluate(() => { const d = document.querySelector('[data-talesvar]'); return d.scrollWidth <= d.clientWidth }), 'atlet afspiller: ingen vandret scroll')
    trin(skema, 'atlet talesvar åbner', DANSK_BESKED.test(ttekst) ? 'reserve' : 'virker', `"${ttekst}"`)
    const gem = adlg.getByRole('button', { name: 'Gem som video', exact: true })
    if (await gem.isVisible().catch(() => false)) {
      await gem.click().catch(() => {}); await apage.waitForTimeout(2500)
      const gtekst = await dialogTekst(apage, '[data-talesvar="2764"]')
      trin(skema, 'atlet Gem som video', DANSK_BESKED.test(gtekst) ? 'reserve' : 'brud', `knappen synlig, svar: "${gtekst}"`)
    } else trin(skema, 'atlet Gem som video', 'reserve', 'knappen er skjult')
    if (sk) await apage.screenshot({ path: `${sk}-atlet-tale-${skema}.png` })
    await adlg.getByRole('button', { name: /^(Luk|Færdig|Tilbage)/ }).first().click().catch(() => apage.keyboard.press('Escape'))
    await adlg.waitFor({ state: 'detached', timeout: 8000 }).catch(() => {})
    await apage.getByRole('button', { name: /Se coachens videosvar/ }).first().click()
    const vdlg = apage.locator('[data-coachvideo="2784"]'); await vdlg.waitFor({ state: 'visible', timeout: 15000 })
    await apage.waitForTimeout(2500)
    const vtekst = await dialogTekst(apage, '[data-coachvideo="2784"]')
    assert.ok(await apage.evaluate(() => { const d = document.querySelector('[data-coachvideo]'); return d.scrollWidth <= d.clientWidth }), 'atlet video: ingen vandret scroll')
    trin(skema, 'atlet coachvideo åbner', 'virker', `"${vtekst}"`)
    assert.deepEqual(afejl, [], 'atletvisningen kastede fejl i WebKit')
    await actx.close()

    // Dagens pas: fokus fra coachen.
    const pctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: skema, hasTouch: true }); const ppage = await pctx.newPage()
    await login(ppage, ATHLETE_USER)
    await ppage.getByRole('button', { name: /Start dagens pas/ }).click({ timeout: 25000 })
    await ppage.locator('[data-heading]').waitFor({ state: 'visible', timeout: 15000 }); await ppage.waitForTimeout(500)
    assert.equal(await ppage.locator('[data-video-fokus]').innerText(), `Coachens fokus: ${FOKUS}`)
    trin(skema, 'atlet dagens pas viser coachens fokus', 'virker')
    if (sk) await ppage.screenshot({ path: `${sk}-pas-${skema}.png` })
    await pctx.close()
  }
  console.log('video-coach-webkit-2795: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally {
  await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
}
