// ORDRE 2661: ny klient dag 1 og dag 2 med dagsform (mock, 390x844, Chromium, syntetisk data).
// Dag 1: klienten logger dagsform fra Hjem, "Mangler i dag" mister dagsform, coachen ser "Parathed i dag" og Oversigt.
// Dag 2 (uret sat en dag frem): Hjem siger igen, hvad der mangler, uden gårsdagens tal som dagens.
// Hvert sted vejen stopper noteres som STOP (niveau 1 brud, 2 forvirrer, 3 smag).
// Egen koersel: E2E_VITE_PORT=5261 E2E_MOCK_PORT=8961 VITE_SUPABASE_URL=http://127.0.0.1:8961 node e2e/ny-klient-dagsform-2661.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'

const MOBILE = { width: 390, height: 844 }
const MAIL = 'klient@e2e.test'
const KODE = 'e2e-pass-klient-1'
const stops = []
const stop = (niv, hvor, tekst) => { stops.push({ niv, hvor, tekst }); console.log(`STOP ${niv} [${hvor}] ${tekst}`) }
const uuid = n => `51000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const food = (id, name) => ({ id, name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 },
  source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
const snapshot = () => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Frokost', portions: [{ grams: 300, food: food('syn:frokost', 'Syntetisk frokostret') }] },
  { name: 'Aftensmad', portions: [{ grams: 400, food: food('syn:aften', 'Syntetisk aftensret') }] }] })
const tekst = async page => (await page.locator('body').innerText()).replace(/\s+/g, ' ')
// Overskriften står med små bogstaver og slutter før næste store bogstav ("Klaret", "Mad").
const nævnerDagsform = t => /Mangler i dag: [a-zæøå, ]*dagsform/.test(t)

// Et trin, der aldrig vælter prøven: fejlen bliver et STOP og et skærmbillede.
async function trin(page, navn, niv, fn) {
  try { await fn(); console.log(`OK ${navn}`); return true }
  catch (e) {
    stop(niv, navn, String(e.message).split('\n')[0].slice(0, 220))
    try { await page.screenshot({ path: join(OUT_DIR, `2661-stop-${navn.replace(/\W+/g, '-')}.png`) }) } catch { /* ignoreret */ }
    return false
  }
}
async function ingenScroll(page, hvor) {
  const b = await page.evaluate(() => document.documentElement.scrollWidth)
  if (b > MOBILE.width + 1) stop(2, hvor, `vandret scroll på 390 px (${b} px)`)
}
async function login(page, bruger) {
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(bruger.email)
  await page.locator('#athlete-auth-password').fill(bruger.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}
// Dagsform fra Hjem: første gang den fulde formular bag "Udfyld dagsform", derefter hurtigrækken (energi og Gem dagsform).
async function logDagsform(page, energi) {
  const knap = `button[aria-label="Energi ${energi}"]`
  const udfyld = page.getByRole('button', { name: 'Udfyld dagsform' })
  const fuld = await udfyld.count()
  if (fuld) await udfyld.first().click()
  else if (!(await page.locator(`[data-home-readiness-fast] ${knap}`).count()) && !(await page.locator(`[data-u5-readiness] ${knap}`).count()))
    await page.getByRole('button', { name: 'Dagsform', exact: true }).first().click()
  const u5 = page.locator(`[data-u5-readiness] ${knap}`)
  if (!fuld && await u5.count()) { await u5.first().click(); return }
  await page.locator(`[data-home-quick-logs] ${knap}, [data-home-readiness-fast] ${knap}`).first().click()
  if (fuld) for (const felt of ['Motivation', 'Stress', 'Ømhed']) await page.locator(`[data-home-quick-logs] button[aria-label="${felt} ${energi}"]`).click()
  await page.locator('[data-home-quick-logs] button[type="submit"], [data-home-readiness-fast] button[type="submit"]').first().click()
}

async function main() {
  const seed = buildSeed(); const t = seed.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
  for (const n of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[n] = t[n] ?? []
  const dag1 = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
  const dag2 = plus(dag1, 1)
  // Mockens login holder 24 timer og refresh giver altid coachen tilbage; dag 2 sættes derfor 21 timer efter dag 1 (stadig næste kalenderdag på dansk tid).
  const ur = (dag, time = '11') => new Date(`${dag}T${time}:00:00Z`)
  const ugedag = (new Date(dag1 + 'T00:00:00Z').getUTCDay() + 6) % 7
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []
  const rækker = () => mock.table('readiness_logs')
  try {
    const coach = await (await browser.newContext({ viewport: MOBILE })).newPage()
    coach.setDefaultTimeout(9000); coach.on('pageerror', e => fejl.push(`coach: ${e.message}`))
    const atlet = await (await browser.newContext({ viewport: MOBILE })).newPage()
    atlet.setDefaultTimeout(9000); atlet.on('pageerror', e => fejl.push(`atlet: ${e.message}`))
    await coach.clock.setFixedTime(ur(dag1)); await atlet.clock.setFixedTime(ur(dag1))

    // 1. Coach opretter klienten, så atleten kan oprette login. Uge 1 (pas og kost) lægges som tabelrækker som i 2651.
    await login(coach, COACH_USER)
    await trin(coach, 'coach-opret-klient', 1, async () => {
      await coach.getByRole('button', { name: /Ny atlet/i }).first().click({ timeout: 15000 })
      await coach.getByPlaceholder('For- og efternavn').fill('Testklient')
      await coach.getByPlaceholder('email@eksempel.dk').fill(MAIL)
      await coach.getByRole('button', { name: 'Opret nu', exact: true }).click()
      await coach.getByRole('button', { name: 'Kopiér invitation' }).click({ timeout: 10000 })
    })
    const klient = mock.table('athletes').find(a => a.email === MAIL)
    if (!klient) throw new Error('klienten blev ikke oprettet')
    mock.table('weeks').push({ id: uuid(100), athlete_id: klient.id, week_number: 1, block_name: 'Base', start_date: plus(dag1, -ugedag) })
    mock.table('sessions').push({ id: uuid(101), week_id: uuid(100), title: 'Dag 1 Squat', session_order: 1, weekday: ugedag, athlete_rating: null, athlete_comment: null })
    mock.table('exercises').push({ id: uuid(102), session_id: uuid(101), name: 'Squat', sets: 3, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 60 })
    const sendt = plus(dag1, -1) + 'T10:00:00.000001Z'
    for (let i = 0; i < 7; i++) {
      const plan = { id: uuid(1 + i), athlete_id: klient.id, valid_from: plus(dag1, i), status: 'godkendt' }
      mock.table('kostplan_v1_plans').push(plan)
      mock.table('kostplan_v1_versions').push({ id: uuid(11 + i), plan_id: plan.id, version_no: 1, effective_from: plan.valid_from,
        portion_guidance: null, basis_as_of: plus(dag1, -1), rationale: 'Syntetisk uge til 2661', ...structuredClone(snapshot()) })
      mock.table('kostplan_v1_approvals').push({ version_id: uuid(11 + i), plan_id: plan.id, athlete_id: klient.id, approved_at: sendt, approval_kind: 'coach' })
    }
    Object.assign(klient, { kcal_target: 2600, protein_target: 160 })

    // 2. Atleten opretter login og gennemgår guiden.
    await atlet.goto(APP_URL)
    await trin(atlet, 'atlet-opret-login', 1, async () => {
      await atlet.getByText('Opret her').click({ timeout: 15000 })
      await atlet.locator('#athlete-auth-email').fill(MAIL)
      await atlet.locator('#athlete-auth-password').fill(KODE)
      await atlet.getByRole('button', { name: /Opret konto/ }).click()
      await atlet.getByRole('button', { name: /Videre/i }).first().waitFor({ timeout: 15000 })
    })
    for (let i = 0; i < 8; i++) {
      const v = atlet.getByRole('button', { name: /Videre|Se dit program|Gå til forsiden/i })
      if (!(await v.count())) break
      await v.first().click(); await atlet.waitForTimeout(600)
    }
    await trin(atlet, 'dag1-hjem-mangler-dagsform', 1, async () => {
      await atlet.getByRole('button', { name: 'Start dagens pas' }).first().waitFor({ timeout: 15000 })
      await atlet.waitForTimeout(800)
      const full = await tekst(atlet)
      console.log('DAG1-HJEM:', full.slice(0, 600))
      if (!nævnerDagsform(full)) throw new Error('"Mangler i dag" nævner ikke dagsform på dag 1 før logning')
    })

    // 3. Dag 1: dagsform fra Hjem.
    await trin(atlet, 'dag1-log-dagsform', 1, async () => {
      await logDagsform(atlet, 4)
      for (let w = 0; w < 60 && !rækker().some(r => r.athlete_id === klient.id && r.logged_date === dag1); w++) await atlet.waitForTimeout(250)
      if (!rækker().some(r => r.athlete_id === klient.id && r.logged_date === dag1)) throw new Error('dagsformen nåede ikke readiness_logs')
    })
    await trin(atlet, 'dag1-mangler-uden-dagsform', 1, async () => {
      await atlet.waitForTimeout(1200)
      const full = await tekst(atlet)
      console.log('DAG1-EFTER:', full.slice(0, 500))
      if (nævnerDagsform(full)) throw new Error('"Mangler i dag" nævner stadig dagsform efter logning')
      if (!/Mangler i dag:/.test(full)) stop(3, 'dag1-mangler', 'ingen "Mangler i dag" efter dagsform, selvom vægt og mad mangler')
      await ingenScroll(atlet, 'hjem-dag1')
    })
    await atlet.screenshot({ path: join(OUT_DIR, '2661-dag1-hjem.png') })

    // 4. Coachen (samme dag) ser dagsformen på atletens side og på Oversigt.
    await trin(coach, 'dag1-coach-ser-dagsform', 1, async () => {
      await coach.goto(APP_URL)
      await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().click({ timeout: 15000 })
      await coach.waitForTimeout(1500)
      await coach.getByRole('button', { name: 'Oversigt', exact: true }).click()
      await coach.waitForTimeout(1500)
      const o = await tekst(coach)
      console.log('COACH-OVERSIGT-DAG1:', o.slice(0, 900))
      if (!/parathed i dag/i.test(o)) stop(2, 'coach-oversigt-dagsform', '"Parathed i dag" står ikke på Oversigt efter dagsform')
      if (!/energi 4\/5/i.test(o)) stop(2, 'coach-oversigt-energi', 'energi 4/5 står ikke på Oversigt')
    })

    // 5. Dag 2: uret en dag frem. Gårsdagens række må ikke tælle som dagens.
    await atlet.clock.setFixedTime(ur(dag2, '08')); await coach.clock.setFixedTime(ur(dag2, '08'))
    await trin(atlet, 'dag2-hjem', 1, async () => {
      await atlet.goto(APP_URL)
      await atlet.getByText(/Mangler i dag|Alt er logget/).first().waitFor({ timeout: 15000 })
      await atlet.waitForTimeout(1500)
      const full = await tekst(atlet)
      console.log('DAG2-HJEM:', full.slice(0, 600))
      if (!nævnerDagsform(full)) throw new Error('dag 2: "Mangler i dag" nævner ikke dagsform (gårsdagens dagsform tæller som dagens)')
      if (/Alt er logget i dag/.test(full)) throw new Error('dag 2: "Alt er logget i dag" uden at noget er logget')
      if (rækker().some(r => r.logged_date === dag2)) throw new Error('der er en dagsformrække for dag 2, før atleten loggede')
      await ingenScroll(atlet, 'hjem-dag2')
    })
    await atlet.screenshot({ path: join(OUT_DIR, '2661-dag2-hjem.png') })
    await trin(atlet, 'dag2-log-dagsform', 1, async () => {
      await logDagsform(atlet, 2)
      for (let w = 0; w < 60 && !rækker().some(r => r.logged_date === dag2); w++) await atlet.waitForTimeout(250)
      const rs = rækker().filter(r => r.athlete_id === klient.id)
      if (rs.length !== 2) throw new Error(`forventede 2 dagsformrækker (dag 1 og dag 2), fandt ${rs.length}`)
      const [e1, e2] = [dag1, dag2].map(d => rs.find(r => r.logged_date === d)?.energy)
      if (e1 == null || e2 == null || e1 === e2) throw new Error(`dag 1 og dag 2 skal have hver sin energi (${e1} og ${e2})`)
    })

    // 6. Coachen på dag 2 ser dag 2.
    await trin(coach, 'dag2-coach-parathed', 2, async () => {
      await coach.goto(APP_URL)
      await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().click({ timeout: 15000 })
      await coach.waitForTimeout(1500)
      await coach.getByRole('button', { name: 'Oversigt', exact: true }).click()
      await coach.waitForTimeout(1500)
      const o = await tekst(coach)
      console.log('COACH-OVERSIGT-DAG2:', o.slice(0, 500))
      if (!/parathed i dag/i.test(o)) throw new Error('"Parathed i dag" står ikke på Oversigt dag 2 efter dag 2-dagsform')
      if (!/energi 2\/5/i.test(o)) throw new Error('Oversigt dag 2 viser ikke dag 2s energi 2/5')
    })
    if (fejl.length) stop(1, 'browserfejl', fejl.join(' | ').slice(0, 300))
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
  console.log('\nSTOPS:', JSON.stringify(stops, null, 1))
  if (stops.some(s => s.niv === 1)) process.exitCode = 1
}
main().catch(e => { console.error(e); process.exit(1) })
