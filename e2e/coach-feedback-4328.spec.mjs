// ORDRE 4328 (Marc 12. dec.: "coach- og feedbacksiden udvikles"): coachens feedback på et pas ses af atleten på Hjem.
// Coachen skriver en kort feedback på atletens seneste pas i Log; atleten ser den ét sted på Hjem med passets dato,
// og et tryk åbner passet i Program; coachen ser derefter "Læst" (messages.read_at) i Log. Før 4328 havde Log intet felt.
// Opdigtede data (Testatlet fra fixtures). Mock, Chromium, 390x844. Hvert trin OK/FEJL.
// Kør: E2E_VITE_PORT=5428 E2E_MOCK_PORT=8428 VITE_SUPABASE_URL=http://127.0.0.1:8428 node e2e/coach-feedback-4328.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5428'
process.env.E2E_MOCK_PORT ||= '8428'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { ATHLETE_ID, ATHLETE_USER, COACH_USER, buildSeed } = await import('./fixtures.mjs')
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')

const BILLEDER = process.argv[2] || null
const FEEDBACK = 'Flot dybde i squat. Hold samme kg næste gang.'
const seed = buildSeed({ withLogs: true })
const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const billede = async (page, navn) => { if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/${navn}.png` }) }
const feedback = () => mock.table('messages').filter(m => m.sender_role === 'coach' && String(m.content).includes(FEEDBACK))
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
  // 1. Coachen skriver feedback på det seneste pas i Log.
  {
    const { ctx, page, sidefejl } = await login(COACH_USER)
    try {
      await coachLog(page)
      const felt = page.locator('[data-coach-pas-feedback]').first()
      const findes = await felt.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false)
      kraev(findes, 'coach: Log har "Feedback på passet" ved passet')
      if (findes) {
        await felt.locator('[data-coach-pas-feedback-aabn]').click()
        await felt.locator('textarea').fill(FEEDBACK)
        await billede(page, '1-coach-log-feedback-390')
        await felt.locator('[data-coach-pas-feedback-send]').click()
        await ventPaa(page, async () => feedback().length > 0)
        await page.waitForTimeout(1000)
      }
      kraev(feedback().length === 1 && feedback()[0].athlete_id === ATHLETE_ID, `coach: feedbacken er gemt som én coachbesked (${feedback().length})`)
      kraev(feedback().every(m => !m.read_at), 'coach: feedbacken er ulæst for atleten')
      const raekke = page.locator('[data-coach-pas-feedback-laest]').first()
      kraev(await raekke.waitFor({ timeout: 8000 }).then(() => true, () => false) && /Ikke læst endnu/.test(await raekke.innerText()), 'coach: Log viser "Ikke læst endnu"')
      kraev(sidefejl.length === 0, `coach: ingen sidefejl ${sidefejl.join('; ')}`)
    } finally { await ctx.close() }
  }

  // 2. Atleten ser feedbacken ét sted på Hjem med passets dato; tryk åbner passet.
  {
    const { ctx, page, sidefejl } = await login(ATHLETE_USER)
    try {
      await page.locator('[data-entropi2-home-session]').first().waitFor({ timeout: 25000 })
      const kort = page.locator('button[data-pas-feedback]').filter({ visible: true }).first()
      const ses = await kort.waitFor({ state: 'visible', timeout: 20000 }).then(() => true, () => false)
      await page.waitForTimeout(1000)
      const tekst = ses ? flad(await kort.innerText()) : ''
      const dato = seed.tables.exercise_logs[0].logged_at.slice(0, 10)
      const [y, m, d] = dato.split('-').map(Number)
      const mdr = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'][m - 1]
      await billede(page, '2-atlet-hjem-feedback-390')
      kraev(ses && tekst.includes(FEEDBACK), `atlet: Hjem viser coachens feedback (${tekst})`)
      kraev(tekst.includes(`${d}. ${mdr} ${y}`), `atlet: kortet viser passets dato ${d}. ${mdr} ${y}`)
      const hjem = flad(await page.locator('[data-entropi2-home]').first().innerText().catch(() => ''))
      const gange = hjem.split(FEEDBACK).length - 1
      kraev(gange === 1, `atlet: feedbacken står ét sted på Hjem (${gange})`)
      const boks = ses ? await kort.boundingBox() : null
      kraev(!!boks && boks.x >= 0 && boks.x + boks.width <= 390, 'atlet: kortet står inden for 390 px')
      if (ses) await kort.click()
      const pas = page.getByText(/Dag 1 — Squat/).filter({ visible: true }).first()
      const vist = ses && await pas.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false)
      const hjemVaek = ses && await page.locator('[data-entropi2-home]').filter({ visible: true }).count() === 0
      kraev(vist && hjemVaek, 'atlet: tryk åbner passet (Hjem forlades, Dag 1 — Squat står i Program)')
      await ventPaa(page, async () => feedback().every(m => !!m.read_at), 10000)
      kraev(feedback().length === 1 && feedback().every(m => !!m.read_at), 'atlet: feedbacken er markeret læst (read_at)')
      kraev(sidefejl.length === 0, `atlet: ingen sidefejl ${sidefejl.join('; ')}`)
    } finally { await ctx.close() }
  }

  // 3. Coachen ser "Læst" i Log.
  {
    const { ctx, page, sidefejl } = await login(COACH_USER)
    try {
      await coachLog(page)
      const laest = page.locator('[data-coach-pas-feedback-laest="ja"]').first()
      const ok = await laest.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false)
      if (ok) await laest.scrollIntoViewIfNeeded()
      await billede(page, '3-coach-log-laest-390')
      kraev(ok && /Læst/.test(await laest.innerText()), 'coach: Log viser "Læst" ved feedbacken')
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'coach: ingen sidelæns rulning i Log')
      kraev(sidefejl.length === 0, `coach: ingen sidefejl ${sidefejl.join('; ')}`)
    } finally { await ctx.close() }
  }
} catch (error) {
  console.error(error); fejl++
} finally {
  await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close?.()
}
console.log(fejl ? `coach-feedback-4328: ${fejl} FEJL` : 'coach-feedback-4328: PASS')
process.exitCode = fejl ? 1 : 0
