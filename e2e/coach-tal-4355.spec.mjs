// ORDRE 4355 (Marc 15. dec.: "notifikationer fungere ikke som de skal og kan ikke fjerne dem ... det irritere mig når jeg kan se tallet i appen"):
// tallet coachen ser (appikon, bundmenuens faneblad og forsiden) er altid lig det, der står i Indbakke (feedbacksiden), og det når 0.
// To opdigtede atleter: Testatlet har et ulæst svar på feedback og en ny video, Prøveatlet B har et ulæst svar. Tallet skal være 3.
// Hver ting håndteres for sig ad hver vej (åbn, Se ved passet, ×), og tallet falder med 1 hver gang og står på 0 efter genindlæsning.
// Mock, Chromium, 390x844. Hvert trin OK/FEJL.
// Kør: node e2e/coach-tal-4355.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5455'
process.env.E2E_MOCK_PORT ||= '8455'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { ATHLETE_ID, COACH_USER, buildSeed } = await import('./fixtures.mjs')
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')
const { pasFeedbackIndhold } = await import('../src/entropi2/home/pasFeedback4328.mjs')
const { feedbackSvarIndhold } = await import('../src/entropi2/home/feedbackSvar4335.mjs')

const BILLEDER = process.argv[2] || null
const B_ID = 'dddddddd-4355-4355-8355-000000000001'
const VIDEO = 'dddddddd-4355-4355-8355-0000000000a1'
const PAS = { dato: '2025-03-04', titel: 'Dag 3 — Gammelt pas' }
const SVAR_A = 'Testatletens svar: knæet holdt fint.'
const SVAR_B = 'Prøveatlet B svarer: tak for rettelsen.'
const seed = buildSeed({ withLogs: true })
seed.tables.athletes.push({ ...seed.tables.athletes[0], id: B_ID, user_id: null, name: 'Prøveatlet B', email: 'b@e2e.test' })
const for3t = new Date(Date.now() - 3 * 3600e3).toISOString(), for2t = new Date(Date.now() - 2 * 3600e3).toISOString(), for1t = new Date(Date.now() - 3600e3).toISOString()
const besked = (n, athlete_id, sender_role, content, created_at) => ({ id: `dddddddd-4355-4355-8355-00000000010${n}`, athlete_id, sender_role, category: 'besked',
  read_at: sender_role === 'coach' ? for1t : null, read_by_coach: sender_role === 'coach', content, created_at })
seed.tables.messages.push(
  besked(1, ATHLETE_ID, 'coach', pasFeedbackIndhold({ ...PAS, tekst: 'God dybde.' }), for3t),
  besked(2, ATHLETE_ID, 'athlete', feedbackSvarIndhold({ ...PAS, tekst: SVAR_A }), for2t),
  besked(3, B_ID, 'coach', pasFeedbackIndhold({ ...PAS, tekst: 'Flot pas.' }), for3t),
  besked(4, B_ID, 'athlete', feedbackSvarIndhold({ ...PAS, tekst: SVAR_B }), for2t),
)
seed.tables.video_analyses ||= []
seed.tables.video_analyses.push({ id: VIDEO, athlete_id: ATHLETE_ID, athlete_name: 'Testatlet', source_mode: 'athlete_submission', status: 'draft',
  schema_version: 3, schema_v: 3, lift: 'squat', created_at: for1t })
// Coachens push er slået til, så appikonets tal følger indbakken (4242); uden push sætter appen intet tal på ikonet.
seed.tables.coach_push_v1 = [{ coach_id: COACH_USER.id, aktiv: true, video: true, besked: true, checkin_smerte: true, smerte_graense: 5, stille_fra: null, stille_til: null }]
seed.tables.coach_push_enheder_v1 = []
const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const billede = async (page, navn) => { if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/${navn}.png` }) }
const flad = t => String(t || '').replace(/\s+/g, ' ').trim()
const besked2 = n => mock.table('messages').find(m => m.id === `dddddddd-4355-4355-8355-00000000010${n}`)

let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }

async function login() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  await ctx.addInitScript(() => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    // Appikonets tal: den seneste værdi, appen gav navigator.setAppBadge (0 ved clearAppBadge).
    window.__ikontal = null
    navigator.setAppBadge = async n => { window.__ikontal = Number(n) || 0 }
    navigator.clearAppBadge = async () => { window.__ikontal = 0 }
  })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(COACH_USER.email); await page.locator('#athlete-auth-password').fill(COACH_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 30000 })
  await page.waitForTimeout(2500)
  return { ctx, page, sidefejl }
}
// Bundmenuens faneblad (som i 4242, 4339 og 4342). 0, når der ikke står et tal.
const navTal = page => page.evaluate(() => {
  const knapper = [...document.querySelectorAll('nav button')].filter(b => b.offsetParent && /indbakke|briefing/i.test(b.textContent))
  const tal = knapper.flatMap(b => [...b.querySelectorAll('span')].map(s => s.textContent.trim())).filter(t => /^\d+$/.test(t)).map(Number)
  return tal.length ? Math.max(...tal) : 0
})
const ikonTal = page => page.evaluate(() => window.__ikontal)
async function tilFane(page, navn) {
  const nav = page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last()
  await nav.getByRole('button', { name: navn }).first().click()
  await page.waitForTimeout(1500)
}
const tilIndbakke = async page => { await tilFane(page, /Indbakke|Briefing/i); await page.locator('h1', { hasText: 'Indbakke' }).waitFor({ state: 'visible', timeout: 20000 }); await page.waitForTimeout(1000) }
const indbakke = page => page.locator('section[aria-label="Ulæste beskeder og indsendelser"]')
// Feedbacksidens ting: hver opgave har én åbn-knap (rækken eller "andre"-knappen). "N opgaver i alt" skal sige det samme.
async function sidensTing(page) {
  const sek = indbakke(page)
  if (!await sek.count()) return { knapper: 0, iAlt: 0, tekst: '' }
  const tekst = flad(await sek.innerText())
  const knapper = await sek.locator('[data-coach-action]').evaluateAll(el => new Set(el.map(e => e.getAttribute('data-coach-action'))).size)
  const m = tekst.match(/(\d+) opgaver? i alt/)
  return { knapper, iAlt: m ? Number(m[1]) : (/Intet venter på dig/.test(tekst) ? 0 : (knapper === 1 ? 1 : NaN)), tekst }
}
// Forsidens ting: hver besked- og videoopgave står én gang, enten som række i Kræver dig i dag eller i overblikket.
async function forsidensTing(page) {
  await tilFane(page, /Forside|Hjem|I dag/i)
  return page.evaluate(() => {
    const noegler = new Set()
    for (const el of document.querySelectorAll('main [data-coach-action], main [data-coach-venter-punkt]')) {
      const k = el.getAttribute('data-coach-action') || el.getAttribute('data-coach-venter-punkt')
      if (/^(message|video|msg|besked|teknik)|:(besked|teknik|video)|video/i.test(k)) noegler.add(k)
    }
    return { antal: noegler.size, noegler: [...noegler] }
  })
}
async function maal(page, trin, forventet) {
  await page.waitForTimeout(1500)
  const fane = await navTal(page), ikon = await ikonTal(page)
  const side = await sidensTing(page)
  console.log(`MAAL ${trin}: faneblad ${fane}, ikon ${ikon}, side ${side.knapper} knapper / ${side.iAlt} i alt | ${side.tekst.slice(0, 220)}`)
  kraev(fane === forventet, `${trin}: fanebladet viser ${forventet} (${fane})`)
  kraev(ikon === forventet, `${trin}: appikonet viser ${forventet} (${ikon})`)
  kraev(side.knapper === forventet && side.iAlt === forventet, `${trin}: feedbacksiden viser præcis ${forventet} ting (${side.knapper} knapper, ${side.iAlt} i alt)`)
  return { fane, ikon, side: side.knapper }
}
const tal = []

try {
  const { ctx, page, sidefejl } = await login()
  try {
    // 1. Start: 3 overalt.
    const forside = await forsidensTing(page)
    console.log('MAAL forside:', JSON.stringify(forside))
    kraev(forside.antal === 3, `start: forsiden viser 3 opgaver (${forside.antal})`)
    await tilIndbakke(page)
    tal.push(['start', await maal(page, 'start', 3)])
    await billede(page, '1-coach-tal-3-390')

    // 2. Åbn: Prøveatlet B's svar åbnes og samtalen læses.
    const rB = indbakke(page).locator('li').filter({ hasText: 'Prøveatlet B' }).first()
    await rB.locator('[data-coach-action]').first().click()
    const aabn = page.locator('[data-coach-indbakke-aabn]').filter({ visible: true }).first()
    await aabn.waitFor({ state: 'visible', timeout: 10000 }); await aabn.click()
    await page.getByText(SVAR_B).first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {})
    await page.waitForTimeout(2500)
    kraev(besked2(4).read_by_coach === true, `åbn: B's svar har read_by_coach (${besked2(4).read_by_coach})`)
    await tilIndbakke(page)
    tal.push(['efter åbn', await maal(page, 'efter åbn', 2)])

    // 3. Se ved passet: Testatletens svar.
    const rA = indbakke(page).locator('li').filter({ hasText: 'Testatlet' }).first()
    const svarKnap = rA.locator('[data-coach-action]').filter({ hasText: /besked|svar/i }).first()
    await (await svarKnap.count() ? svarKnap : rA.locator('[data-coach-action]').first()).click()
    const tilPas = page.locator('[data-coach-svar-til-pas]').filter({ visible: true }).first()
    const harTilPas = await tilPas.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false)
    kraev(harTilPas, 'Se ved passet: knappen står ved Testatletens svar')
    if (harTilPas) await tilPas.click()
    await page.waitForTimeout(3000)
    kraev(besked2(2).read_by_coach === true, `Se ved passet: Testatletens svar har read_by_coach (${besked2(2).read_by_coach})`)
    await tilIndbakke(page)
    tal.push(['efter Se ved passet', await maal(page, 'efter Se ved passet', 1)])
    await billede(page, '2-coach-tal-1-390')

    // 4. ×: videoen.
    const kryds = indbakke(page).locator('li').filter({ hasText: 'Testatlet' }).locator('[data-coach-fjern]').first()
    const harKryds = await kryds.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false)
    kraev(harKryds, '×: videorækken har ×')
    if (harKryds) await kryds.click()
    await page.waitForTimeout(9500) // Fortryd-vinduet (8 s) udløber
    tal.push(['efter ×', await maal(page, 'efter ×', 0)])

    // 5. Genindlæsning: stadig 0.
    await page.reload({ timeout: 90000 })
    await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 30000 })
    await page.waitForTimeout(3000)
    const forside0 = await forsidensTing(page)
    kraev(forside0.antal === 0, `genindlæst: forsiden viser 0 opgaver (${forside0.antal})`)
    await tilIndbakke(page)
    tal.push(['genindlæst', await maal(page, 'genindlæst', 0)])
    kraev(/Intet venter på dig/.test(flad(await page.locator('main[data-entropi2-coach]').innerText())), 'genindlæst: Indbakke siger "Intet venter på dig lige nu."')
    await billede(page, '3-coach-tal-0-genindlaest-390')
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning ved 390 px')
    kraev(sidefejl.length === 0, `ingen sidefejl ${sidefejl.join('; ')}`)
  } finally { await ctx.close() }
} catch (error) {
  console.error(error); fejl++
} finally {
  await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close?.()
}
console.log('TAL', JSON.stringify(tal))
console.log(fejl ? `coach-tal-4355: ${fejl} FEJL` : 'coach-tal-4355: PASS')
process.exitCode = fejl ? 1 : 0
