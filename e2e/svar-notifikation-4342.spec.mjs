// ORDRE 4342 (Marc 12. dec.: "coach- og feedbacksiden udvikles"; først skal coachen kunne fjerne notifikationer):
// coachen giver feedback på et pas (4328), atleten svarer fra Hjem (4335), og coachen får svaret som notifikation uden at åbne Log:
// tallet i menuen og en række i Indbakke med svaret. Rækken åbnes, "Se ved passet" lander i Log ved passet med "Atletens svar",
// coachen fjerner notifikationen med ×, og efter genindlæsning er den og tallet væk.
// Opdigtede data (Testatlet fra fixtures). Mock, Chromium, 390x844. Hvert trin OK/FEJL.
// Kør: E2E_VITE_PORT=5442 E2E_MOCK_PORT=8442 VITE_SUPABASE_URL=http://127.0.0.1:8442 node e2e/svar-notifikation-4342.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5442'
process.env.E2E_MOCK_PORT ||= '8442'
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
// Tallet på bundmenuens indbakkeknap (som i 4242 og 4339). 0, når der ikke står et tal.
const navTal = page => page.evaluate(() => {
  const knapper = [...document.querySelectorAll('nav button')].filter(b => b.offsetParent && /indbakke|briefing/i.test(b.textContent))
  const tal = knapper.flatMap(b => [...b.querySelectorAll('span')].map(s => s.textContent.trim())).filter(t => /^\d+$/.test(t)).map(Number)
  return tal.length ? Math.max(...tal) : 0
})
async function tilIndbakke(page) {
  await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 30000 })
  await page.waitForTimeout(1500)
  const nav = page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last()
  await nav.getByRole('button', { name: /Indbakke|Briefing/i }).first().click()
  await page.locator('h1', { hasText: 'Indbakke' }).waitFor({ state: 'visible', timeout: 20000 })
  await page.waitForTimeout(1500)
}
const indbakke = page => page.locator('section[aria-label="Ulæste beskeder og indsendelser"]')
// Rækken med atletens svar: den Indbakke-række, hvis uddrag rummer svaret.
const svarRaekke = page => indbakke(page).locator('li').filter({ hasText: SVAR }).first()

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

  // 2. Atleten svarer fra kortet på Hjem (4335).
  {
    const { ctx, page, sidefejl } = await login(ATHLETE_USER)
    try {
      await page.locator('[data-entropi2-home-session]').first().waitFor({ timeout: 25000 })
      const knap = page.locator('[data-pas-feedback-svar]').filter({ visible: true }).first()
      await knap.waitFor({ state: 'visible', timeout: 20000 })
      await knap.click()
      await page.locator('[data-pas-feedback-svar-felt] textarea').first().fill(SVAR)
      await page.locator('[data-pas-feedback-svar-send]').click()
      await ventPaa(page, async () => svar().length > 0)
      kraev(svar().length === 1, `atlet: svaret er gemt som én atletbesked (${svar().length})`)
      kraev(svar()[0]?.read_by_coach === false, `atlet: svaret er ulæst for coachen som i databasen (${svar()[0]?.read_by_coach})`)
      kraev(sidefejl.length === 0, `atlet: ingen sidefejl ${sidefejl.join('; ')}`)
    } finally { await ctx.close() }
  }

  // 3. Coachen får svaret som notifikation, åbner den og lander ved passet, fjerner den, og efter genindlæsning er den væk.
  {
    const { ctx, page, sidefejl } = await login(COACH_USER)
    try {
      await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 30000 })
      await ventPaa(page, async () => await navTal(page) > 0, 10000)
      const talFoer = await navTal(page)
      kraev(talFoer > 0, `coach: menuen viser et tal for indbakken (${talFoer})`)
      // Tallet må ikke blinke (4287): det står stille i 3 s.
      const maalinger = []
      for (let i = 0; i < 6; i++) { maalinger.push(await navTal(page)); await page.waitForTimeout(500) }
      kraev(maalinger.every(t => t === talFoer), `coach: tallet blinker ikke (${maalinger.join(',')})`)
      await tilIndbakke(page)
      const raekke = svarRaekke(page)
      const ses = await raekke.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false)
      console.log('MAAL indbakke:', flad(await indbakke(page).innerText()).slice(0, 300))
      kraev(ses, 'coach: Indbakke har en række med atletens svar')
      kraev(ses && /Testatlet/.test(flad(await raekke.innerText())), 'coach: rækken siger, hvilken atlet der har svaret')
      kraev(ses && /feedback/i.test(flad(await raekke.innerText())), 'coach: rækken siger, at det er et svar på feedback')
      await billede(page, '1-coach-svar-notifikation-390')
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'coach Indbakke: ingen sidelæns rulning')

      // Åbn notifikationen og gå til passet.
      if (ses) await raekke.locator('button[data-coach-action]').first().click()
      const tilPas = page.locator('[data-coach-svar-til-pas]').filter({ visible: true }).first()
      const harTilPas = await tilPas.waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false)
      kraev(harTilPas && flad(await tilPas.innerText()) === 'Se ved passet', 'coach: den åbnede notifikation har "Se ved passet"')
      if (harTilPas) await tilPas.click()
      const svarVedPas = page.locator('[data-coach-pas-feedback-svar]').filter({ hasText: SVAR }).first()
      const lander = await svarVedPas.waitFor({ state: 'visible', timeout: 20000 }).then(() => true, () => false)
      if (lander) await page.waitForTimeout(1200)
      const iSkaerm = lander && await svarVedPas.evaluate(el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight })
      kraev(lander && iSkaerm, 'coach: lander i Log ved passet, og "Atletens svar" står på skærmen uden rulning')
      kraev(lander && /Atletens svar/.test(flad(await svarVedPas.innerText())), 'coach: rækken ved passet hedder "Atletens svar"')
      const pas = page.locator('[data-coach-pas-feedback]').filter({ has: svarVedPas }).first()
      kraev(lander && flad(await pas.locator('[data-coach-pas-feedback-raekke]').first().innerText()).includes(FEEDBACK),
        'coach: svaret står ved det pas, feedbacken var til')
      await billede(page, '2-coach-lander-ved-passet-390')

      // Tilbage til Indbakke og fjern notifikationen med ×.
      await page.goto(APP_URL, { timeout: 90000 })
      await tilIndbakke(page)
      const kryds = svarRaekke(page).locator('[data-coach-fjern]').first()
      const harKryds = await kryds.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false)
      kraev(harKryds, 'coach: notifikationen har × efter åbning')
      if (harKryds) await kryds.click()
      await page.waitForTimeout(2500)
      kraev(await indbakke(page).locator('li').filter({ hasText: SVAR }).count() === 0, 'coach: notifikationen er væk efter ×')
      // Ordre 4347: mocken giver en indsat besked read_by_coach false som databasen, så × prøves på selve rækken.
      kraev(svar().length === 1 && svar()[0].read_by_coach === true, `coach: × har sat read_by_coach på svaret (${svar().map(m => m.read_by_coach).join(',')})`)

      await page.reload({ timeout: 90000 })
      await tilIndbakke(page)
      kraev(await indbakke(page).locator('li').filter({ hasText: SVAR }).count() === 0, 'coach: efter genindlæsning er notifikationen væk')
      kraev(!flad(await indbakke(page).innerText()).includes(SVAR), 'coach: svaret står ikke i Indbakke efter genindlæsning')
      kraev(await navTal(page) < talFoer, `coach: tallet i menuen er faldet (${talFoer} til ${await navTal(page)})`)
      kraev(sidefejl.length === 0, `coach: ingen sidefejl ${sidefejl.join('; ')}`)
    } finally { await ctx.close() }
  }
} catch (error) {
  console.error(error); fejl++
} finally {
  await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close?.()
}
console.log(fejl ? `svar-notifikation-4342: ${fejl} FEJL` : 'svar-notifikation-4342: PASS')
process.exitCode = fejl ? 1 : 0
