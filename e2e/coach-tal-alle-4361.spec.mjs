// ORDRE 4361 (Marc 15. dec.: "notifikationer fungere ikke som de skal og kan ikke fjerne dem ... det irritere mig når jeg kan se tallet i appen"):
// alle kilder til coachens tal på én gang, på to enheder (A og B = to browserkontekster med hver sin localStorage, samme coach).
// Fire opdigtede atleter, én kilde hver: Prøveatlet B en ulæst besked, Prøveatlet C et svar på feedback, Prøveatlet D en ny video,
// Testatlet mangler en kostuge (sidste kostuge sluttede i søndags). Kostugen er en ugeopgave i Ugen · Mangler ny uge, ikke en notifikation:
// den tæller ikke i tallet og kan ikke fjernes med ×; den forsvinder, når kostugen sendes (4242, 4357). Tallet er derfor 3 med fire kilder.
// På A fjernes hver notifikation ad sin vej (× på beskeden, Se ved passet på svaret, × på videoen); Indbakke, faneblad og appikon
// er ens hele vejen og falder med 1. Begge enheder genindlæses og viser 0, 0, 0, mens kostugen stadig står i Mangler ny uge.
// Mock, Chromium, 390x844. Hvert trin OK/FEJL.
// Kør: node e2e/coach-tal-alle-4361.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5461'
process.env.E2E_MOCK_PORT ||= '8461'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { ATHLETE_ID, COACH_USER, buildSeed } = await import('./fixtures.mjs')
const { sendUge, plus } = await import('./kost-testuge-4229.seed.mjs')
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')
const { pasFeedbackIndhold } = await import('../src/entropi2/home/pasFeedback4328.mjs')
const { feedbackSvarIndhold } = await import('../src/entropi2/home/feedbackSvar4335.mjs')

const BILLEDER = process.argv[2] || null
const id = n => `dddddddd-4361-4361-8361-${String(n).padStart(12, '0')}`
const B = id(1), C = id(2), D = id(3), VIDEO = id(0xa1)
const PAS = { dato: '2025-03-04', titel: 'Dag 3 — Gammelt pas' }
const BESKED_B = 'Prøveatlet B skriver: kan vi flytte fredag?'
const SVAR_C = 'Prøveatlet C svarer: tak for rettelsen.'
// Mandag i denne uge (UTC); kostugen gik fra mandag sidste uge til søndag i går eller tidligere.
const idag = new Date(), ugedag = (idag.getUTCDay() + 6) % 7
const denneMandag = plus(idag.toISOString().slice(0, 10), -ugedag)

const seed = buildSeed({ withLogs: true }), t = seed.tables
const base = t.athletes.find(a => a.id === ATHLETE_ID)
for (const [x, name] of [[B, 'Prøveatlet B'], [C, 'Prøveatlet C'], [D, 'Prøveatlet D']]) t.athletes.push({ ...base, id: x, user_id: null, name, email: null })
for (const name of ['kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen', 'meal_logs', 'weight_logs']) t[name] = []
sendUge(t, plus(denneMandag, -7), 61)
const for3t = new Date(Date.now() - 3 * 3600e3).toISOString(), for2t = new Date(Date.now() - 2 * 3600e3).toISOString(), for1t = new Date(Date.now() - 3600e3).toISOString()
const besked = (n, athlete_id, sender_role, content, created_at) => ({ id: id(0x100 + n), athlete_id, sender_role, category: 'besked',
  read_at: sender_role === 'coach' ? for1t : null, read_by_coach: sender_role === 'coach', content, created_at })
t.messages.push(
  besked(1, B, 'athlete', BESKED_B, for2t),
  besked(2, C, 'coach', pasFeedbackIndhold({ ...PAS, tekst: 'Flot pas.' }), for3t),
  besked(3, C, 'athlete', feedbackSvarIndhold({ ...PAS, tekst: SVAR_C }), for2t),
)
t.video_analyses ||= []
t.video_analyses.push({ id: VIDEO, athlete_id: D, athlete_name: 'Prøveatlet D', source_mode: 'athlete_submission', status: 'draft',
  schema_version: 3, schema_v: 3, lift: 'squat', created_at: for1t })
// Coachens push er slået til, så appikonets tal følger indbakken (4242).
t.coach_push_v1 = [{ coach_id: COACH_USER.id, aktiv: true, video: true, besked: true, checkin_smerte: true, smerte_graense: 5, stille_fra: null, stille_til: null }]
t.coach_push_enheder_v1 = []
const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const billede = async (page, navn) => { if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/${navn}.png` }) }
const flad = s => String(s || '').replace(/\s+/g, ' ').trim()
const rk = n => mock.table('messages').find(m => m.id === id(0x100 + n))

let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }

async function enhed() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  await ctx.addInitScript(() => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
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
const navTal = page => page.evaluate(() => {
  const knapper = [...document.querySelectorAll('nav button')].filter(b => b.offsetParent && /indbakke|briefing/i.test(b.textContent))
  const tal = knapper.flatMap(b => [...b.querySelectorAll('span')].map(s => s.textContent.trim())).filter(x => /^\d+$/.test(x)).map(Number)
  return tal.length ? Math.max(...tal) : 0
})
// Appikonets tal efter sidste kald fra appen. Strengt: ikonet på telefonen overlever en genindlæsning, så 0 kræver,
// at appen selv rydder det (clearAppBadge); null (intet kald) er ikke 0.
const ikonTal = page => page.evaluate(() => window.__ikontal)
async function tilFane(page, navn) {
  const nav = page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last()
  await nav.getByRole('button', { name: navn }).first().click()
  await page.waitForTimeout(1500)
}
const tilIndbakke = async page => { await tilFane(page, /Indbakke|Briefing/i); await page.locator('h1', { hasText: 'Indbakke' }).waitFor({ state: 'visible', timeout: 20000 }); await page.waitForTimeout(1000) }
const indbakke = page => page.locator('section[aria-label="Ulæste beskeder og indsendelser"]')
// Indbakkens tal: hver opgave har én åbn-knap; "N opgaver i alt" skal sige det samme.
async function indbakkeTal(page) {
  const sek = indbakke(page)
  if (!await sek.count()) return { knapper: 0, iAlt: 0, tekst: '' }
  const tekst = flad(await sek.innerText())
  const knapper = await sek.locator('[data-coach-action]').evaluateAll(el => new Set(el.map(e => e.getAttribute('data-coach-action'))).size)
  const m = tekst.match(/(\d+) opgaver? i alt/)
  return { knapper, iAlt: m ? Number(m[1]) : (/Intet venter på dig/.test(tekst) ? 0 : (knapper === 1 ? 1 : NaN)), tekst }
}
async function maal(navn, page, trin, forventet) {
  await page.waitForTimeout(1500)
  const fane = await navTal(page), ikon = await ikonTal(page), side = await indbakkeTal(page)
  console.log(`MAAL ${navn} ${trin}: indbakke ${side.knapper}/${side.iAlt}, faneblad ${fane}, ikon ${ikon} | ${side.tekst.slice(0, 200)}`)
  kraev(side.knapper === forventet && side.iAlt === forventet, `${navn} ${trin}: Indbakke viser ${forventet} (${side.knapper} knapper, ${side.iAlt} i alt)`)
  kraev(fane === forventet, `${navn} ${trin}: fanebladet viser ${forventet} (${fane})`)
  kraev(ikon === forventet, `${navn} ${trin}: appikonet viser ${forventet} (${ikon})`)
  return [side.iAlt, fane, ikon]
}
// Forsidens Ugen · Mangler ny uge: står Testatletens kostuge der?
async function kostugeMangler(page) {
  await tilFane(page, /Forside|Hjem|I dag/i)
  const fold = page.locator('details[data-coach-fold="ugen"]').first()
  if (!await fold.waitFor({ state: 'attached', timeout: 20000 }).then(() => true, () => false)) return false
  await page.waitForTimeout(1500)
  if (!(await fold.evaluate(d => d.open))) await fold.locator('summary').first().click()
  return (await page.locator(`main [data-coach-action="kostuge-${ATHLETE_ID}"]`).count()) > 0
}
async function genindlaes(page) {
  await page.reload({ timeout: 90000 })
  await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 30000 })
  await page.waitForTimeout(3000)
}
const raekke = (page, navn) => indbakke(page).locator('li').filter({ hasText: navn }).first()
async function kryds(page, navn, hvad) {
  const x = raekke(page, navn).locator('[data-coach-fjern]').first()
  const har = await x.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false)
  kraev(har, `A: ${hvad} har ×`)
  if (har) await x.click()
  await page.waitForTimeout(9500) // Fortryd-vinduet (8 s) udløber
}
const tal = []

try {
  const A = await enhed(), Bx = await enhed()
  try {
    // 1. Start: alle fire kilder; tallet er 3 overalt på begge enheder, og kostugen står i Mangler ny uge.
    for (const [navn, e] of [['A', A], ['B', Bx]]) {
      kraev(await kostugeMangler(e.page), `${navn} start: Testatlet står med Mangler ny kostuge`)
      await tilIndbakke(e.page)
      tal.push([`${navn} start`, await maal(navn, e.page, 'start', 3)])
    }
    await billede(A.page, '1-coach-tal-alle-start-390')

    // 2. × på Prøveatlet B's besked.
    await tilIndbakke(A.page)
    await kryds(A.page, 'Prøveatlet B', 'beskeden')
    tal.push(['A efter × besked', await maal('A', A.page, 'efter × besked', 2)])

    // 3. Se ved passet på Prøveatlet C's svar.
    const rC = raekke(A.page, 'Prøveatlet C')
    const svarKnap = rC.locator('[data-coach-action]').filter({ hasText: /besked|svar/i }).first()
    await (await svarKnap.count() ? svarKnap : rC.locator('[data-coach-action]').first()).click()
    const tilPas = A.page.locator('[data-coach-svar-til-pas]').filter({ visible: true }).first()
    const harTilPas = await tilPas.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false)
    kraev(harTilPas, 'A: Se ved passet står ved Prøveatlet C\'s svar')
    if (harTilPas) await tilPas.click()
    await A.page.waitForTimeout(3000)
    await tilIndbakke(A.page)
    tal.push(['A efter Se ved passet', await maal('A', A.page, 'efter Se ved passet', 1)])

    // 4. × på Prøveatlet D's video.
    await kryds(A.page, 'Prøveatlet D', 'videoen')
    tal.push(['A efter × video', await maal('A', A.page, 'efter × video', 0)])

    // Databasen: alt er gemt, ikke kun på enheden.
    kraev(rk(1)?.read_by_coach === true, `databasen: B's besked har read_by_coach (${rk(1)?.read_by_coach})`)
    kraev(rk(3)?.read_by_coach === true, `databasen: C's svar har read_by_coach (${rk(3)?.read_by_coach})`)
    const v = mock.table('video_analyses').find(r => r.id === VIDEO)
    kraev(Boolean(v?.coach_dismissed_at), `databasen: videoen har coach_dismissed_at (${v?.coach_dismissed_at ?? 'tom'})`)

    // 5. Begge enheder genindlæses: 0, 0, 0, og kostugen står stadig i Mangler ny uge.
    for (const [navn, e] of [['A', A], ['B', Bx]]) {
      await genindlaes(e.page)
      kraev(await kostugeMangler(e.page), `${navn} genindlæst: kostugen står stadig i Mangler ny uge (den sendes, ikke fjernes)`)
      await tilIndbakke(e.page)
      tal.push([`${navn} genindlæst`, await maal(navn, e.page, 'genindlæst', 0)])
      kraev(/Intet venter på dig/.test(flad(await e.page.locator('main[data-entropi2-coach]').innerText())), `${navn} genindlæst: Indbakke siger "Intet venter på dig lige nu."`)
    }
    await billede(Bx.page, '2-coach-tal-alle-b-genindlaest-390')
    kraev(await Bx.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning ved 390 px')
    kraev(A.sidefejl.length + Bx.sidefejl.length === 0, `ingen sidefejl ${[...A.sidefejl, ...Bx.sidefejl].join('; ')}`)
  } finally { await A.ctx.close(); await Bx.ctx.close() }
} catch (error) {
  console.error(error); fejl++
} finally {
  await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close?.()
}
console.log('TAL', JSON.stringify(tal))
console.log(fejl ? `coach-tal-alle-4361: ${fejl} FEJL` : 'coach-tal-alle-4361: PASS')
process.exitCode = fejl ? 1 : 0
