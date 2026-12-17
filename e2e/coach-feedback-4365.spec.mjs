// ORDRE 4365 (Marc 12. dec.: coach- og feedbacksiden udvikles; Marc 15. dec.: "det irritere mig når jeg kan se tallet i appen"):
// hele coachens dag i ét forløb ved 390 × 844. Opdigtet løfter (Testatlet), syntetisk tegnet klip, mock uden RLS.
// Coachen har givet feedback på dagens pas; atleten filmer et sæt fra passet og svarer på feedbacken. Coachen ser tallet,
// åbner Indbakken, trykker Se ved passet, ser video og svar ved passet, skriver feedback, fjerner videoens notifikation med ×.
// Atleten ser feedbacken på Hjem. Coachen genindlæser: tallet er 0. Hvert trin OK/FEJL; ekstra tryk tælles som brud.
// Kør: E2E_VITE_PORT=5365 E2E_MOCK_PORT=8365 E2E_LAGER_PORT=8369 VITE_SUPABASE_URL=http://127.0.0.1:8365 node e2e/coach-feedback-4365.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5365'
process.env.E2E_MOCK_PORT ||= '8365'
process.env.E2E_LAGER_PORT ||= '8369'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
process.env.VITE_VIDEOLAGER_URL ||= `http://127.0.0.1:${process.env.E2E_LAGER_PORT}`
const { join } = await import('node:path')
const { mkdirSync, readFileSync } = await import('node:fs')
const { ATHLETE_ID, ATHLETE_USER, COACH_USER, buildSeed } = await import('./fixtures.mjs')
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, ensureCoachSporingClip } = await import('./harness.mjs')
const { memoryBucket, startLager, filmAndSend } = await import('./video-payload-regel-2678.spec.mjs')
const BILLEDER = process.argv[2] || null
if (BILLEDER) mkdirSync(BILLEDER, { recursive: true })

let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
const flad = t => String(t || '').replace(/\s+/g, ' ').trim()
const vent = async (f, ms = 15000) => { const slut = Date.now() + ms; while (Date.now() < slut) { if (await f()) return true; await new Promise(r => setTimeout(r, 250)) } return false }
const billede = async (page, navn) => { if (BILLEDER) await page.screenshot({ path: join(BILLEDER, `${navn}.png`) }) }

const FEEDBACK1 = 'Syntetisk: god dybde i squat. Film næste top-sæt.'
const SVAR = 'Syntetisk svar: jeg har filmet top-sættet.'
const FEEDBACK2 = 'Syntetisk: videoen viser fin bane. Hold samme kg.'
const mockUrl = `http://127.0.0.1:${MOCK_PORT}`
const { path: clipPath } = ensureCoachSporingClip('glat')
const klip = readFileSync(clipPath)

const lager = await startLager({ VIDEO: memoryBucket(), SUPABASE_URL: mockUrl, SUPABASE_PUBLISHABLE_KEY: 'e2e-offentlig', ALLOWED_ORIGINS: APP_URL.replace(/\/$/, '') })
const seed = buildSeed({ withLogs: true })
seed.tables.messages = []; seed.tables.video_analyses = []; seed.tables.video_talesvar = []; seed.tables.video_coachsvar = []
const mock = createMockSupabase(seed, { videoRegel: 'ny' }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
console.log(`egne processer: node ${process.pid}, vite ${vite.child?.pid}`)
const coachBeskeder = tekst => mock.table('messages').filter(m => m.sender_role === 'coach' && String(m.content).includes(tekst))
const svar = () => mock.table('messages').filter(m => m.sender_role === 'athlete' && String(m.content).includes(SVAR))
const atletVideo = () => mock.table('video_analyses').find(r => r.athlete_id === ATHLETE_ID)

async function login(user, { ikon = false, tracker = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, timezoneId: 'Europe/Copenhagen' })
  await ctx.addInitScript(({ id, ikon, tracker }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    if (tracker) localStorage.setItem('vc-atlet-tracker', '1')
    if (ikon) { window.__ikontal = null; navigator.setAppBadge = async n => { window.__ikontal = Number(n) || 0 }; navigator.clearAppBadge = async () => { window.__ikontal = 0 } }
  }, { id: ATHLETE_ID, ikon, tracker })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(user.email); await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page, sidefejl }
}
// Bundmenuens faneblad (som i 4242, 4342 og 4355). 0, når der ikke står et tal.
const navTal = page => page.evaluate(() => {
  const knapper = [...document.querySelectorAll('nav button')].filter(b => b.offsetParent && /indbakke|briefing/i.test(b.textContent))
  const tal = knapper.flatMap(b => [...b.querySelectorAll('span')].map(s => s.textContent.trim())).filter(t => /^\d+$/.test(t)).map(Number)
  return tal.length ? Math.max(...tal) : 0
})
async function tilIndbakke(page) {
  const nav = page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last()
  await nav.getByRole('button', { name: /Indbakke|Briefing/i }).first().click()
  await page.locator('h1', { hasText: 'Indbakke' }).waitFor({ state: 'visible', timeout: 20000 })
  await page.waitForTimeout(1500)
}
const indbakke = page => page.locator('section[aria-label="Ulæste beskeder og indsendelser"]')
// Tryk tælles fra Indbakken er åben, til coachen har set video og svar og skrevet feedback.
let tryk = 0
const tryk1 = async loc => { tryk++; await loc.click() }

try {
  // 0. Coachen har givet feedback på dagens pas i Log (4328).
  {
    const { ctx, page, sidefejl } = await login(COACH_USER)
    try {
      const raekke = page.getByRole('button', { name: /Åbn programmet for Testatlet/ })
      await raekke.waitFor({ state: 'visible', timeout: 30000 }); await raekke.click()
      await page.waitForTimeout(2000)
      await page.locator('button[aria-expanded]').filter({ hasText: '▾' }).first().click()
      await page.getByRole('button', { name: /Log$/ }).click()
      const felt = page.locator('[data-coach-pas-feedback]').first()
      await felt.locator('[data-coach-pas-feedback-aabn]').click()
      await felt.locator('textarea').fill(FEEDBACK1)
      await felt.locator('[data-coach-pas-feedback-send]').click()
      await vent(() => coachBeskeder(FEEDBACK1).length > 0)
      kraev(coachBeskeder(FEEDBACK1).length === 1, 'start: coachens feedback på dagens pas er sendt')
      kraev(sidefejl.length === 0, `start: ingen sidefejl ${sidefejl.join('; ')}`)
    } finally { await ctx.close() }
  }

  // 1. Atleten filmer et sæt fra passet og svarer på feedbacken fra Hjem.
  {
    const { ctx, page, sidefejl } = await login(ATHLETE_USER)
    try {
      await page.locator('[data-entropi2-home]').first().waitFor({ timeout: 30000 })
      const sendt = await filmAndSend(page, clipPath)
      kraev(sendt.state === 'sent' && atletVideo()?.status === 'draft', `atlet: videoen er sendt og venter på coachen (${sendt.state}, ${atletVideo()?.status})`)
      await page.goto(APP_URL, { timeout: 90000 })
      await page.locator('[data-entropi2-home-session]').first().waitFor({ timeout: 25000 })
      const knap = page.locator('[data-pas-feedback-svar]').filter({ visible: true }).first()
      await knap.waitFor({ state: 'visible', timeout: 20000 }); await knap.click()
      await page.locator('[data-pas-feedback-svar-felt] textarea').first().fill(SVAR)
      await page.locator('[data-pas-feedback-svar-send]').click()
      await vent(() => svar().length > 0)
      kraev(svar().length === 1 && svar()[0].read_by_coach === false, `atlet: svaret er gemt og ulæst for coachen (${svar().length})`)
      kraev(sidefejl.length === 0, `atlet: ingen sidefejl ${sidefejl.join('; ')}`)
    } finally { await ctx.close() }
  }
  if (atletVideo()?.video_path) {
    const put = await fetch(`${mockUrl}/storage/v1/object/videocoach-uploads/${atletVideo().video_path}`,
      { method: 'PUT', headers: { 'content-type': 'video/mp4', 'x-upsert': 'true' }, body: klip })
    kraev(put.ok, 'klippet ligger i mockens lager')
  }

  // 2. Coachen: tal, Indbakke, Se ved passet, video og svar ved passet, feedback, × på videoen, genindlæsning.
  {
    const { ctx, page, sidefejl } = await login(COACH_USER, { ikon: true })
    try {
      await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 30000 })
      await vent(async () => await navTal(page) === 2, 10000)
      const talFoer = await navTal(page)
      kraev(talFoer === 2, `coach: tallet viser svar og video (${talFoer})`)
      await tilIndbakke(page)
      console.log('MAAL indbakke:', flad(await indbakke(page).innerText()).slice(0, 300))
      await billede(page, '1-coach-indbakke-tal-2-390')
      const li = indbakke(page).locator('li').filter({ hasText: 'Testatlet' }).first()
      // Atletens svar er rækken selv eller en knap under den ("Åbn besked"), når videoen står øverst.
      const andre = li.locator('[data-coach-inbox-andre] [data-coach-action]').filter({ hasText: /besked|svar/i }).first()
      await tryk1(await andre.count() ? andre : li.locator('[data-coach-action]').first())
      const tilPas = page.locator('[data-coach-svar-til-pas]').filter({ visible: true }).first()
      const harTilPas = await tilPas.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false)
      kraev(harTilPas, 'coach: Se ved passet står ved svaret')
      if (harTilPas) await tryk1(tilPas)
      const svarVedPas = page.locator('[data-coach-pas-feedback-svar]').filter({ hasText: SVAR }).first()
      const lander = await svarVedPas.waitFor({ state: 'visible', timeout: 20000 }).then(() => true, () => false)
      kraev(lander, 'coach: lander ved passet med atletens svar')
      const pas = page.locator('[data-coach-pas-feedback]').filter({ has: svarVedPas }).first()
      // Videoen fra samme dag står ved passet og kan ses der (ingen vej tilbage til Indbakke).
      const videoKnap = pas.locator('[data-coach-pas-video-aabn]').first()
      const harVideo = await videoKnap.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false)
      kraev(harVideo, 'coach: atletens video står ved passet')
      if (harVideo) await tryk1(videoKnap)
      const spiller = await vent(() => pas.locator('[data-coach-pas-video] video').evaluate(v => v.readyState >= 1 && v.videoWidth > 0).catch(() => false), 20000)
      kraev(spiller, 'coach: videoen afspilles ved passet og har billede')
      await pas.evaluate(el => el.scrollIntoView({ block: 'start' }))
      await page.waitForTimeout(400)
      await billede(page, '2-coach-video-og-svar-ved-passet-390')
      // Feedback på passet med det samme.
      const aabn = pas.locator('[data-coach-pas-feedback-aabn]').first()
      if (await aabn.count()) await tryk1(aabn)
      await pas.locator('textarea').last().fill(FEEDBACK2)
      await tryk1(pas.locator('[data-coach-pas-feedback-send]').first())
      await vent(() => coachBeskeder(FEEDBACK2).length > 0)
      kraev(coachBeskeder(FEEDBACK2).length === 1, 'coach: feedbacken er sendt fra passet')
      kraev(tryk <= 5, `coach: fra Indbakke til sendt feedback højst 5 tryk (${tryk})`)
      kraev(svar()[0]?.read_by_coach === true, 'coach: Se ved passet har læst svaret')

      // × på videoens notifikation i Indbakke.
      await tilIndbakke(page)
      await vent(async () => await navTal(page) === 1, 8000)
      kraev(await navTal(page) === 1, `coach: tallet er 1 (kun videoen) før × (${await navTal(page)})`)
      const kryds = indbakke(page).locator('li').filter({ hasText: 'Testatlet' }).locator('[data-coach-fjern]').first()
      const harKryds = await kryds.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false)
      kraev(harKryds, 'coach: videoens notifikation har ×')
      if (harKryds) await kryds.click()
      await page.waitForTimeout(9500) // Fortryd-vinduet (8 s)
      kraev(await navTal(page) === 0, `coach: tallet er 0 efter × (${await navTal(page)})`)
      kraev(Boolean(atletVideo()?.coach_dismissed_at), `coach: × er gemt på videoen (${atletVideo()?.coach_dismissed_at || 'intet'})`)
      kraev(sidefejl.length === 0, `coach: ingen sidefejl ${sidefejl.join('; ')}`)
    } finally { await ctx.close() }
  }

  // 3. Atleten ser coachens nye feedback på Hjem.
  {
    const { ctx, page, sidefejl } = await login(ATHLETE_USER)
    try {
      await page.locator('[data-entropi2-home]').first().waitFor({ timeout: 30000 })
      const ses = await page.getByText(FEEDBACK2).filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 20000 }).then(() => true, () => false)
      kraev(ses, 'atlet: Hjem viser coachens feedback')
      kraev(sidefejl.length === 0, `atlet: ingen sidefejl ${sidefejl.join('; ')}`)
    } finally { await ctx.close() }
  }

  // 4. Coachen genindlæser: tallet er 0 overalt.
  {
    const { ctx, page, sidefejl } = await login(COACH_USER, { ikon: true })
    try {
      await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 30000 })
      await page.waitForTimeout(3000)
      await tilIndbakke(page)
      const ikon = await page.evaluate(() => window.__ikontal)
      kraev(await navTal(page) === 0, `genindlæst: fanebladet viser 0 (${await navTal(page)})`)
      kraev(!ikon, `genindlæst: appikonet viser 0 (${ikon})`)
      kraev(/Intet venter på dig/.test(flad(await page.locator('main[data-entropi2-coach]').innerText())), 'genindlæst: Indbakke siger "Intet venter på dig lige nu."')
      await billede(page, '3-coach-indbakke-tal-0-390')
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning ved 390 px')
      kraev(sidefejl.length === 0, `genindlæst: ingen sidefejl ${sidefejl.join('; ')}`)
    } finally { await ctx.close() }
  }
} catch (error) {
  console.error(error); fejl++
} finally {
  await browser.close().catch(() => {}); await vite.stop?.().catch?.(() => {}); await mock.close?.()
  await new Promise(r => { lager.closeAllConnections?.(); lager.close(r) })
}
console.log(`TRYK ${tryk}`)
console.log(fejl ? `coach-feedback-4365: ${fejl} FEJL` : 'coach-feedback-4365: PASS')
process.exitCode = fejl ? 1 : 0
