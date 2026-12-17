// ORDRE 4347 (Marc 15. dec. 21:20: "notifikationer fungere ikke som de skal og kan ikke fjerne dem"): "Se ved passet" på et svar
// til et pas, der ikke er i de hentede logs (fx ældre end vinduet), lander i Log med teksten "Passet findes ikke længere",
// og målet står ikke til næste visning af Log. Opdigtede data (Testatlet fra fixtures). Mock, Chromium, 390x844. Hvert trin OK/FEJL.
// Kør: E2E_VITE_PORT=5447 E2E_MOCK_PORT=8447 VITE_SUPABASE_URL=http://127.0.0.1:8447 node e2e/se-ved-passet-4347.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5447'
process.env.E2E_MOCK_PORT ||= '8447'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { ATHLETE_ID, COACH_USER, buildSeed } = await import('./fixtures.mjs')
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')
const { pasFeedbackIndhold } = await import('../src/entropi2/home/pasFeedback4328.mjs')
const { feedbackSvarIndhold } = await import('../src/entropi2/home/feedbackSvar4335.mjs')

const BILLEDER = process.argv[2] || null
// Et pas langt før de hentede logs: feedback og svar findes, passet er ikke i Log.
const GAMMELT = { dato: '2025-03-04', titel: 'Dag 3 — Gammelt pas' }
const SVAR = 'Det gamle pas gik fint, tak.'
const seed = buildSeed({ withLogs: true })
const for2t = new Date(Date.now() - 2 * 3600e3).toISOString(), for1t = new Date(Date.now() - 3600e3).toISOString()
seed.tables.messages.push(
  { id: 'cccccccc-4347-4347-8347-000000000001', athlete_id: ATHLETE_ID, sender_role: 'coach', category: 'besked', read_at: for1t, read_by_coach: true,
    content: pasFeedbackIndhold({ ...GAMMELT, tekst: 'God fart i det gamle pas.' }), created_at: for2t },
  { id: 'cccccccc-4347-4347-8347-000000000002', athlete_id: ATHLETE_ID, sender_role: 'athlete', category: 'besked', read_at: null, read_by_coach: false,
    content: feedbackSvarIndhold({ ...GAMMELT, tekst: SVAR }), created_at: for1t },
)
const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const billede = async (page, navn) => { if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/${navn}.png` }) }
const flad = t => String(t || '').replace(/\s+/g, ' ').trim()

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
async function tilIndbakke(page) {
  await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 30000 })
  await page.waitForTimeout(1500)
  const nav = page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last()
  await nav.getByRole('button', { name: /Indbakke|Briefing/i }).first().click()
  await page.locator('h1', { hasText: 'Indbakke' }).waitFor({ state: 'visible', timeout: 20000 })
  await page.waitForTimeout(1500)
}
const indbakke = page => page.locator('section[aria-label="Ulæste beskeder og indsendelser"]')
const mangler = page => page.locator('[data-coach-pas-maal-mangler]').filter({ visible: true })

try {
  const { ctx, page, sidefejl } = await login(COACH_USER)
  try {
    await tilIndbakke(page)
    const raekke = indbakke(page).locator('li').filter({ hasText: SVAR }).first()
    const ses = await raekke.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false)
    kraev(ses, 'coach: Indbakke har en række med svaret til det gamle pas')
    if (ses) await raekke.locator('button[data-coach-action]').first().click()
    const tilPas = page.locator('[data-coach-svar-til-pas]').filter({ visible: true }).first()
    const harTilPas = await tilPas.waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false)
    kraev(harTilPas, 'coach: den åbnede række har "Se ved passet"')
    if (harTilPas) await tilPas.click()

    // Log er åben, passet er ikke hentet: en kort tekst siger det, i stedet for at intet sker.
    await page.locator('div:text-is("Squat")').first().waitFor({ state: 'visible', timeout: 20000 }).catch(() => {})
    const tekst = await mangler(page).first().waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false)
    kraev(tekst && flad(await mangler(page).first().innerText()) === 'Passet findes ikke længere', 'coach: Log siger "Passet findes ikke længere"')
    const iSkaerm = tekst && await mangler(page).first().evaluate(el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight })
    kraev(!!iSkaerm, 'coach: teksten står på skærmen uden rulning')
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'coach Log: ingen sidelæns rulning')
    await billede(page, 'se-ved-passet-390')

    // Målet er glemt: næste visning af Log (uden "Se ved passet") viser ikke teksten.
    await page.goto(APP_URL, { timeout: 90000 })
    const atlet = page.getByRole('button', { name: /Åbn programmet for Testatlet/ })
    await atlet.waitFor({ state: 'visible', timeout: 30000 }); await atlet.click()
    await page.waitForTimeout(2000)
    await page.locator('button[aria-expanded]').filter({ hasText: '▾' }).first().click()
    await page.getByRole('button', { name: /Log$/ }).click()
    const log = await page.locator('div:text-is("Squat")').first().waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false)
    await page.waitForTimeout(1500)
    kraev(log, 'coach: Log åbnes igen fra atletens side')
    kraev(log && await mangler(page).count() === 0, 'coach: målet er nulstillet, teksten står ikke ved næste visning')
    kraev(sidefejl.length === 0, `coach: ingen sidefejl ${sidefejl.join('; ')}`)
  } finally { await ctx.close() }
} catch (error) {
  console.error(error); fejl++
} finally {
  await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close?.()
}
console.log(fejl ? `se-ved-passet-4347: ${fejl} FEJL` : 'se-ved-passet-4347: PASS')
process.exitCode = fejl ? 1 : 0
