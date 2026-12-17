// ORDRE 4392 (Marc 17. dec.: "jeg vil gerne se video, derefter se kommentarer+analyse, og så til sidst selv give feedback"):
// coachens videovisning i tre trin oppefra: videoen, atletens kommentar og appens analyse, coachens svar og Send.
// Samme visning fra Kræver dig, Indbakke og atletens række i Dine atleter. Efter Send er coachen tilbage, hvor coachen kom fra,
// og videoen er væk fra tallet. Mock, Chromium, 390x844, syntetiske data. Hvert trin OK/FEJL.
// Kør: node e2e/coach-video-flow-4392.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5492'
process.env.E2E_MOCK_PORT ||= '8492'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { spawnSync } = await import('node:child_process')
const { readFileSync, rmSync } = await import('node:fs')
const { join } = await import('node:path')
const { tmpdir } = await import('node:os')
const { default: ffmpegPath } = await import('ffmpeg-static')
const { ATHLETE_ID, COACH_USER, buildSeed } = await import('./fixtures.mjs')
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')

const BILLEDER = process.argv[2] || null
const NOTE = 'Hoften skød op i tredje rep, mærkede det i ryggen'
const FUND = 'Stangen drev 4 cm frem i bunden'
const seed = buildSeed({ withAnalyzedVideo: true })
const forlaeg = seed.tables.video_analyses[0]
const video = (id, minutter) => ({ ...forlaeg, id, client_analysis_id: `${id}-c`, video_path: `${ATHLETE_ID}/${id}.webm`,
  created_at: new Date(Date.now() - minutter * 60e3).toISOString(), analyzed_at: new Date(Date.now() - minutter * 60e3).toISOString(),
  findings: [{ id: `${id}-f1`, kind: 'focus', summary: FUND }],
  session_context: { ...forlaeg.session_context, athlete_note: NOTE } })
const V1 = 'eeeeeeee-4392-4392-8392-0000000000a1', V2 = 'eeeeeeee-4392-4392-8392-0000000000a2'
seed.tables.video_analyses = [video(V1, 120), video(V2, 60)]
seed.tables.messages = []
const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)

// Syntetisk klip (ffmpeg-testbillede), lagt i mockens lager under begge videoers sti.
const klip = join(tmpdir(), `flow-4392-${process.pid}.webm`)
const ff = spawnSync(ffmpegPath, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=360x640:rate=30', '-t', '3', '-c:v', 'libvpx', '-b:v', '300k', klip])
if (ff.status !== 0) throw new Error(String(ff.stderr))
for (const v of seed.tables.video_analyses) {
  const put = await fetch(`http://127.0.0.1:${MOCK_PORT}/storage/v1/object/videocoach-uploads/${v.video_path}`,
    { method: 'PUT', headers: { 'content-type': 'video/webm', 'x-upsert': 'true' }, body: readFileSync(klip) })
  if (!put.ok) throw new Error('klippet kunne ikke lægges i mockens lager')
}
rmSync(klip, { force: true })

const vite = await startVite(), browser = await launchBrowser()
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
const flad = t => String(t || '').replace(/\s+/g, ' ').trim()
const dialog = page => page.locator('[role="dialog"]').last()

// Rækkefølgen i dialogen: lodret placering af hvert trin i dialogens indhold (null = findes ikke).
async function raekkefoelge(page) {
  return dialog(page).evaluate((d, { note, fund }) => {
    const top = el => el ? Math.round(el.getBoundingClientRect().top) : null
    const medTekst = tekst => [...d.querySelectorAll('div,span,p,li')].find(el => el.children.length === 0 && el.textContent.includes(tekst)) || null
    const videoEl = d.querySelector('video')
    const svar = [...d.querySelectorAll('label')].find(l => /Svar til atleten/.test(l.textContent))?.querySelector('textarea') || null
    const send = [...d.querySelectorAll('button')].find(b => /Send til atleten/.test(b.textContent)) || null
    // Tekst før videoen i dokumentrækkefølge (det coachen ser over videoen).
    let foer = null
    if (videoEl) { const r = document.createRange(); r.setStart(d, 0); r.setEndBefore(videoEl); foer = r.toString() }
    return { video: top(videoEl), note: top(medTekst(note)), fund: top(medTekst(fund)), svar: top(svar), send: top(send), foer,
      videoSrc: Boolean(videoEl?.getAttribute('src')), controls: Boolean(videoEl?.controls), dialogTekst: d.innerText }
  }, { note: NOTE, fund: FUND })
}

function tjekRaekkefoelge(navn, r) {
  kraev(r.video !== null && r.videoSrc && r.controls, `${navn}: videoen står i visningen, klar til afspilning (src og kontroller)`)
  kraev(r.note !== null && r.fund !== null, `${navn}: atletens kommentar og appens fund står i visningen`)
  kraev(r.svar !== null && r.send !== null, `${navn}: svarfelt og Send til atleten står i visningen`)
  kraev(r.video !== null && r.note !== null && r.fund !== null && r.video < r.note && r.video < r.fund,
    `${navn}: trin 1 video over trin 2 kommentar og analyse (${r.video}, ${r.note}, ${r.fund})`)
  kraev(r.note !== null && r.fund !== null && r.svar !== null && Math.max(r.note, r.fund) < r.svar && r.svar < r.send,
    `${navn}: trin 2 kommentar og analyse over trin 3 svar og Send (${r.note}, ${r.fund}, ${r.svar}, ${r.send})`)
  const rest = flad(String(r.foer ?? 'ingen video').replace(/Testatlet|Squat|Luk|\d{1,2}\. ?[a-zæøå]{3}\.?|·/gi, ''))
  kraev(r.foer !== null && rest === '', `${navn}: over videoen står kun navn, løft og dato (resten: "${rest}")`)
}

const navTal = page => page.evaluate(() => {
  const knapper = [...document.querySelectorAll('nav button')].filter(b => b.offsetParent && /indbakke|briefing/i.test(b.textContent))
  const tal = knapper.flatMap(b => [...b.querySelectorAll('span')].map(s => s.textContent.trim())).filter(t => /^\d+$/.test(t)).map(Number)
  return tal.length ? Math.max(...tal) : 0
})
async function tilForside(page) {
  const nav = page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last()
  await nav.getByRole('button', { name: /^(Hjem|Forside|I dag)/i }).first().click().catch(() => {})
  await page.locator('[data-coach-idag]').waitFor({ state: 'visible', timeout: 20000 })
  await page.waitForTimeout(1200)
}
async function tilIndbakke(page) {
  const nav = page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last()
  await nav.getByRole('button', { name: /Indbakke|Briefing/i }).first().click()
  await page.locator('h1', { hasText: 'Indbakke' }).waitFor({ state: 'visible', timeout: 20000 })
  await page.waitForTimeout(1200)
}
// Uden dialog (fx et svarfelt i listen) tages billedet alligevel, og trinnet tæller som FEJL.
async function venterPaaDialog(page, navn) {
  const aaben = await dialog(page).waitFor({ state: 'visible', timeout: 20000 }).then(() => true, () => false)
  kraev(aaben, `${navn}: tryk på videoen åbner videovisningen`)
  if (!aaben) { if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/${navn}-ingen-visning-390.png` }); return false }
  await dialog(page).locator('video').waitFor({ state: 'attached', timeout: 8000 }).catch(() => {})
  await page.waitForTimeout(1500)
  return true
}
async function billeder(page, navn) {
  if (!BILLEDER) return
  await page.screenshot({ path: `${BILLEDER}/${navn}-1-top-390.png` })
  const indhold = dialog(page).locator('[data-video-flow-indhold]').first()
  const rulbar = (await indhold.count()) ? indhold : dialog(page).locator('> div').first()
  await rulbar.evaluate(el => { el.scrollTop = el.scrollHeight / 2 })
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${BILLEDER}/${navn}-2-midt-390.png` })
  await rulbar.evaluate(el => { el.scrollTop = el.scrollHeight })
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${BILLEDER}/${navn}-3-bund-390.png` })
  await rulbar.evaluate(el => { el.scrollTop = 0 })
}
async function luk(page) {
  await dialog(page).getByRole('button', { name: 'Luk' }).first().click()
  await dialog(page).waitFor({ state: 'detached', timeout: 10000 }).catch(() => {})
  await page.waitForTimeout(800)
}
async function send(page, tekst) {
  const felt = dialog(page).getByLabel('Svar til atleten')
  await felt.fill(tekst)
  await dialog(page).getByRole('button', { name: 'Send til atleten' }).click()
  await dialog(page).waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
  await page.waitForTimeout(3500)
}
const tal = []

try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'dark' })
  await ctx.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(COACH_USER.email); await page.locator('#athlete-auth-password').fill(COACH_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.locator('[data-coach-idag]').waitFor({ state: 'visible', timeout: 30000 })
  await page.waitForTimeout(2500)
  tal.push(['start', await navTal(page)])
  if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/0-forside-390.png` })

  // 1. Kræver dig på forsiden.
  const idagRaekke = page.locator('[data-coach-idag] button, [data-coach-idag] [role="button"]').filter({ hasText: /Video venter/ }).first()
  kraev(await idagRaekke.count() > 0, 'forside: Kræver dig har en videorække')
  await idagRaekke.click()
  if (await venterPaaDialog(page, 'a-kraever-dig')) {
    tjekRaekkefoelge('fra Kræver dig', await raekkefoelge(page))
    await billeder(page, 'a-kraever-dig')
    await luk(page)
  }

  // 2. Indbakke.
  await tilIndbakke(page)
  const indbakkeRaekke = page.locator(`main [data-coach-action="video-${V1}"]`).first()
  kraev(await indbakkeRaekke.count() > 0, 'Indbakke: videorækken står')
  await indbakkeRaekke.click()
  if (await venterPaaDialog(page, 'b-indbakke')) {
  tjekRaekkefoelge('fra Indbakke', await raekkefoelge(page))
  await billeder(page, 'b-indbakke')
  const foerSend = await navTal(page)
  await send(page, 'Godt sæt, hold brystet oppe')
  const efter = { tal: await navTal(page), indbakke: await page.locator('h1', { hasText: 'Indbakke' }).isVisible().catch(() => false) }
  tal.push(['efter send fra Indbakke', foerSend, efter.tal])
  kraev(efter.indbakke, 'efter Send fra Indbakke: coachen står i Indbakke igen')
  kraev(efter.tal === foerSend - 1, `efter Send fra Indbakke: tallet falder med én (${foerSend} til ${efter.tal})`)
  kraev(await page.locator(`main [data-coach-action="video-${V1}"]`).count() === 0, 'efter Send fra Indbakke: videoen er væk fra Indbakke')
  if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/b-indbakke-4-efter-send-390.png` })
  }

  // 3. Atletens række i Dine atleter.
  await tilForside(page)
  const kort = page.locator(`section[aria-label="Dine atleter"] li:has([data-u11-atlet="${ATHLETE_ID}"]) [data-coach-atletkort-video]`).first()
  kraev(await kort.count() > 0, 'Dine atleter: atletens række viser Video venter')
  await kort.click()
  if (await venterPaaDialog(page, 'c-dine-atleter')) {
  tjekRaekkefoelge('fra Dine atleter', await raekkefoelge(page))
  await billeder(page, 'c-dine-atleter')
  const foerSend2 = await navTal(page)
  await send(page, 'Fint, samme vægt igen')
  const efter2 = { tal: await navTal(page), forside: await page.locator('section[aria-label="Dine atleter"]').isVisible().catch(() => false),
    linje: await page.locator(`section[aria-label="Dine atleter"] [data-coach-atletkort-video]`).count() }
  tal.push(['efter send fra Dine atleter', foerSend2, efter2.tal])
  kraev(efter2.forside, 'efter Send fra Dine atleter: coachen står på forsiden med Dine atleter igen')
  kraev(efter2.tal === 0, `efter Send fra Dine atleter: tallet er 0 (${foerSend2} til ${efter2.tal})`)
  kraev(efter2.linje === 0, 'efter Send fra Dine atleter: Video venter er væk fra rækken')
  if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/c-dine-atleter-4-efter-send-390.png` })
  }
  const delt = mock.table('video_analyses').filter(v => v.status === 'shared').length
  kraev(delt === 2, `databasen: begge videoer er delt med atleten (${delt})`)
  kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning ved 390 px')
  kraev(sidefejl.length === 0, `ingen sidefejl ${sidefejl.join('; ')}`)
  await ctx.close()
} catch (error) {
  console.error(error); fejl++
} finally {
  await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close?.()
}
console.log('TAL', JSON.stringify(tal))
console.log(fejl ? `coach-video-flow-4392: ${fejl} FEJL` : 'coach-video-flow-4392: PASS')
process.exitCode = fejl ? 1 : 0
