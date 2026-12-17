// ORDRE 4391 (Marc 17. dec.: "når man logger træning og bruger den nye log alle sæt, er der en fortryd og det tager
// lidt tid"): "Alle sæt klaret" logger sættene i selve trykket og viser dem straks som logget i passet og i Program.
// Fortryd står bagefter i 10 sekunder som en lille knap, sletter sættene igen og blokerer intet; uden net virker
// fortryd i køen, og et sæt sendes højst én gang. Måler tiden fra tryk til synligt logget. 390 x 844, mock, syntetiske data.
// Kør: E2E_VITE_PORT=5391 E2E_MOCK_PORT=8391 VITE_SUPABASE_URL=http://127.0.0.1:8391 node e2e/alle-saet-straks-4391.spec.mjs [foer|efter]
import { join } from 'node:path'
import { ATHLETE_USER, SESSION_ID, WEEK_ID, EXERCISE_ID, buildSeed } from './fixtures.mjs'

const mode = process.argv[2] === 'foer' ? 'foer' : 'efter'
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const BAENK = 'e4391000-0000-4000-8000-000000000010', DOED = 'e4391000-0000-4000-8000-000000000020'
const PAS2 = 'e4391000-0000-4000-8000-0000000000a2'
const vite = await startVite(); const browser = await launchBrowser()
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
const maal = {}

function seed() {
  const s = buildSeed(); s.tables.exercise_logs = []
  const squat = s.tables.exercises[0]
  s.tables.exercises = [
    { ...squat, exercise_order: 1 },
    { id: BAENK, session_id: SESSION_ID, name: 'Bænkpres', sets: 3, reps: '5', intensity: 'RPE 7', note: null, exercise_order: 2, recommended_weight: 60 },
  ]
  const i = s.tables.sessions[0].weekday
  s.tables.sessions.push({ id: PAS2, week_id: WEEK_ID, title: 'Dag 0 · Dødløft', session_order: 0, weekday: Math.max(0, i - 1),
    athlete_rating: null, athlete_comment: null })
  s.tables.exercises.push({ id: DOED, session_id: PAS2, name: 'Dødløft', sets: 3, reps: '5', intensity: 'RPE 7', note: null, exercise_order: 1, recommended_weight: 100 })
  return s
}

async function logInd(page) {
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}

// Tryk i siden og mål i siden (performance.now), til betingelsen er sand i DOM'en; -1 hvis ikke inden 20 s.
async function tidTilSynligt(page, klikSel, betingelse, arg) {
  return page.evaluate(({ klikSel, betingelse, arg }) => new Promise(res => {
    const ok = new Function('arg', `return (${betingelse})(arg)`)
    const t0 = performance.now()
    let faerdig = false
    const tjek = () => { if (!faerdig && ok(arg)) { faerdig = true; mo.disconnect(); res(Math.round(performance.now() - t0)) } }
    const mo = new MutationObserver(tjek)
    mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true })
    document.querySelector(klikSel).click()
    tjek()
    setTimeout(() => { if (!faerdig) { faerdig = true; mo.disconnect(); res(-1) } }, 20000)
  }), { klikSel, betingelse: betingelse.toString(), arg })
}
const saetVist = tekst => [...document.querySelectorAll('.set-row > p')].some(p => p.textContent.trim() === tekst)
const raekker = (mock, id) => mock.table('exercise_logs').filter(r => r.exercise_id === id)
const ventPaa = async (fn, ms = 15000) => { const slut = Date.now() + ms; while (Date.now() < slut && !fn()) await new Promise(r => setTimeout(r, 250)); return fn() }

try {
  // Del 1: passet på Hjem.
  {
    const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
    await ctx.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    const page = await ctx.newPage()
    const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
    try {
      await logInd(page)
      await page.getByRole('button', { name: /Start dagens pas/ }).click({ timeout: 25000 })
      await page.getByText('Sæt 1 af 4', { exact: true }).waitFor({ state: 'visible', timeout: 20000 })
      const ms = await tidTilSynligt(page, '[data-alle-saet-klaret]', saetVist, 'Sæt 1 af 3')
      maal.pas = ms
      console.log(`MAAL pas: tryk til squat logget og passet på bænkpres = ${ms} ms`)
      kraev(ms >= 0 && ms < 300, `passet: sættene står logget under 300 ms efter trykket (${ms} ms)`)
      await page.screenshot({ path: join(OUT_DIR, `4391-${mode}-pas-efter-tryk.png`), fullPage: false })
      if (mode === 'efter') {
        const fortryd = page.locator('[data-alle-saet-fortryd]')
        kraev(await fortryd.isVisible(), 'lille Fortryd står')
        const box = await page.evaluate(() => { const r = document.querySelector('[data-alle-saet-fortryd]')?.getBoundingClientRect(); return r && { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top) } })
        kraev(box && box.h > 0 && box.h <= 48 && box.w < 200, `Fortryd er lille (${JSON.stringify(box)})`)
        kraev(!(/Fortryd/.test(await page.locator('form[aria-label="Registrer sæt"] button.approve').textContent())), 'den faste knap er godkend, ikke Fortryd')
        await ventPaa(() => raekker(mock, EXERCISE_ID).length === 4, 8000)
        kraev(raekker(mock, EXERCISE_ID).length === 4, `squat har 4 rækker på serveren (${raekker(mock, EXERCISE_ID).length})`)
        const msF = await tidTilSynligt(page, '[data-alle-saet-fortryd]', saetVist, 'Sæt 1 af 4')
        maal.fortryd = msF
        console.log(`MAAL fortryd: tryk til passet tilbage på squat sæt 1 = ${msF} ms`)
        kraev(msF >= 0 && msF < 300, `fortryd: passet står straks på squat sæt 1 igen (${msF} ms)`)
        await ventPaa(() => raekker(mock, EXERCISE_ID).length === 0)
        kraev(raekker(mock, EXERCISE_ID).length === 0, `fortryd: squat-rækkerne er slettet på serveren (${raekker(mock, EXERCISE_ID).length})`)
        // Fortryd blokerer intet: tryk igen, og log første bænkpres-sæt, mens Fortryd står.
        await page.locator('[data-alle-saet-klaret]').waitFor({ state: 'visible', timeout: 10000 })
        await page.locator('[data-alle-saet-klaret]').tap()
        await page.getByText('Sæt 1 af 3', { exact: true }).waitFor({ state: 'visible', timeout: 2000 })
        kraev(await page.locator('[data-alle-saet-fortryd]').isVisible(), 'Fortryd står, mens næste øvelse er klar')
        await page.locator('form[aria-label="Registrer sæt"] button.approve').tap()
        await page.getByText('Sæt 2 af 3', { exact: true }).waitFor({ state: 'visible', timeout: 5000 })
        kraev(true, 'bænkpres sæt 1 godkendt, mens Fortryd stod')
        await ventPaa(() => raekker(mock, BAENK).length === 1 && raekker(mock, EXERCISE_ID).length === 4)
        kraev(raekker(mock, EXERCISE_ID).length === 4 && raekker(mock, BAENK).length === 1, `squat 4 og bænkpres 1 række (${raekker(mock, EXERCISE_ID).length}, ${raekker(mock, BAENK).length})`)
        await page.waitForTimeout(10500)
        kraev(!(await page.locator('[data-alle-saet-fortryd]').isVisible().catch(() => false)), 'Fortryd er væk efter 10 sekunder')
        // Uden net: bænkpres' resterende sæt klares og fortrydes i køen; intet sendes, når nettet kommer.
        await ctx.setOffline(true)
        await ctx.route(`http://127.0.0.1:${MOCK_PORT}/**`, r => r.abort('internetdisconnected'))
        const msU = await tidTilSynligt(page, '[data-alle-saet-klaret]', () => !!document.querySelector('[data-alle-saet-fortryd]'), null)
        maal.udenNet = msU
        console.log(`MAAL uden net: tryk til logget = ${msU} ms`)
        kraev(msU >= 0 && msU < 300, `uden net: logget under 300 ms (${msU} ms)`)
        await page.waitForTimeout(800)
        await page.locator('[data-alle-saet-fortryd]').tap()
        await page.getByText('Sæt 2 af 3', { exact: true }).waitFor({ state: 'visible', timeout: 3000 })
        kraev(true, 'uden net: fortryd sætter passet tilbage på bænkpres sæt 2')
        await page.screenshot({ path: join(OUT_DIR, `4391-${mode}-uden-net-fortrudt.png`), fullPage: false })
        await ctx.unroute(`http://127.0.0.1:${MOCK_PORT}/**`)
        await ctx.setOffline(false)
        await page.evaluate(() => window.dispatchEvent(new Event('online')))
        await page.waitForTimeout(6000)
        kraev(raekker(mock, BAENK).length === 1, `med net igen: bænkpres har stadig kun 1 række (${raekker(mock, BAENK).length})`)
        // Uden net uden fortryd: sættene sendes præcis én gang.
        await ctx.setOffline(true)
        await ctx.route(`http://127.0.0.1:${MOCK_PORT}/**`, r => r.abort('internetdisconnected'))
        await page.locator('[data-alle-saet-klaret]').waitFor({ state: 'visible', timeout: 10000 })
        await page.locator('[data-alle-saet-klaret]').tap()
        await page.waitForTimeout(11000)
        await ctx.unroute(`http://127.0.0.1:${MOCK_PORT}/**`)
        await ctx.setOffline(false)
        await page.evaluate(() => window.dispatchEvent(new Event('online')))
        await ventPaa(() => raekker(mock, BAENK).length === 3, 40000)
        await page.waitForTimeout(3000)
        kraev(raekker(mock, BAENK).length === 3, `uden net uden fortryd: bænkpres har præcis 3 rækker (${raekker(mock, BAENK).length})`)
      }
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning')
      kraev(sidefejl.length === 0, `ingen sidefejl ${sidefejl.join(' | ')}`)
    } finally { await ctx.close(); await mock.close().catch(() => {}) }
  }
  // Del 2: et tidligere pas i Program.
  {
    const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
    await ctx.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    const page = await ctx.newPage()
    const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
    try {
      await logInd(page)
      await page.getByRole('button', { name: 'Program', exact: true }).first().waitFor({ state: 'visible', timeout: 25000 })
      await page.getByRole('button', { name: 'Program', exact: true }).first().evaluate(el => el.click())
      const doed = page.locator('[data-exercise-heading]').filter({ hasText: /Dødløft/ }).first()
      for (let i = 0; i < 3 && !(await doed.isVisible().catch(() => false)); i++) {
        const lukket = page.locator('button[aria-expanded="false"][aria-label*="Dødløft"], button[aria-expanded="false"][aria-label*="Dag 0"]').first()
        if (await lukket.count()) await lukket.evaluate(el => el.click())
        else await page.getByText('Dag 0 · Dødløft').first().evaluate(el => el.click()).catch(() => {})
        await page.waitForTimeout(800)
      }
      await doed.waitFor({ state: 'visible', timeout: 15000 })
      const knap = page.locator(`[data-alle-saet-klaret="${DOED}"]`)
      await knap.evaluate(el => el.scrollIntoView({ block: 'center' }))
      const gemte = () => document.querySelectorAll('button[aria-label^="Gemt ✓"][aria-label*="Dødløft"]').length
      const ms = await tidTilSynligt(page, `[data-alle-saet-klaret="${DOED}"]`, n => document.querySelectorAll('button[aria-label^="Gemt ✓"][aria-label*="Dødløft"]').length >= n, 3)
      maal.program = ms
      console.log(`MAAL program: tryk til 3 sæt vist som gemt = ${ms} ms`)
      kraev(ms >= 0 && ms < 300, `Program: de 3 sæt står som logget under 300 ms (${ms} ms)`)
      await page.screenshot({ path: join(OUT_DIR, `4391-${mode}-program-efter-tryk.png`), fullPage: false })
      if (mode === 'efter') {
        await ventPaa(() => raekker(mock, DOED).length === 3, 8000)
        kraev(raekker(mock, DOED).length === 3, `Program: dødløft har 3 rækker (${raekker(mock, DOED).length})`)
        const msF = await tidTilSynligt(page, `[data-alle-saet-fortryd="${DOED}"]`, () => document.querySelectorAll('button[aria-label^="Gemt ✓"][aria-label*="Dødløft"]').length === 0, null)
        maal.programFortryd = msF
        console.log(`MAAL program fortryd: tryk til ingen sæt gemt = ${msF} ms`)
        kraev(msF >= 0 && msF < 300, `Program: fortryd viser straks sættene som ikke logget (${msF} ms)`)
        await ventPaa(() => raekker(mock, DOED).length === 0)
        await page.waitForTimeout(2500)
        kraev(raekker(mock, DOED).length === 0, `Program: fortryd slettede rækkerne (${raekker(mock, DOED).length})`)
        kraev(await page.evaluate(gemte) === 0, 'Program: sættene står stadig som ikke logget efter genhentning')
        await page.screenshot({ path: join(OUT_DIR, `4391-${mode}-program-fortrudt.png`), fullPage: false })
      }
      kraev(sidefejl.length === 0, `ingen sidefejl ${sidefejl.join(' | ')}`)
    } finally { await ctx.close(); await mock.close().catch(() => {}) }
  }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
console.log('MAAL-JSON', JSON.stringify(maal))
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log(`OK: alle sæt straks 4391 (${mode})`)
