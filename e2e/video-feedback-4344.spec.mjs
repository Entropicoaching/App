// ORDRE 4344 (Marc 12. dec.: coach- og feedbacksiden udvikles; først skal coachen kunne fjerne notifikationer):
// én video hele vejen ved 390 × 844. Opdigtet løfter (Testatlet), syntetisk tegnet klip, mock uden RLS.
// Atleten filmer og sender et sæt (samme vej som 2441v), coachens Indbakke viser "video venter på feedback", coachen skriver
// sit svar på videoen i Indbakkens række, rækken forsvinder (også efter genindlæsning), og atleten ser svaret ét sted på Hjem
// og kan åbne videoen derfra. Hvert trin OK/FEJL.
// Kør: E2E_VITE_PORT=5844 E2E_MOCK_PORT=8844 E2E_LAGER_PORT=8846 VITE_SUPABASE_URL=http://127.0.0.1:8844 node e2e/video-feedback-4344.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5844'
process.env.E2E_MOCK_PORT ||= '8844'
process.env.E2E_LAGER_PORT ||= '8846'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
process.env.VITE_VIDEOLAGER_URL ||= `http://127.0.0.1:${process.env.E2E_LAGER_PORT}`
const { join } = await import('node:path')
const { mkdirSync, readFileSync } = await import('node:fs')
const { ATHLETE_ID, ATHLETE_USER, COACH_USER, buildSeed } = await import('./fixtures.mjs')
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR, ensureCoachSporingClip } = await import('./harness.mjs')
const { memoryBucket, startLager, filmAndSend } = await import('./video-payload-regel-2678.spec.mjs')
const DIR = process.argv[2] || OUT_DIR
mkdirSync(DIR, { recursive: true })

let fejl = 0
const vent = async (f, ms = 20000) => { const slut = Date.now() + ms; while (Date.now() < slut) { if (await f()) return true; await new Promise(r => setTimeout(r, 250)) } return false }
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
const flad = t => String(t || '').replace(/\s+/g, ' ').trim()

const SVAR = 'Syntetisk: flot dybde. Hold brystet oppe ud af hullet.'
const mockUrl = `http://127.0.0.1:${MOCK_PORT}`
const { path: clipPath } = ensureCoachSporingClip('glat')
const klip = readFileSync(clipPath)

// tracker: atletens egen afspilning fra svaret (ordre 2820) står bag afbryderen vc-atlet-tracker, som er slukket som standard.
async function aabn(browser, bruger, { tracker = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, timezoneId: 'Europe/Copenhagen' })
  await ctx.addInitScript(({ id, tracker }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    if (tracker) localStorage.setItem('vc-atlet-tracker', '1')
  }, { id: ATHLETE_ID, tracker })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
  await page.goto(APP_URL, { timeout: 90000 })
  if (await page.locator('#athlete-auth-email').waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false)) {
    await page.locator('#athlete-auth-email').fill(bruger.email)
    await page.locator('#athlete-auth-password').fill(bruger.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
  }
  return { ctx, page, sidefejl }
}

async function tilIndbakke(page) {
  await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 30000 })
  await page.waitForTimeout(2000)
  const nav = page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last()
  await nav.getByRole('button', { name: /Indbakke|Briefing/i }).first().click()
  await page.locator('h1', { hasText: 'Indbakke' }).waitFor({ state: 'visible', timeout: 20000 })
  await page.waitForTimeout(1500)
}
const indbakke = page => page.locator('section[aria-label="Ulæste beskeder og indsendelser"]')
// Ordre 4392: videorækken er en almindelig knap (ingen udfoldning); den åbner videovisningen.
const videoRaekke = page => indbakke(page).locator('[data-coach-action^="video-"]').filter({ hasText: /video venter på feedback/i }).filter({ visible: true })
const ingenSidelaens = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

const lager = await startLager({ VIDEO: memoryBucket(), SUPABASE_URL: mockUrl, SUPABASE_PUBLISHABLE_KEY: 'e2e-offentlig', ALLOWED_ORIGINS: APP_URL.replace(/\/$/, '') })
const vite = await startVite(); const browser = await launchBrowser()
console.log(`egne processer: node ${process.pid}, vite ${vite.child?.pid}`)
const seed = buildSeed({ withLogs: true })
seed.tables.messages = []; seed.tables.video_analyses = []; seed.tables.video_talesvar = []; seed.tables.video_coachsvar = []
const mock = createMockSupabase(seed, { videoRegel: 'ny' }); await mock.listen(MOCK_PORT)
const atletVideo = () => mock.table('video_analyses').find(r => r.athlete_id === ATHLETE_ID)
try {
  // 1. Atleten filmer og sender et sæt til videocoach fra Hjem.
  {
    const { ctx, page, sidefejl } = await aabn(browser, ATHLETE_USER)
    try {
      await page.locator('[data-entropi2-home]').first().waitFor({ timeout: 30000 })
      const sendt = await filmAndSend(page, clipPath)
      kraev(sendt.state === 'sent' && Boolean(atletVideo()), `atlet: videoen er sendt (${sendt.state}, ${flad(sendt.status).slice(0, 80)})`)
      const r = atletVideo()
      kraev(r?.status === 'draft' && r?.source_mode === 'athlete_submission', `atlet: rækken venter på coachen (status ${r?.status}, ${r?.source_mode})`)
      kraev(sidefejl.length === 0, `atlet: ingen sidefejl ${sidefejl.join(' | ')}`)
    } finally { await ctx.close() }
  }
  // I produktion ligger klippet i videocoach-uploads; her lægges samme tegnede klip i mockens lager på rækkens sti.
  if (atletVideo()?.video_path) {
    const put = await fetch(`${mockUrl}/storage/v1/object/videocoach-uploads/${atletVideo().video_path}`,
      { method: 'PUT', headers: { 'content-type': 'video/mp4', 'x-upsert': 'true' }, body: klip })
    kraev(put.ok, 'klippet ligger i mockens lager')
  }

  // 2. Coachen: Indbakke viser videoen, coachen svarer i rækken, rækken forsvinder, også efter genindlæsning.
  {
    const { ctx, page, sidefejl } = await aabn(browser, COACH_USER)
    try {
      await tilIndbakke(page)
      const tekstFoer = flad(await indbakke(page).innerText())
      console.log('MAAL indbakke før:', tekstFoer.slice(0, 300))
      kraev(/Testatlet/.test(tekstFoer) && /video venter på feedback/i.test(tekstFoer), 'coach: Indbakke viser "video venter på feedback" for Testatlet')
      const raekke = videoRaekke(page).first()
      const findes = await raekke.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false)
      kraev(findes, 'coach: videorækken står i Indbakke')
      if (findes) {
        // Ordre 4392: tryk åbner videovisningen (video, kommentar og analyse, svar); Send fører tilbage til Indbakke.
        await raekke.click()
        const dialog = page.locator('[role="dialog"]').last()
        const felt = dialog.getByLabel('Svar til atleten')
        await felt.waitFor({ state: 'visible', timeout: 15000 })
        await felt.fill(SVAR)
        await page.screenshot({ path: join(DIR, '1-coach-svarer-paa-video-390.png'), fullPage: false })
        await dialog.getByRole('button', { name: 'Send til atleten' }).click()
        await vent(() => atletVideo()?.status === 'shared', 15000)
        await dialog.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
        await page.waitForTimeout(2000)
        kraev(await indbakke(page).isVisible().catch(() => false), 'coach: efter Send står coachen i Indbakke igen')
      }
      const r = atletVideo()
      kraev(r?.status === 'shared' && r?.athlete_feedback?.reply?.[0]?.text === SVAR, `coach: svaret er gemt på videoen (status ${r?.status})`)
      await page.waitForTimeout(1500)
      kraev(await videoRaekke(page).count() === 0 && !/video venter på feedback/i.test(flad(await indbakke(page).innerText())), 'coach: videorækken er væk fra Indbakke')
      await page.reload()
      await tilIndbakke(page)
      const tekstEfter = flad(await indbakke(page).innerText())
      kraev(!/video venter på feedback/i.test(tekstEfter), `coach: efter genindlæsning er videorækken stadig væk (${tekstEfter.slice(0, 120)})`)
      await page.screenshot({ path: join(DIR, '2-coach-indbakke-efter-genindlaes-390.png'), fullPage: false })
      kraev(await ingenSidelaens(page), 'coach Indbakke: ingen sidelæns rulning')
      kraev(sidefejl.length === 0, `coach: ingen sidefejl ${sidefejl.join(' | ')}`)
    } finally { await ctx.close() }
  }

  // 3. Atleten: svaret står ét sted på Hjem, og videoen kan åbnes (2820-afspilningen, afbryderen tændt i denne browser;
  // get_my_video_playback_v1 giver stien, og klippet hentes fra videolageret, hvor atleten sendte det).
  {
    const { ctx, page, sidefejl } = await aabn(browser, ATHLETE_USER, { tracker: true })
    try {
      await page.locator('[data-entropi2-home]').first().waitFor({ timeout: 30000 })
      const kort = page.locator('[data-video-svar]').filter({ visible: true }).first()
      const ses = await kort.waitFor({ state: 'visible', timeout: 20000 }).then(() => true, () => false)
      await page.waitForTimeout(800)
      const tekst = ses ? flad(await kort.innerText()) : ''
      kraev(ses && tekst.includes(SVAR), `atlet: Hjem viser coachens svar på videoen (${tekst.slice(0, 140)})`)
      const hjem = flad(await page.locator('[data-entropi2-home]').first().innerText().catch(() => ''))
      kraev(hjem.split(SVAR).length - 1 === 1, `atlet: svaret står ét sted på Hjem (${hjem.split(SVAR).length - 1})`)
      if (ses) await kort.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 200))
      await page.waitForTimeout(300)
      await page.screenshot({ path: join(DIR, 'atlet-video-feedback-390.png'), fullPage: false })
      kraev(await ingenSidelaens(page), 'atlet Hjem: ingen sidelæns rulning')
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
        kraev(video, 'atlet: atletens egen video åbner fra svaret og har billede')
        if (!video) console.log('MAAL efter Åbn videofeedback:', await tracker.count(), flad(await page.locator('body').innerText()).slice(-700))
        const svarIKort = flad(await page.locator('body').innerText()).includes(SVAR)
        kraev(svarIKort, 'atlet: coachens svar står ved videoen')
        if (video) await tracker.evaluate(el => el.scrollIntoView({ block: 'center' }))
        await page.waitForTimeout(500)
        await page.screenshot({ path: join(DIR, '3-atlet-aabner-videoen-390.png'), fullPage: false })
      }
      kraev(sidefejl.length === 0, `atlet: ingen sidefejl ${sidefejl.join(' | ')}`)
    } finally { await ctx.close() }
  }
} catch (error) {
  console.error(error); fejl++
} finally {
  await mock.close().catch(() => {}); await browser.close().catch(() => {}); await vite.stop?.()
  await new Promise(r => { lager.closeAllConnections?.(); lager.close(r) })
}
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: video til feedback til atlet ende til ende 4344')
