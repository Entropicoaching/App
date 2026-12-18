// ORDRE 4413: fremgangsrapporten kender atletens fase (kostplanens goal). En atlet med en godkendt kostplan i
// vedligehold og stabil vægt hele sidste måned får "Vægten holdt stabil i vedligehold" som højdepunkt, både hos
// coachen og hos atleten efter afsendelse. Uden kostplan (E2E_HIDE_TABLES=kostplan_v1_versions eller ingen plan)
// vises intet nyt og intet fejler. Mock, opdigtet data, 390 px.
// Kør: E2E_VITE_PORT=5413 E2E_MOCK_PORT=8413 VITE_SUPABASE_URL=http://127.0.0.1:8413 node e2e/fremgangsrapport-fase-4413.spec.mjs
// E2E_SKAERM_DIR=<mappe> gemmer skærmbillederne der i stedet for outputs/_seneste/e2e.
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ATHLETE_ID, ATHLETE_USER, COACH_USER, buildSeed, kostPakkeTilAtlet } from './fixtures.mjs'
import { dagSnapshot } from './kost-fable-4001.seed.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const DIR = process.env.E2E_SKAERM_DIR || OUT_DIR
mkdirSync(DIR, { recursive: true })
const SKJULT = (process.env.E2E_HIDE_TABLES || '').includes('kostplan_v1_versions')

let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
const idag = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
const [Y, M] = idag.split('-').map(Number)
const fm = M === 1 ? { y: Y - 1, m: 12 } : { y: Y, m: M - 1 }
const ffm = fm.m === 1 ? { y: fm.y - 1, m: 12 } : { y: fm.y, m: fm.m - 1 }
const d = (mm, dag) => `${mm.y}-${String(mm.m).padStart(2, '0')}-${String(dag).padStart(2, '0')}`
// Måltiderne lånes fra skillens opdigtede uge (som 4001); kun fasen er sat til vedligehold.
const UGE = JSON.parse(readFileSync(new URL('../src/entropi2/kostplan/skillKaede3948.fixture-a.json', import.meta.url), 'utf8'))
const STABIL = 'Vægten holdt stabil i vedligehold'
const KOMMENTAR = 'Fin måned i vedligehold. Vægten lå stille, og træningen kørte.'

function seed({ medPlan }) {
  const s = buildSeed()
  kostPakkeTilAtlet(s.tables)
  for (const n of ['kostplan_v1_versions', 'kostplan_v1_approvals']) s.tables[n] = s.tables[n] ?? []
  // Stabil vægt i sidste måned: 80,3 kg ved start og 80,2 kg ved slut.
  s.tables.weight_logs = [[1, 80.2], [3, 80.4], [24, 80.2], [27, 80.2]].map(([dag, w], i) => ({ id: `88888888-4413-4413-8413-${String(i).padStart(12, '0')}`,
    athlete_id: ATHLETE_ID, weight: w, logged_at: d(fm, dag), created_at: `${d(fm, dag)}T07:00:00.000Z` }))
  if (medPlan) {
    // Én godkendt kostplan i vedligehold fra midten af måneden før; den gælder hele sidste måned.
    const plan = { id: '99999999-4413-4413-8413-000000000001', athlete_id: ATHLETE_ID, valid_from: d(ffm, 15), status: 'godkendt' }
    const vid = '99999999-4413-4413-8413-000000000002'
    s.tables.kostplan_v1_plans.push(plan)
    s.tables.kostplan_v1_versions.push({ id: vid, plan_id: plan.id, version_no: 1, effective_from: plan.valid_from, basis_as_of: plan.valid_from,
      calculation_basis: { weight_trend: null, training_volume: null, training_intensity: null, food_log: null, readiness: null, competition_date: null },
      rationale: 'Syntetisk plan til 4413', portion_guidance: null, ...structuredClone(dagSnapshot(UGE.days[0])), goal: 'vedligehold' })
    s.tables.kostplan_v1_approvals.push({ version_id: vid, plan_id: plan.id, athlete_id: ATHLETE_ID, approved_at: `${d(ffm, 15)}T10:00:00.000001Z`, approval_kind: 'coach' })
  }
  s.tables.fremgangsrapport_v1 = []
  return s
}

async function logInd(browser, user, height = 844) {
  const ctx = await browser.newContext({ viewport: { width: 390, height }, hasTouch: true })
  await ctx.addInitScript(({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
  }, { id: ATHLETE_ID })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page, sidefejl }
}
const ingenSidelaens = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

async function coachRapport(browser, mock, { send, skaerm }) {
  const c = await logInd(browser, COACH_USER, 1800)
  try {
    const knap = c.page.locator(`[data-4408-rapport-knap="${ATHLETE_ID}"]`).first()
    await knap.waitFor({ state: 'visible', timeout: 30000 })
    await knap.click()
    const panel = c.page.locator(`[data-4408-rapport-panel="${ATHLETE_ID}"]`).first()
    await panel.locator('[data-4408-kommentar]').waitFor({ state: 'visible', timeout: 20000 })
    const tekst = await panel.innerText()
    kraev(/Vægt: 80,3 kg ved start og 80,2 kg ved slut/.test(tekst), 'vægt start og slut')
    kraev(await ingenSidelaens(c.page), 'ingen sidelæns rulning hos coachen')
    if (skaerm) await panel.screenshot({ path: join(DIR, skaerm) })
    if (send) {
      await panel.locator('[data-4408-kommentar]').fill(KOMMENTAR)
      await panel.locator('[data-4408-send]').click()
      await panel.locator('[data-4408-sendt]').waitFor({ state: 'visible', timeout: 15000 })
      const ny = mock.table('fremgangsrapport_v1').find(r => r.sendt_at && r.kommentar === KOMMENTAR)
      kraev(ny?.data?.vaegt?.fase === 'vedligehold', 'øjebliksbilledet har fasen vedligehold')
    }
    kraev(c.sidefejl.length === 0, `ingen sidefejl hos coachen ${c.sidefejl.join(' | ')}`)
    return tekst
  } finally { await c.ctx.close() }
}

const vite = await startVite(); const browser = await launchBrowser()
try {
  if (SKJULT) {
    // Kostplanens versioner findes ikke: rapporten virker, uden nyt højdepunkt.
    const mock = createMockSupabase(seed({ medPlan: true })); await mock.listen(MOCK_PORT)
    try {
      const tekst = await coachRapport(browser, mock, { send: false, skaerm: 'coach-rapport-uden-kostplan-4413-390.png' })
      kraev(!tekst.includes(STABIL), 'uden kostplanens tabel vises intet højdepunkt om vægt')
    } finally { await mock.close().catch(() => {}) }
  } else {
    // 1. Ingen kostplan: intet nyt.
    const uden = createMockSupabase(seed({ medPlan: false })); await uden.listen(MOCK_PORT)
    try {
      const tekst = await coachRapport(browser, uden, { send: false })
      kraev(!tekst.includes(STABIL), 'uden kostplan vises intet højdepunkt om vægt (ingen gæt)')
    } finally { await uden.close().catch(() => {}) }

    // 2. Vedligehold: coachen ser højdepunktet og sender; atleten ser det i rapporten.
    const mock = createMockSupabase(seed({ medPlan: true })); await mock.listen(MOCK_PORT)
    try {
      const tekst = await coachRapport(browser, mock, { send: true, skaerm: 'coach-rapport-fase-4413-390.png' })
      kraev(tekst.includes(`${STABIL}: −0,1 kg på perioden`), 'coachen ser "Vægten holdt stabil i vedligehold: −0,1 kg på perioden"')
      const a = await logInd(browser, ATHLETE_USER)
      try {
        const linje = a.page.locator('[data-4408-hjem-linje]').first()
        await linje.waitFor({ state: 'visible', timeout: 30000 })
        await linje.click()
        const rapport = a.page.locator('[data-4408-hjem-rapport] [data-4408-rapport]').first()
        await rapport.waitFor({ state: 'visible', timeout: 15000 })
        const hoej = await rapport.locator('[data-4408-afsnit="Højdepunkter"]').innerText()
        kraev(hoej.includes(`${STABIL}: −0,1 kg på perioden`), 'atleten ser "Vægten holdt stabil" under Højdepunkter')
        kraev(await ingenSidelaens(a.page), 'ingen sidelæns rulning hos atleten')
        await rapport.screenshot({ path: join(DIR, 'rapport-fase-390.png') })
        kraev(a.sidefejl.length === 0, `ingen sidefejl hos atleten ${a.sidefejl.join(' | ')}`)
      } finally { await a.ctx.close() }
    } finally { await mock.close().catch(() => {}) }
  }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log(`OK: fremgangsrapport fase 4413${SKJULT ? ' (uden kostplan)' : ''}`)
