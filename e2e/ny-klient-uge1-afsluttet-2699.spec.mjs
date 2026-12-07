// ORDRE 2699: coachen aabner en ny klient efter foerste afsluttede uge (3 loggede pas af 4 planlagte, 4 kostdage) og tjekker Ugerapport, Uge for uge og ugebrevet for rigtige tal (mock, 390x844, Chromium, lys, syntetisk data).
// Mocken har ingen RLS; beviset gaelder visningen, ikke adgangsreglerne.
// Egen koersel: E2E_VITE_PORT=5299 E2E_MOCK_PORT=8999 VITE_SUPABASE_URL=http://127.0.0.1:8999 node e2e/ny-klient-uge1-afsluttet-2699.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const MAIL = 'klient@e2e.test'
const DAY = 86400000
const stops = []
const stop = (niv, hvor, tekst) => { stops.push({ niv, hvor, tekst }); console.log(`STOP ${niv} [${hvor}] ${tekst}`) }
const uuid = n => `69900000-0000-4000-8000-${String(n).padStart(12, '0')}`
const DAG1 = new Date('2026-12-07T10:00:00+01:00') // mandag, klientens foerste dag
const NU = new Date(DAG1.getTime() + 9 * DAY) // onsdag 16. dec.; uge 1 (7.-13. dec.) er afsluttet
const dato = dage => new Date(NU.getTime() - dage * DAY).toISOString().slice(0, 10)
const tekst = async page => (await page.locator('body').innerText()).replace(/\s+/g, ' ')
const BRUD = /NaN|undefined|\bnull\b|Infinity|\b0 af 0\b|\[object/
const initScript = () => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } }

async function trin(page, navn, niv, fn) {
  try { await fn(); console.log(`OK ${navn}`); return true }
  catch (e) {
    stop(niv, navn, String(e.message).split('\n')[0].slice(0, 220))
    try { await page.screenshot({ path: join(OUT_DIR, `2699-stop-${navn.replace(/\W+/g, '-')}.png`) }) } catch { /* ignoreret */ }
    return false
  }
}
async function login(page, bruger) {
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(bruger.email)
  await page.locator('#athlete-auth-password').fill(bruger.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}
async function nyCoach(browser, fejl, tid) {
  const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' })
  const page = await ctx.newPage(); page.setDefaultTimeout(9000); page.on('pageerror', e => fejl.push(e.message))
  await page.addInitScript(initScript)
  await page.clock.setFixedTime(tid)
  await login(page, COACH_USER)
  return { ctx, page }
}

async function main() {
  const seed = buildSeed(); const t = seed.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
  for (const n of ['messages', 'weight_logs', 'meal_logs']) t[n] = []
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []
  try {
    // Dag 1: coachen opretter klienten.
    const a = await nyCoach(browser, fejl, DAG1)
    await trin(a.page, 'coach-opret-klient', 1, async () => {
      await a.page.getByRole('button', { name: /Ny atlet/i }).first().click({ timeout: 15000 })
      await a.page.getByPlaceholder('For- og efternavn').fill('Testklient')
      await a.page.getByPlaceholder('email@eksempel.dk').fill(MAIL)
      await a.page.getByRole('button', { name: 'Opret nu', exact: true }).click()
      await a.page.getByRole('button', { name: 'Kopiér invitation' }).waitFor({ timeout: 10000 })
    })
    await a.ctx.close()
    const klient = mock.table('athletes').find(x => x.email === MAIL)
    if (!klient) throw new Error('klienten blev ikke oprettet')
    // Uge 1 (7.-13. dec.): fire pas planlagt, tre loggede, fire kostdage, to vaegte.
    mock.table('weeks').push({ id: uuid(100), athlete_id: klient.id, week_number: 1, block_name: 'Base', start_date: dato(9), coach_note: 'Syntetisk note' })
    const pas = [['Dag 1 Squat', 'Squat', 0, 60], ['Dag 2 Bænk', 'Bænkpres', 2, 50], ['Dag 3 Dødløft', 'Dødløft', 4, 80], ['Dag 4 Squat', 'Squat', 5, 62.5]]
    pas.forEach(([titel, navn, ugedag, kg], i) => {
      mock.table('sessions').push({ id: uuid(110 + i), week_id: uuid(100), title: titel, session_order: i + 1, weekday: ugedag, athlete_rating: null, athlete_comment: null })
      mock.table('exercises').push({ id: uuid(120 + i), session_id: uuid(110 + i), name: navn, sets: 3, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: kg })
    })
    for (const [i, d] of [[0, 9], [1, 7], [3, 4]]) for (let s = 1; s <= 3; s++) mock.table('exercise_logs').push({ id: uuid(200 + i * 10 + s), exercise_id: uuid(120 + i), athlete_id: klient.id, set_number: s, weight: pas[i][3], reps_completed: 5, note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: new Date(NU.getTime() - d * DAY).toISOString() })
    for (const d of [9, 7, 4]) mock.table('readiness_logs').push({ id: uuid(300 + d), athlete_id: klient.id, logged_date: dato(d), sleep_hours: 7, energy: 4, motivation: 4, stress: 2, soreness_level: 2, sore_zones: null, readiness_score: 75 })
    for (const d of [9, 3]) mock.table('weight_logs').push({ id: uuid(400 + d), athlete_id: klient.id, weight: 62.5, logged_at: new Date(NU.getTime() - d * DAY).toISOString() })
    for (const d of [9, 8, 6, 4]) for (const [i, [meal, kcal, protein]] of [['Frokost', 700, 40], ['Aftensmad', 900, 50]].entries()) mock.table('meal_logs').push({ id: uuid(500 + d * 10 + i), athlete_id: klient.id, meal, kcal, protein, carb: 80, fat: 25, date: dato(d) })

    // Dag 10: ny kontekst med nyt login (et tidsspring paa over en uge fornyer tokenet).
    const b = await nyCoach(browser, fejl, NU); const coach = b.page
    await trin(coach, 'ugerapport-og-uge-for-uge', 1, async () => {
      await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().waitFor({ timeout: 20000 })
      await coach.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true }))
      await coach.waitForTimeout(1500)
      const tk = await tekst(coach)
      if (BRUD.test(tk)) stop(1, 'forside-brud', `brud i teksten: ${(tk.match(BRUD) || [])[0]}`)
      // Uge for uge: uge 50 (7.-13. dec.) er den eneste afsluttede uge: 4 kostdage, 3 pas (3 x 15 saet, 2,6 t), Squat og Bænkpres e1RM.
      if (/Ingen afsluttede uger med data endnu/.test(tk)) stop(1, 'uge-for-uge', 'Uge for uge siger, at der ingen afsluttede uger er')
      if (!/Kostdage 4\/7/.test(tk)) stop(1, 'uge-for-uge-kostdage', 'Uge for uge viser ikke "Kostdage 4/7"')
      if (!/Tonnage t 2,6/.test(tk)) stop(1, 'uge-for-uge-tonnage', 'Uge for uge viser ikke tonnage 2,6 t')
      if (!/Squat e1RM 73/.test(tk) || !/Bænkpres e1RM 58/.test(tk)) stop(1, 'uge-for-uge-e1rm', 'Uge for uge viser ikke Squat 73 og Bænkpres 58')
      if (/uge 50 til uge 50/.test(tk) === false) stop(2, 'uge-for-uge-periode', 'Uge for uge viser ikke perioden uge 50')
      if (/står stille over 4 uger/.test(tk)) stop(1, 'uge-for-uge-fokus', 'Uge for uge siger "står stille over 4 uger" efter én uge')
      // Ugerapport: programugen er udloebet, saa pas tælles ikke; kost er de seneste 7 dage (10.-16. dec.: 2 dage).
      if (!/Kost 10\.12\.2026 – 16\.12\.2026: 2\/7 dage registreret/.test(tk)) stop(1, 'ugerapport-kost', 'forsiden viser ikke kost 2/7 for de seneste 7 dage')
      if (!/Træningslog 07.12.2026 – 16.12.2026: 3\/10 dage registreret/.test(tk)) stop(1, 'ugerapport-traening', 'forsiden viser ikke træningslog 3/10')
      if (!/Programmet er udløbet/.test(tk)) stop(2, 'ugerapport-udloebet', 'forsiden siger ikke, at programmet er udløbet')
      await coach.screenshot({ path: join(OUT_DIR, '2699-forside.png'), fullPage: true })
    })
    await trin(coach, 'ugebrev', 1, async () => {
      await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().click()
      await coach.waitForTimeout(1500)
      await coach.getByRole('button', { name: /^Beskeder/ }).first().click(); await coach.waitForTimeout(1500)
      await coach.getByRole('button', { name: /Lav udkast til ugebrev/ }).first().click({ timeout: 8000 }); await coach.waitForTimeout(2500)
      const ta = coach.locator('textarea').first()
      const brev = (await ta.count()) ? await ta.inputValue() : ''
      if (!brev.trim()) stop(1, 'ugebrev-tomt', 'ugebrevet er tomt')
      if (BRUD.test(brev)) stop(1, 'ugebrev-brud', `brud i brevet: ${(brev.match(BRUD) || [])[0]}`)
      if ((brev.match(/for lidt til et ugesnit/g) || []).length > 1) stop(3, 'ugebrev', 'ugebrevet siger "for lidt til et ugesnit" mere end én gang')
      console.log('UGEBREV:', JSON.stringify(brev))
      await coach.screenshot({ path: join(OUT_DIR, '2699-ugebrev.png') })
    })
    await b.ctx.close()
    if (fejl.length) stop(1, 'browserfejl', fejl.join(' | ').slice(0, 300))
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
  console.log('\nSTOPS:', JSON.stringify(stops, null, 1))
  if (stops.some(s => s.niv === 1)) process.exitCode = 1
}
main().catch(e => { console.error(e); process.exit(1) })
