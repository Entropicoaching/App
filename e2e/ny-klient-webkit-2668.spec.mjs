// ORDRE 2668: ny klients vej i WebKit 390x844 (Marcs iPhone) med e2e/webkit-uden-push.mjs; samme vej koeres i Chromium som kontrol.
// Afledt af ny-klient-helt-2651: konto, guide, Hjem uden program, foerste pas, Kost. Coachens sider er ikke med.
// Egen koersel: E2E_VITE_PORT=5268 E2E_MOCK_PORT=8968 VITE_SUPABASE_URL=http://127.0.0.1:8968 node e2e/ny-klient-webkit-2668.spec.mjs [webkit|chromium]
// ORDRE 2651: en ny klient hele vejen (mock, 390x844, Chromium, syntetisk data).
// Coach opretter klienten og kopierer invitationen, atleten opretter login og ser foerste skaerm, coachen lægger uge 1 (program)
// og uge 1 kost (kostplan-raekker som skillen skriver dem), atleten logger pas, sæt, RPE, kost, vægt og ser indkøb,
// coachen ser loggen dagen efter. Hvert sted vejen stopper noteres som STOP (niveau 1 brud, 2 forvirrer, 3 smag).
// Egen koersel: E2E_VITE_PORT=5251 E2E_MOCK_PORT=8951 VITE_SUPABASE_URL=http://127.0.0.1:8951 node e2e/ny-klient-helt-2651.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { webkit, medUdenPush } from './webkit-uden-push.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'

const MOBILE = { width: 390, height: 844 }
const MAIL = 'klient@e2e.test'
const KODE = 'e2e-pass-klient-1'
const MOTOR = process.argv[2] === 'chromium' ? 'chromium' : 'webkit'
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
const tekst = page => page.locator('body').innerText()

// Et trin, der aldrig vælter prøven: fejlen bliver et STOP og et skærmbillede.
async function trin(page, navn, niv, fn) {
  try { await fn(); console.log(`OK ${navn}`); return true }
  catch (e) {
    stop(niv, navn, String(e.message).split('\n')[0].slice(0, 220))
    try { await page.screenshot({ path: join(OUT_DIR, `2668-stop-${navn.replace(/\W+/g, '-')}.png`) }) } catch { /* ignoreret */ }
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

async function main() {
  const seed = buildSeed(); const t = seed.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
  for (const n of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[n] = t[n] ?? []
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
  const ugedag = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = MOTOR === 'webkit' ? await webkit.launch({ headless: true }) : await launchBrowser()
  console.log('MOTOR', MOTOR)
  const fejl = []
  try {
    const actx = await medUdenPush(await browser.newContext({ viewport: MOBILE }))
    const atlet = await actx.newPage(); atlet.setDefaultTimeout(9000); atlet.on('pageerror', e => fejl.push(`atlet: ${e.message}`))
    atlet.on('crash', () => stop(1, 'crash', 'siden crashede'))
    // Klienten findes, som da coachen oprettede den (ordre 2651 koerer selve oprettelsen).
    const klient = { id: uuid(900), name: 'Testklient', email: MAIL, user_id: null, coach_id: COACH_USER.id, status: 'active', hidden: false, snooze_until: null, competition_date: null, onboarding_completed_at: null, kcal_target: 2600, protein_target: 160 }
    mock.table('athletes').push(klient)
    const mandag = plus(today, -ugedag)
    const laegProgram = () => {
      mock.table('weeks').push({ id: uuid(100), athlete_id: klient.id, week_number: 1, block_name: 'Base', start_date: mandag })
      mock.table('sessions').push({ id: uuid(101), week_id: uuid(100), title: 'Dag 1 Squat', session_order: 1, weekday: ugedag, athlete_rating: null, athlete_comment: null })
      mock.table('exercises').push({ id: uuid(102), session_id: uuid(101), name: 'Squat', sets: 3, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 60 })
      const sendt = plus(today, -1) + 'T10:00:00.000001Z'
      for (let i = 0; i < 7; i++) {
        const plan = { id: uuid(1 + i), athlete_id: klient.id, valid_from: plus(today, i), status: 'godkendt' }
        mock.table('kostplan_v1_plans').push(plan)
        mock.table('kostplan_v1_versions').push({ id: uuid(11 + i), plan_id: plan.id, version_no: 1, effective_from: plan.valid_from,
          portion_guidance: null, basis_as_of: plus(today, -1), rationale: 'Syntetisk uge til 2668', ...structuredClone(snapshot()) })
        mock.table('kostplan_v1_approvals').push({ version_id: uuid(11 + i), plan_id: plan.id, athlete_id: klient.id, approved_at: sendt, approval_kind: 'coach' })
      }
    }

    // 4. Atleten åbner linket, opretter login og ser første skærm.
    await atlet.goto(APP_URL)
    await trin(atlet, 'atlet-opret-login', 1, async () => {
      await atlet.getByText('Opret her').click({ timeout: 15000 })
      await atlet.locator('#athlete-auth-email').fill(MAIL)
      await atlet.locator('#athlete-auth-password').fill(KODE)
      await atlet.getByRole('button', { name: /Opret konto/ }).click()
      await atlet.getByRole('button', { name: /Videre/i }).first().waitFor({ timeout: 15000 })
    })
    await atlet.screenshot({ path: join(OUT_DIR, '2668-atlet-foerste-skaerm.png') })
    let guideSider = 0
    for (let i = 0; i < 8; i++) {
      const v = atlet.getByRole('button', { name: /Videre|Se dit program|Gå til forsiden/i })
      if (!(await v.count())) break
      await v.first().click(); guideSider++; await atlet.waitForTimeout(600)
    }
    console.log(`guide: ${guideSider} tryk`)
    await trin(atlet, 'atlet-hjem-uden-program', 1, async () => {
      const t0 = await tekst(atlet)
      if (/Start dagens pas|Start næste pas/.test(t0)) throw new Error('Hjem viser Start-pas uden program')
      await atlet.waitForTimeout(3000)
      await tekst(atlet) // siden skal stadig svare efter 3 s (2663: WebKit frøs her uden hjælperen)
    })
    await atlet.screenshot({ path: join(OUT_DIR, '2668-atlet-hjem-uden-program.png') })
    laegProgram()
    await atlet.reload()
    await trin(atlet, 'atlet-hjem-med-program', 1, async () => {
      await atlet.getByRole('button', { name: 'Start dagens pas' }).first().waitFor({ timeout: 15000 })
      await ingenScroll(atlet, 'hjem')
    })

    // 5. Dagens pas: log tre sæt med RPE.
    await trin(atlet, 'atlet-dagens-pas', 1, async () => {
      const spring = atlet.getByRole('button', { name: /Spring guiden over/ })
      if (await spring.count()) await spring.first().click()
      await atlet.getByRole('button', { name: 'Start dagens pas' }).first().click()
      for (let i = 1; i <= 3; i++) {
        await atlet.getByText(`Sæt ${i} af 3`, { exact: true }).waitFor({ timeout: 10000 })
        if (i === 1) { const tp = await tekst(atlet); console.log('PAS-TEKST:', tp.replace(/\s+/g, ' ').slice(0, 600)) }
        await atlet.locator('[data-field="weight"]').fill('60')
        await atlet.locator('[data-field="reps"]').fill('5')
        const rpe = atlet.getByRole('button', { name: 'RPE 8', exact: true }); if (await rpe.count()) await rpe.first().click()
        await atlet.getByRole('button', { name: /^(Godkendt|Som planlagt|Som sidste sæt)$/ }).first().click(); await atlet.waitForTimeout(700)
        for (let w = 0; w < 30 && mock.table('exercise_logs').filter(r => !r.skipped).length < i; w++) await atlet.waitForTimeout(200)
      }
      const l = mock.table('exercise_logs').filter(r => r.athlete_id === klient.id)
      if (l.length !== 3) throw new Error(`forventede 3 loggede sæt, fandt ${l.length}`)
      if (l.some(r => r.rpe_actual == null)) stop(2, 'rpe', `RPE ikke gemt på alle sæt: ${JSON.stringify(l.map(r => r.rpe_actual))}`)
    })
    await atlet.screenshot({ path: join(OUT_DIR, '2668-atlet-pas-logget.png') })
    const luk = atlet.getByRole('button', { name: 'Luk pas' })
    if (await luk.first().isVisible().catch(() => false)) await luk.first().click()

    // 7. Kost og vægt.
    await trin(atlet, 'atlet-kost-log', 1, async () => {
      await atlet.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 15000 })
      const kost = atlet.getByRole('region', { name: 'Kost i dag' })
      await kost.waitFor({ timeout: 20000 })
      await kost.getByRole('button', { name: 'Frokost: spist som planlagt' }).waitFor({ timeout: 15000 })
      await kost.getByRole('button', { name: 'Frokost: spist som planlagt' }).click()
      await atlet.waitForTimeout(800)
      const m = mock.table('meal_logs').filter(r => r.athlete_id === klient.id)
      if (!m.length) throw new Error('intet måltid i meal_logs efter "spist som planlagt"')
      await ingenScroll(atlet, 'kost')
    })
    await atlet.screenshot({ path: join(OUT_DIR, '2668-atlet-kost.png') })
    if (fejl.length) stop(1, 'browserfejl', fejl.join(' | ').slice(0, 300))
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
  console.log('\nSTOPS:', JSON.stringify(stops, null, 1))
}
main().catch(e => { console.error(e); process.exit(1) })
