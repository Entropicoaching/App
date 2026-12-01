// ORDRE 2710: coachen sender sit foerste ugebrev til en ny klient, og atleten laeser det (mock, 390x844, Chromium, lys, fast ur, syntetisk data).
// Hvert sted vejen stopper noteres som STOP (niveau 1 brud, 2 forvirrer, 3 smag). Mocken har ingen RLS.
// Egen koersel: E2E_VITE_PORT=5310 E2E_MOCK_PORT=9010 VITE_SUPABASE_URL=http://127.0.0.1:9010 node e2e/ny-klient-ugebrev-2710.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const MAIL = 'klient@e2e.test'
const KODE = 'e2e-pass-klient-1'
const DAY = 86400000
const EKSTRA = 'God start, vi tager det roligt i uge 2.'
const BRUD = /NaN|undefined|\bnull\b|Infinity|\b0 af 0\b|\[object/
const stops = []
const stop = (niv, hvor, tekst) => { stops.push({ niv, hvor, tekst }); console.log(`STOP ${niv} [${hvor}] ${tekst}`) }
const uuid = n => `71000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const NU = new Date('2026-12-14T09:00:00+01:00') // mandag efter uge 1 (startet 7. dec.)
const dato = dage => new Date(NU.getTime() - dage * DAY).toISOString().slice(0, 10)
const tekst = async page => (await page.locator('body').innerText()).replace(/\s+/g, ' ')

async function trin(page, navn, niv, fn) {
  try { await fn(); console.log(`OK ${navn}`); return true }
  catch (e) {
    stop(niv, navn, String(e.message).split('\n')[0].slice(0, 220))
    try { await page.screenshot({ path: join(OUT_DIR, `2710-stop-${navn.replace(/\W+/g, '-')}.png`) }) } catch { /* ignoreret */ }
    return false
  }
}
async function ingenScroll(page, hvor) {
  const b = await page.evaluate(() => document.documentElement.scrollWidth)
  if (b > MOBILE.width + 1) stop(2, hvor, `vandret scroll paa 390 px (${b} px)`)
}
async function login(page, bruger) {
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(bruger.email)
  await page.locator('#athlete-auth-password').fill(bruger.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}
const stille = page => page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })

async function main() {
  const seed = buildSeed(); const t = seed.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
  for (const n of ['messages', 'weight_logs', 'meal_logs']) t[n] = []
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []
  try {
    const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' })
    const coach = await cctx.newPage(); coach.setDefaultTimeout(9000); coach.on('pageerror', e => fejl.push(`coach: ${e.message}`))
    await stille(coach); await coach.clock.setFixedTime(NU)
    const actx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' })
    const atlet = await actx.newPage(); atlet.setDefaultTimeout(9000); atlet.on('pageerror', e => fejl.push(`atlet: ${e.message}`))
    await stille(atlet); await atlet.clock.setFixedTime(NU)

    // 1. Coach opretter klienten; uge 1 er afsluttet (to pas logget, dagsformer, vaegt og kost).
    await login(coach, COACH_USER)
    await trin(coach, 'coach-opret-klient', 1, async () => {
      await coach.getByRole('button', { name: /Ny atlet/i }).first().click({ timeout: 15000 })
      await coach.getByPlaceholder('For- og efternavn').fill('Testklient')
      await coach.getByPlaceholder('email@eksempel.dk').fill(MAIL)
      await coach.getByRole('button', { name: 'Opret nu', exact: true }).click()
      await coach.getByRole('button', { name: 'Kopiér invitation' }).waitFor({ timeout: 10000 })
    })
    const klient = mock.table('athletes').find(a => a.email === MAIL)
    if (!klient) throw new Error('klienten blev ikke oprettet')
    mock.table('weeks').push({ id: uuid(100), athlete_id: klient.id, week_number: 1, block_name: 'Base', start_date: dato(7), coach_note: 'Syntetisk note' })
    mock.table('sessions').push({ id: uuid(101), week_id: uuid(100), title: 'Dag 1 Squat', session_order: 1, weekday: 0, athlete_rating: 7, athlete_comment: null })
    mock.table('sessions').push({ id: uuid(103), week_id: uuid(100), title: 'Dag 2 Bænk', session_order: 2, weekday: 3, athlete_rating: 7, athlete_comment: null })
    mock.table('exercises').push({ id: uuid(102), session_id: uuid(101), name: 'Squat', sets: 3, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 60 })
    mock.table('exercises').push({ id: uuid(104), session_id: uuid(103), name: 'Bænkpres', sets: 3, reps: '5', intensity: 'RPE 7', note: null, exercise_order: 1, recommended_weight: 50 })
    for (const [ex, d] of [[102, 7], [104, 4]]) for (let i = 1; i <= 3; i++) mock.table('exercise_logs').push({ id: uuid(ex * 10 + i), exercise_id: uuid(ex), athlete_id: klient.id, set_number: i, weight: 55, reps_completed: 5, note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: new Date(NU.getTime() - d * DAY).toISOString() })
    for (const d of [6, 4, 2, 1]) mock.table('readiness_logs').push({ id: uuid(300 + d), athlete_id: klient.id, logged_date: dato(d), sleep_hours: 7, energy: 4, motivation: 4, stress: 2, soreness_level: 2, sore_zones: null, readiness_score: 75 })
    for (const d of [6, 1]) mock.table('weight_logs').push({ id: uuid(400 + d), athlete_id: klient.id, weight: 62.5, logged_at: new Date(NU.getTime() - d * DAY).toISOString() })
    for (const d of [5, 3, 1]) for (const [i, [meal, kcal, protein]] of [['Frokost', 700, 40], ['Aftensmad', 900, 50]].entries()) mock.table('meal_logs').push({ id: uuid(500 + d * 10 + i), athlete_id: klient.id, meal, kcal, protein, carb: 80, fat: 25, date: dato(d) })

    // 2. Atleten opretter login og gennemgaar guiden.
    await atlet.goto(APP_URL)
    await trin(atlet, 'atlet-opret-login', 1, async () => {
      await atlet.getByText('Opret her').click({ timeout: 15000 })
      await atlet.locator('#athlete-auth-email').fill(MAIL)
      await atlet.locator('#athlete-auth-password').fill(KODE)
      await atlet.getByRole('button', { name: /Opret konto/ }).click()
      await atlet.getByRole('button', { name: /Videre/i }).first().waitFor({ timeout: 15000 })
    })
    for (let i = 0; i < 8; i++) {
      const v = atlet.getByRole('button', { name: /Videre|Gå til forsiden|Spring guiden over/i })
      if (!(await v.count())) break
      await v.first().click(); await atlet.waitForTimeout(600)
    }

    // 3. Coachen aabner Beskeder, laver udkast, retter en linje og sender.
    await coach.goto(APP_URL)
    let udkast = ''
    await trin(coach, 'coach-udkast', 1, async () => {
      await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().click({ timeout: 20000 })
      await coach.getByRole('button', { name: /Beskeder/ }).first().click({ timeout: 8000 })
      const felt = coach.locator('[placeholder^="Skriv en besked"]')
      await felt.waitFor({ timeout: 10000 })
      await coach.getByRole('button', { name: /Lav udkast til ugebrev/ }).first().click({ timeout: 8000 })
      await coach.waitForFunction(() => { const f = document.querySelector('textarea'); return f && f.value.trim().length > 20 }, null, { timeout: 15000 })
      udkast = await felt.inputValue()
      if (BRUD.test(udkast)) throw new Error(`brud i udkastet: ${(udkast.match(BRUD) || [])[0]}`)
      udkast = `${udkast.trimEnd()}\n${EKSTRA}`
      await felt.fill(udkast)
      await ingenScroll(coach, 'coach-udkast')
      await coach.screenshot({ path: join(OUT_DIR, '2710-coach-udkast.png') })
    })
    await trin(coach, 'coach-sender-brev', 1, async () => {
      await coach.getByRole('button', { name: 'Send', exact: true }).click()
      await coach.waitForTimeout(1500)
      const raekker = mock.table('messages').filter(m => m.athlete_id === klient.id)
      if (raekker.length !== 1) throw new Error(`forventede 1 raekke i messages, fandt ${raekker.length}`)
      const r = raekker[0]
      if (r.sender_role !== 'coach') throw new Error(`forkert afsender: ${r.sender_role}`)
      if (!r.content.includes(EKSTRA) || r.content.trim() !== udkast.trim()) throw new Error('den sendte tekst afviger fra det rettede udkast')
      if (BRUD.test(r.content)) throw new Error(`brud i sendt brev: ${(r.content.match(BRUD) || [])[0]}`)
    })

    // 4. Atleten logger ind igen og ser hele brevet; ulaest skifter hos coachen.
    await trin(atlet, 'atlet-ser-brev', 1, async () => {
      await atlet.reload()
      const knap = atlet.locator('[data-ny-besked]')
      if (await knap.count()) await knap.click()
      else await atlet.getByRole('button', { name: /^Beskeder/ }).last().click()
      // Ordre 2669: et laengere brev er afkortet med "…" og kraever et tryk paa linjen "Coach · Ulaest".
      const linje = atlet.getByRole('button', { name: /^Coach.*Ulæst/ })
      await linje.first().waitFor({ timeout: 15000 })
      if (!/…/.test(await tekst(atlet))) stop(3, 'brev-afkortet', 'ugebrevet staar ikke afkortet foer tryk')
      await linje.first().click()
      await atlet.getByText(EKSTRA).filter({ visible: true }).first().waitFor({ timeout: 10000 })
      const tk = await tekst(atlet)
      if (BRUD.test(tk)) throw new Error(`brud paa atletens skaerm: ${(tk.match(BRUD) || [])[0]}`)
      const foerste = udkast.trim().split('\n').filter(l => l.trim()).slice(0, 2).map(l => l.trim().replace(/\s+/g, ' '))
      for (const l of foerste) if (!tk.includes(l)) throw new Error(`linjen mangler hos atleten: "${l.slice(0, 50)}"`)
      await ingenScroll(atlet, 'atlet-brev')
      await atlet.screenshot({ path: join(OUT_DIR, '2710-atlet-ser-brev.png') })
    })
    await trin(atlet, 'atlet-laest-markering', 1, async () => {
      await atlet.waitForTimeout(1500)
      const r = mock.table('messages').find(m => m.sender_role === 'coach')
      if (!r.read_at) throw new Error('read_at er ikke sat, selvom hele brevet staar paa skaermen')
      await coach.goto(APP_URL)
      await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().click({ timeout: 15000 })
      await coach.waitForTimeout(1500)
      const badge = coach.getByRole('button', { name: /Beskeder/ }).first().locator('span')
      const n = await badge.count() ? (await badge.last().textContent()).trim() : ''
      if (/^[1-9]/.test(n)) throw new Error(`coachens ulaest-tal "${n}" efter at atleten har laest`)
    })
    if (fejl.length) stop(1, 'browserfejl', fejl.join(' | ').slice(0, 300))
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
  console.log('\nSTOPS:', JSON.stringify(stops, null, 1))
  if (stops.some(s => s.niv === 1)) process.exitCode = 1
}
main().catch(e => { console.error(e); process.exit(1) })
