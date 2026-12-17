// ORDRE 4371 (Marc 12. dec.: coach- og feedbacksiden udvikles; 4365: "svar på selve videoen fra passet er ikke bygget"):
// coachen svarer på atletens video direkte ved passet i Log ved 390 × 844. Opdigtet løfter (Testatlet), syntetisk tegnet klip, mock uden RLS.
// Atleten filmer et sæt fra Hjem. Coachen åbner passet i Log, ser videoen, trykker "Svar på video", skriver og sender (samme vej som
// Indbakkens svarfelt: video_analyses.athlete_feedback, status shared). Svaret står ved videoen; atleten ser det på Hjem og ved sin video.
// Kør: E2E_VITE_PORT=5371 E2E_MOCK_PORT=8371 E2E_LAGER_PORT=8372 VITE_SUPABASE_URL=http://127.0.0.1:8371 node e2e/coach-video-svar-4371.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5371'
process.env.E2E_MOCK_PORT ||= '8371'
process.env.E2E_LAGER_PORT ||= '8372'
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
const ingenSidelaens = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

const SVAR = 'Syntetisk: stangen går lige op. Hold samme kg næste uge.'
const mockUrl = `http://127.0.0.1:${MOCK_PORT}`
const { path: clipPath } = ensureCoachSporingClip('glat')
const klip = readFileSync(clipPath)

const lager = await startLager({ VIDEO: memoryBucket(), SUPABASE_URL: mockUrl, SUPABASE_PUBLISHABLE_KEY: 'e2e-offentlig', ALLOWED_ORIGINS: APP_URL.replace(/\/$/, '') })
const seed = buildSeed({ withLogs: true })
seed.tables.messages = []; seed.tables.video_analyses = []; seed.tables.video_talesvar = []; seed.tables.video_coachsvar = []
const mock = createMockSupabase(seed, { videoRegel: 'ny' }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
console.log(`egne processer: node ${process.pid}, vite ${vite.child?.pid}`)
const atletVideo = () => mock.table('video_analyses').find(r => r.athlete_id === ATHLETE_ID)

async function login(user, { tracker = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, timezoneId: 'Europe/Copenhagen' })
  await ctx.addInitScript(({ id, tracker }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    if (tracker) localStorage.setItem('vc-atlet-tracker', '1')
  }, { id: ATHLETE_ID, tracker })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(user.email); await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page, sidefejl }
}
// Bundmenuens faneblad (som i 4365). 0, når der ikke står et tal.
const navTal = page => page.evaluate(() => {
  const knapper = [...document.querySelectorAll('nav button')].filter(b => b.offsetParent && /indbakke|briefing/i.test(b.textContent))
  const tal = knapper.flatMap(b => [...b.querySelectorAll('span')].map(s => s.textContent.trim())).filter(t => /^\d+$/.test(t)).map(Number)
  return tal.length ? Math.max(...tal) : 0
})
async function tilLog(page) {
  const raekke = page.getByRole('button', { name: /Åbn programmet for Testatlet/ })
  await raekke.waitFor({ state: 'visible', timeout: 30000 }); await raekke.click()
  await page.waitForTimeout(2000)
  await page.locator('button[aria-expanded]').filter({ hasText: '▾' }).first().click()
  await page.getByRole('button', { name: /Log$/ }).click()
}

try {
  // 1. Atleten filmer et sæt fra Hjem; videoen venter på coachen.
  {
    const { ctx, page, sidefejl } = await login(ATHLETE_USER)
    try {
      await page.locator('[data-entropi2-home]').first().waitFor({ timeout: 30000 })
      const sendt = await filmAndSend(page, clipPath)
      kraev(sendt.state === 'sent' && atletVideo()?.status === 'draft', `atlet: videoen er sendt og venter på coachen (${sendt.state}, ${atletVideo()?.status})`)
      kraev(sidefejl.length === 0, `atlet: ingen sidefejl ${sidefejl.join('; ')}`)
    } finally { await ctx.close() }
  }
  if (atletVideo()?.video_path) {
    const put = await fetch(`${mockUrl}/storage/v1/object/videocoach-uploads/${atletVideo().video_path}`,
      { method: 'PUT', headers: { 'content-type': 'video/mp4', 'x-upsert': 'true' }, body: klip })
    kraev(put.ok, 'klippet ligger i mockens lager')
  }

  // 2. Coachen åbner passet i Log, ser videoen og svarer på den der.
  {
    const { ctx, page, sidefejl } = await login(COACH_USER)
    try {
      await tilLog(page)
      const pasVideo = page.locator('[data-coach-pas-video]').first()
      const harVideo = await pasVideo.waitFor({ state: 'visible', timeout: 20000 }).then(() => true, () => false)
      kraev(harVideo, 'coach: atletens video står ved passet')
      const se = pasVideo.locator('[data-coach-pas-video-aabn]')
      if (await se.count()) await se.click()
      const spiller = await vent(() => pasVideo.locator('video').evaluate(v => v.readyState >= 1 && v.videoWidth > 0).catch(() => false), 20000)
      kraev(spiller, 'coach: videoen afspilles ved passet og har billede')
      const svarKnap = pasVideo.getByRole('button', { name: 'Svar på video' })
      const harSvar = await svarKnap.waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false)
      kraev(harSvar, 'coach: "Svar på video" står ved videoen')
      if (harSvar) {
        await svarKnap.click()
        await pasVideo.locator('textarea').fill(SVAR)
        await pasVideo.locator('[data-coach-pas-video-send]').click()
        await vent(() => atletVideo()?.status === 'shared')
      }
      const r = atletVideo()
      kraev(r?.status === 'shared' && r?.athlete_feedback?.reply?.[0]?.text === SVAR, `coach: svaret er gemt på videoen (status ${r?.status})`)
      const ved = pasVideo.locator('[data-coach-pas-video-svar]')
      const vises = await ved.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false)
      kraev(vises && flad(await ved.innerText()).includes(SVAR), 'coach: svaret står ved videoen i passet')
      if (vises) await ved.evaluate(el => el.scrollIntoView({ block: 'center' }))
      await page.waitForTimeout(400)
      await billede(page, '1-coach-svar-ved-videoen-390')
      kraev(await ingenSidelaens(page), 'coach: ingen sidelæns rulning ved 390 px')
      // Genindlæst: svaret står stadig ved videoen, og knappen er væk (videoen er besvaret).
      await page.reload()
      await tilLog(page)
      const efter = page.locator('[data-coach-pas-video-svar]').first()
      const staar = await efter.waitFor({ state: 'visible', timeout: 20000 }).then(() => true, () => false)
      kraev(staar && flad(await efter.innerText()).includes(SVAR), 'coach: efter genindlæsning står svaret ved videoen')
      kraev(await page.locator('[data-coach-pas-video]').getByRole('button', { name: 'Svar på video' }).count() === 0, 'coach: besvaret video har ingen ny svarknap')
      await vent(async () => await navTal(page) === 0, 10000)
      kraev(await navTal(page) === 0, `coach: efter genindlæsning venter videoen ikke længere i fanebladet (${await navTal(page)})`)
      kraev(sidefejl.length === 0, `coach: ingen sidefejl ${sidefejl.join('; ')}`)
    } finally { await ctx.close() }
  }

  // 3. Atleten ser svaret på Hjem og ved sin video (4344-vejen, afbryderen tændt i denne browser).
  {
    const { ctx, page, sidefejl } = await login(ATHLETE_USER, { tracker: true })
    try {
      await page.locator('[data-entropi2-home]').first().waitFor({ timeout: 30000 })
      const kort = page.locator('[data-video-svar]').filter({ visible: true }).first()
      const ses = await kort.waitFor({ state: 'visible', timeout: 20000 }).then(() => true, () => false)
      kraev(ses && flad(await kort.innerText()).includes(SVAR), 'atlet: Hjem viser coachens svar på videoen')
      if (ses) {
        await kort.getByRole('button', { name: /Se svaret/ }).first().click()
        const aaben = page.getByRole('button', { name: 'Åbn videofeedback' }).first()
        if (!(await aaben.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false))) {
          await page.locator('button[aria-expanded="false"]').filter({ hasText: /Video/ }).first().click()
        }
        await aaben.click()
        const tracker = page.locator('[data-atlet-tracker="video"]')
        const video = await tracker.waitFor({ state: 'visible', timeout: 20000 }).then(() => vent(() => page.evaluate(() => {
          const v = document.querySelector('[data-atlet-tracker="video"] video'); return Boolean(v && v.readyState >= 1 && v.videoWidth > 0)
        }), 20000), () => false)
        kraev(video, 'atlet: egen video åbner fra svaret og har billede')
        kraev(flad(await page.locator('body').innerText()).includes(SVAR), 'atlet: coachens svar står ved videoen')
        // Billedet viser svaret ved videoen: rul så coachens ord står nederst under klippet.
        const svarEl = page.getByText(SVAR).filter({ visible: true }).last()
        if (await svarEl.count()) await svarEl.evaluate(el => { el.scrollIntoView({ block: 'end' }); window.scrollBy(0, 120) })
        await page.waitForTimeout(500)
        await billede(page, '2-atlet-svar-ved-videoen-390')
      }
      kraev(await ingenSidelaens(page), 'atlet: ingen sidelæns rulning ved 390 px')
      kraev(sidefejl.length === 0, `atlet: ingen sidefejl ${sidefejl.join('; ')}`)
    } finally { await ctx.close() }
  }
} catch (error) {
  console.error(error); fejl++
} finally {
  await browser.close().catch(() => {}); await vite.stop?.().catch?.(() => {}); await mock.close?.()
  await new Promise(r => { lager.closeAllConnections?.(); lager.close(r) })
}
console.log(fejl ? `coach-video-svar-4371: ${fejl} FEJL` : 'coach-video-svar-4371: PASS')
process.exitCode = fejl ? 1 : 0
