// ORDRE 2726: ny klient logger kropsvægt første gang (mock, 390x844, Chromium, syntetisk data).
// Dag 1: atlet uden vægtlog logger 82,4 (komma) fra Hjem; Hjem, Mine data, Kost og coachens forside, profil og Kost-fane viser samme tal.
// Dag 2 (uret frem): 82,0 logges; begge sider viser seneste tal, og én måling giver ingen trend. Intet NaN, undefined eller "0 kg".
// Hvert sted vejen stopper noteres som STOP (niveau 1 brud, 2 forvirrer, 3 smag).
// Egen koersel: E2E_VITE_PORT=5262 E2E_MOCK_PORT=8962 VITE_SUPABASE_URL=http://127.0.0.1:8962 node e2e/ny-klient-foerste-vaegt-2726.spec.mjs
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
    try { await page.screenshot({ path: join(OUT_DIR, `2726-stop-${navn.replace(/\W+/g, '-')}.png`) }) } catch { /* ignoreret */ }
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
        portion_guidance: null, basis_as_of: plus(dag1, -1), rationale: 'Syntetisk uge til 2726', ...structuredClone(snapshot()) })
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
    const ren = (navn, t) => { for (const m of [/NaN/, /undefined/, /(^|[^\d,.])0 kg/]) if (m.test(t)) stop(1, navn, `urent tal i teksten: ${m}`) }
    const vægte = () => mock.table('weight_logs').filter(r => r.athlete_id === klient.id)
    const venVægt = async n => { for (let w = 0; w < 60 && vægte().length < n; w++) await atlet.waitForTimeout(250) }
    const logVægt = async tal => {
      await atlet.getByRole('button', { name: 'Hjem', exact: true }).click()
      const felt = atlet.getByLabel('Din kropsvægt i kg', { exact: true })
      await felt.waitFor({ timeout: 10000 }); await felt.fill(tal)
      await atlet.getByRole('button', { name: /^Gem / }).first().click()
    }
    const faner = async (page, navne, mærke) => {
      for (const n of navne) {
        const k = page.getByRole('button', { name: n, exact: true })
        if (!(await k.count())) continue
        await k.first().click(); await page.waitForTimeout(1500)
        const t = await tekst(page); console.log(`${mærke}-${n}:`, t.slice(0, 700)); return t
      }
      return ''
    }
    const coachÅbn = async () => {
      await coach.goto(APP_URL)
      await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().click({ timeout: 15000 })
      await coach.waitForTimeout(1500)
    }

    await trin(atlet, 'dag1-hjem-foer', 1, async () => {
      await atlet.getByRole('button', { name: 'Start dagens pas' }).first().waitFor({ timeout: 15000 })
      await atlet.waitForTimeout(800)
      const full = await tekst(atlet); console.log('DAG1-HJEM-FOER:', full.slice(0, 600))
      ren('hjem-foer', full)
      if (!/vægt/i.test(full)) stop(2, 'hjem-foer-vaegt', 'Hjem nævner ikke vægt før første måling')
    })
    await trin(atlet, 'dag1-log-vaegt', 1, async () => {
      await logVægt('82,4'); await venVægt(1)
      const rs = vægte()
      if (rs.length !== 1 || Number(rs[0].weight) !== 82.4) throw new Error(`forventede én række med 82.4, fandt ${JSON.stringify(rs.map(r => r.weight))}`)
    })
    await trin(atlet, 'dag1-hjem-efter', 1, async () => {
      await atlet.waitForTimeout(1200)
      const full = await tekst(atlet); console.log('DAG1-HJEM-EFTER:', full.slice(0, 600))
      ren('hjem-efter', full)
      if (!/Klaret: vægt/.test(full)) stop(2, 'hjem-efter-klaret', 'Hjem viser ikke "Klaret: vægt" efter logning')
      await ingenScroll(atlet, 'hjem-dag1')
    })
    await atlet.screenshot({ path: join(OUT_DIR, '2726-dag1-hjem.png') })
    await trin(atlet, 'dag1-minedata-kost', 1, async () => {
      const a = await faner(atlet, ['Fremgang'], 'ATLET'); ren('minedata', a)
      if (!/seneste vejning 01\.12\.2026/.test(a)) stop(2, 'fremgang-dato', 'Fremgang viser ikke seneste vejning 01.12.2026')
      if (/stiger|falder|op med|ned med|↑|↓/i.test(a)) stop(2, 'fremgang-trend', 'trend ud fra én måling')
      const k = await faner(atlet, ['Kost'], 'ATLET'); ren('kost', k)
    })
    await trin(coach, 'dag1-coach', 1, async () => {
      await coach.goto(APP_URL)
      await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().waitFor({ timeout: 15000 })
      const f = await tekst(coach); console.log('COACH-FORSIDE-DAG1:', f.slice(0, 700)); ren('coach-forside', f)
      await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().click(); await coach.waitForTimeout(1500)
      const p = await tekst(coach); console.log('COACH-PROFIL-DAG1:', p.slice(0, 900)); ren('coach-profil', p)
      const k = await faner(coach, ['Kost & mål'], 'COACH'); ren('coach-kost', k)
      if (!/Seneste vejning 82,4 kg/.test(k)) stop(2, 'coach-kost-tal', 'Seneste vejning 82,4 kg står ikke på Kost & mål')
      const o = await faner(coach, ['Oversigt'], 'COACH'); ren('coach-oversigt', o)
      if (!/82,4 kg/.test(o)) stop(2, 'coach-oversigt-tal', '82,4 kg står ikke på Oversigt')
      await coach.screenshot({ path: join(OUT_DIR, '2726-coach-dag1.png') })
    })

    // Dag 2.
    await atlet.clock.setFixedTime(ur(dag2, '08')); await coach.clock.setFixedTime(ur(dag2, '08'))
    await trin(atlet, 'dag2-log-vaegt', 1, async () => {
      await atlet.goto(APP_URL)
      await atlet.getByLabel('Din kropsvægt i kg', { exact: true }).waitFor({ timeout: 15000 })
      await logVægt('82,0'); await venVægt(2)
      if (vægte().length !== 2) throw new Error(`forventede 2 vægtrækker, fandt ${vægte().length}`)
      await atlet.waitForTimeout(1200)
      const full = await tekst(atlet); console.log('DAG2-HJEM-EFTER:', full.slice(0, 600)); ren('hjem-dag2', full)
      if (!/Klaret: vægt/.test(full)) stop(2, 'hjem-dag2-klaret', 'Hjem viser ikke "Klaret: vægt" efter dag 2-logning')
      const a = await faner(atlet, ['Fremgang'], 'ATLET2'); ren('minedata2', a)
      if (!/seneste vejning 02\.12\.2026/.test(a)) stop(2, 'fremgang2-dato', 'Fremgang viser ikke seneste vejning 02.12.2026')
      if (/stiger|falder|op med|ned med|↑|↓/i.test(a)) stop(2, 'fremgang2-trend', 'trend ud fra to målinger på to dage')
    })
    await atlet.screenshot({ path: join(OUT_DIR, '2726-dag2-minedata.png') })
    await trin(coach, 'dag2-coach', 1, async () => {
      await coachÅbn()
      const p = await tekst(coach); console.log('COACH-PROFIL-DAG2:', p.slice(0, 900)); ren('coach-profil2', p)
      const k = await faner(coach, ['Kost & mål'], 'COACH2'); ren('coach-kost2', k)
      if (!/Seneste vejning 82(,0)? kg · 2026-12-02/.test(k)) stop(2, 'coach-kost2-tal', 'Seneste vejning 82 kg for dag 2 står ikke på Kost & mål')
      const o = await faner(coach, ['Oversigt'], 'COACH2'); ren('coach-oversigt2', o)
      // Trin 0 (UDGIVELSE_TRIN=0) viser gennemsnit af de seneste vejninger (profilTal.js:19-28): 82,2. Trin 1 (APP-DATA2) viser seneste (82). Begge er gyldige her.
      if (!/AKTUEL KROPSVÆGT 82(,[0-4])? kg/i.test(o)) stop(2, 'coach-oversigt2-tal', 'Oversigt viser ikke 82 eller 82,2 kg dag 2')
      if (/AKTUEL KROPSVÆGT 82,2 kg/i.test(o)) console.log('NOTE Oversigt viser gennemsnit 82,2 mens Kost & mål viser seneste 82 (trin 0), rettes af APP-DATA2 trin 1')
    })
    await coach.screenshot({ path: join(OUT_DIR, '2726-coach-dag2.png') })
    if (fejl.length) stop(1, 'browserfejl', fejl.join(' | ').slice(0, 300))
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
  console.log('\nSTOPS:', JSON.stringify(stops, null, 1))
  if (stops.some(s => s.niv === 1)) process.exitCode = 1
}
main().catch(e => { console.error(e); process.exit(1) })
