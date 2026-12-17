// ORDRE 4335 (Marc 12. dec.: "coach- og feedbacksiden udvikles"): atleten svarer på coachens feedback, coachen ser svaret ved passet.
// Coachen skriver feedback på det seneste pas i Log (4328); atleten trykker "Svar" under kortet på Hjem og sender ét kort svar;
// coachen ser svaret under feedbacken ved samme pas i Log. Før 4335 havde kortet intet svarfelt, og Log viste intet svar.
// Opdigtede data (Testatlet fra fixtures). Mock, Chromium, 390x844. Hvert trin OK/FEJL.
// Kør: E2E_VITE_PORT=5435 E2E_MOCK_PORT=8435 VITE_SUPABASE_URL=http://127.0.0.1:8435 node e2e/feedback-svar-4335.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5435'
process.env.E2E_MOCK_PORT ||= '8435'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { ATHLETE_ID, ATHLETE_USER, COACH_USER, buildSeed } = await import('./fixtures.mjs')
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')

const BILLEDER = process.argv[2] || null
const FEEDBACK = 'Flot dybde i squat. Hold samme kg næste gang.'
const SVAR = 'Tak. Knæet føltes fint, jeg holder kg.'
const seed = buildSeed({ withLogs: true })
const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const billede = async (page, navn) => { if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/${navn}.png` }) }
const feedback = () => mock.table('messages').filter(m => m.sender_role === 'coach' && String(m.content).includes(FEEDBACK))
const svar = () => mock.table('messages').filter(m => m.sender_role === 'athlete' && String(m.content).includes(SVAR))
const flad = t => String(t || '').replace(/\s+/g, ' ').trim()
const ventPaa = async (page, test, ms = 15000) => { const slut = Date.now() + ms; while (Date.now() < slut) { if (await test()) return true; await page.waitForTimeout(250) } return false }

let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }

async function login(user) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  await ctx.addInitScript(id => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
  }, ATHLETE_ID)
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(user.email); await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page, sidefejl }
}
async function coachLog(page) {
  const raekke = page.getByRole('button', { name: /Åbn programmet for Testatlet/ })
  await raekke.waitFor({ state: 'visible', timeout: 30000 }); await raekke.click()
  await page.waitForTimeout(2000)
  await page.locator('button[aria-expanded]').filter({ hasText: '▾' }).first().click()
  await page.getByRole('button', { name: /Log$/ }).click()
  await page.locator('div:text-is("Squat")').first().waitFor({ state: 'visible', timeout: 15000 })
  await page.waitForTimeout(800)
}

try {
  // 1. Coachen skriver feedback på det seneste pas i Log (4328).
  {
    const { ctx, page, sidefejl } = await login(COACH_USER)
    try {
      await coachLog(page)
      const felt = page.locator('[data-coach-pas-feedback]').first()
      await felt.locator('[data-coach-pas-feedback-aabn]').click()
      await felt.locator('textarea').fill(FEEDBACK)
      await felt.locator('[data-coach-pas-feedback-send]').click()
      await ventPaa(page, async () => feedback().length > 0)
      kraev(feedback().length === 1, `coach: feedbacken er sendt (${feedback().length})`)
      kraev(sidefejl.length === 0, `coach: ingen sidefejl ${sidefejl.join('; ')}`)
    } finally { await ctx.close() }
  }

  // 2. Atleten svarer fra kortet på Hjem.
  {
    const { ctx, page, sidefejl } = await login(ATHLETE_USER)
    try {
      await page.locator('[data-entropi2-home-session]').first().waitFor({ timeout: 25000 })
      const kort = page.locator('button[data-pas-feedback]').filter({ visible: true }).first()
      const ses = await kort.waitFor({ state: 'visible', timeout: 20000 }).then(() => true, () => false)
      kraev(ses, 'atlet: Hjem viser kortet med coachens feedback')
      const knap = page.locator('[data-pas-feedback-svar]').filter({ visible: true }).first()
      const harSvar = await knap.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false)
      kraev(harSvar && flad(await knap.innerText()) === 'Svar', 'atlet: kortet har "Svar"')
      if (harSvar) {
        await knap.click()
        const felter = page.locator('[data-pas-feedback-svar-felt] textarea')
        kraev(await felter.count() === 1, `atlet: ét svarfelt (${await felter.count()})`)
        await felter.first().fill(SVAR)
        await felter.first().scrollIntoViewIfNeeded()
        await billede(page, '1-atlet-svarer-390')
        const boks = await page.locator('[data-pas-feedback-svar-felt]').boundingBox()
        kraev(!!boks && boks.x >= 0 && boks.x + boks.width <= 390, 'atlet: svarfeltet står inden for 390 px')
        await page.locator('[data-pas-feedback-svar-send]').click()
        await ventPaa(page, async () => svar().length > 0)
      }
      const gemt = svar()
      kraev(gemt.length === 1 && gemt[0].athlete_id === ATHLETE_ID, `atlet: svaret er gemt som én atletbesked (${gemt.length})`)
      const f = feedback()[0], fm = /^Feedback på passet (.+?) \((.+?)\): /.exec(String(f?.content))
      kraev(!!fm && gemt.length === 1 && gemt[0].content === `Svar på feedback til passet ${fm[1]} (${fm[2]}): ${SVAR}`,
        `atlet: svaret har feedbackens dato og titel (${gemt[0]?.content})`)
      const kvittering = await page.locator('[data-pas-feedback-svar-sendt]').waitFor({ timeout: 8000 }).then(() => true, () => false)
      const vaek = await page.locator('[data-pas-feedback]').filter({ visible: true }).count() === 0
      kraev(kvittering || vaek, 'atlet: svaret er kvitteret eller kortet er væk')
      await ventPaa(page, async () => feedback().every(m => !!m.read_at), 8000)
      kraev(feedback().every(m => !!m.read_at), 'atlet: feedbacken er læst, når den er besvaret')
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'atlet: ingen sidelæns rulning på Hjem')
      kraev(sidefejl.length === 0, `atlet: ingen sidefejl ${sidefejl.join('; ')}`)
    } finally { await ctx.close() }
  }

  // 3. Coachen ser svaret under feedbacken ved passet i Log.
  {
    const { ctx, page, sidefejl } = await login(COACH_USER)
    try {
      await coachLog(page)
      const felt = page.locator('[data-coach-pas-feedback]').filter({ has: page.locator('[data-coach-pas-feedback-raekke]') }).first()
      const raekke = page.locator('[data-coach-pas-feedback-svar]').first()
      const ok = await raekke.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false)
      if (ok) await raekke.scrollIntoViewIfNeeded()
      await billede(page, '2-coach-ser-svaret-390')
      kraev(ok && flad(await raekke.innerText()).includes(SVAR), 'coach: Log viser atletens svar')
      const iFelt = ok && await felt.locator('[data-coach-pas-feedback-svar]').count() === 1
      const fy = iFelt ? (await felt.locator('[data-coach-pas-feedback-raekke]').first().boundingBox())?.y : null
      const sy = iFelt ? (await raekke.boundingBox())?.y : null
      kraev(iFelt && fy != null && sy != null && sy > fy, 'coach: svaret står under feedbacken ved samme pas')
      kraev(await page.locator('[data-coach-pas-feedback-svar]').count() === 1, 'coach: svaret står kun ved ét pas')
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'coach: ingen sidelæns rulning i Log')
      kraev(sidefejl.length === 0, `coach: ingen sidefejl ${sidefejl.join('; ')}`)
    } finally { await ctx.close() }
  }
} catch (error) {
  console.error(error); fejl++
} finally {
  await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close?.()
}
console.log(fejl ? `feedback-svar-4335: ${fejl} FEJL` : 'feedback-svar-4335: PASS')
process.exitCode = fejl ? 1 : 0
