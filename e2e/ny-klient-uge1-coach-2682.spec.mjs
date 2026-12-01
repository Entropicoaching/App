// ORDRE 2682: coachen ser en ny klients foerste uge (atletside, Beskeder/ugebrev, Ugerapport, Kost) med naesten ingen historik (mock, 390x844, Chromium, lys og moerk, syntetisk data).
// Hvert brud noteres som STOP (niveau 1 brud, 2 forvirrer, 3 smag): tomme tal, "0 af 0", NaN, undefined, sammenligning med en forrige uge, der ikke findes.
// Egen koersel: E2E_VITE_PORT=5282 E2E_MOCK_PORT=8982 VITE_SUPABASE_URL=http://127.0.0.1:8982 node e2e/ny-klient-uge1-coach-2682.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const MAIL = 'klient@e2e.test'
const DAY = 86400000
const stops = []
const stop = (niv, hvor, tekst) => { stops.push({ niv, hvor, tekst }); console.log(`STOP ${niv} [${hvor}] ${tekst}`) }
const uuid = n => `68200000-0000-4000-8000-${String(n).padStart(12, '0')}`
const NU = new Date('2026-12-12T10:00:00+01:00') // lørdag; uge 1 startede mandag 7. dec.
const dato = dage => new Date(NU.getTime() - dage * DAY).toISOString().slice(0, 10)
const tekst = async page => (await page.locator('body').innerText()).replace(/\s+/g, ' ')
const BRUD = /NaN|undefined|\bnull\b|Infinity|\b0 af 0\b|\[object/

async function trin(page, navn, niv, fn) {
  try { await fn(); console.log(`OK ${navn}`); return true }
  catch (e) {
    stop(niv, navn, String(e.message).split('\n')[0].slice(0, 220))
    try { await page.screenshot({ path: join(OUT_DIR, `2682-stop-${navn.replace(/\W+/g, '-')}.png`) }) } catch { /* ignoreret */ }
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
function gentagelser(t) {
  const dup = new Set()
  for (const s of t.split(/(?<=[.!?])\s+/)) if (s.length > 30 && t.split(s).length > 2) dup.add(s.slice(0, 60))
  return [...dup]
}

async function main() {
  const seed = buildSeed(); const t = seed.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
  for (const n of ['messages', 'weight_logs', 'meal_logs']) t[n] = []
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []
  try {
    for (const tema of ['lys', 'moerk']) {
      const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: tema === 'lys' ? 'light' : 'dark' })
      const coach = await cctx.newPage(); coach.setDefaultTimeout(9000); coach.on('pageerror', e => fejl.push(`${tema}: ${e.message}`))
      await coach.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
      await coach.clock.setFixedTime(NU)
      await login(coach, COACH_USER)
      if (tema === 'lys') {
        await trin(coach, 'coach-opret-klient', 1, async () => {
          await coach.getByRole('button', { name: /Ny atlet/i }).first().click({ timeout: 15000 })
          await coach.getByPlaceholder('For- og efternavn').fill('Testklient')
          await coach.getByPlaceholder('email@eksempel.dk').fill(MAIL)
          await coach.getByRole('button', { name: 'Opret nu', exact: true }).click()
          await coach.getByRole('button', { name: 'Kopiér invitation' }).waitFor({ timeout: 10000 })
        })
        const klient = mock.table('athletes').find(a => a.email === MAIL)
        if (!klient) throw new Error('klienten blev ikke oprettet')
        // 2692: klienten har meldt sig til (tilknyttet login), som i produktion efter invitationen.
        klient.user_id = uuid(900)
        // Uge 1 (startet 6 dage siden): to pas, det foerste logget, tre dagsformer, to vaegte, tre kostdage.
        mock.table('weeks').push({ id: uuid(100), athlete_id: klient.id, week_number: 1, block_name: 'Base', start_date: dato(5), coach_note: 'Syntetisk note' })
        mock.table('sessions').push({ id: uuid(101), week_id: uuid(100), title: 'Dag 1 Squat', session_order: 1, weekday: 0, athlete_rating: null, athlete_comment: null })
        mock.table('sessions').push({ id: uuid(103), week_id: uuid(100), title: 'Dag 2 Bænk', session_order: 2, weekday: 3, athlete_rating: null, athlete_comment: null })
        mock.table('exercises').push({ id: uuid(102), session_id: uuid(101), name: 'Squat', sets: 3, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 60 })
        mock.table('exercises').push({ id: uuid(104), session_id: uuid(103), name: 'Bænkpres', sets: 3, reps: '5', intensity: 'RPE 7', note: null, exercise_order: 1, recommended_weight: 50 })
        for (let i = 1; i <= 3; i++) mock.table('exercise_logs').push({ id: uuid(200 + i), exercise_id: uuid(102), athlete_id: klient.id, set_number: i, weight: 60, reps_completed: 5, note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: new Date(NU.getTime() - 5 * DAY).toISOString() })
        for (const d of [5, 3, 1]) mock.table('readiness_logs').push({ id: uuid(300 + d), athlete_id: klient.id, logged_date: dato(d), sleep_hours: 7, energy: 4, motivation: 4, stress: 2, soreness_level: 2, sore_zones: null, readiness_score: 75 })
        for (const d of [5, 1]) mock.table('weight_logs').push({ id: uuid(400 + d), athlete_id: klient.id, weight: 62.5, logged_at: new Date(NU.getTime() - d * DAY).toISOString() })
        for (const d of [4, 2, 1]) for (const [i, [meal, kcal, protein]] of [['Frokost', 700, 40], ['Aftensmad', 900, 50]].entries()) mock.table('meal_logs').push({ id: uuid(500 + d * 10 + i), athlete_id: klient.id, meal, kcal, protein, carb: 80, fat: 25, date: dato(d) })
        await coach.goto(APP_URL)
      }
      await trin(coach, `${tema}-aabn-atlet`, 1, async () => {
        await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().click({ timeout: 20000 })
        await coach.waitForTimeout(1500)
        const knapper = await coach.getByRole('button').evaluateAll(els => els.map(e => (e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ')).filter(Boolean))
        console.log(`KNAPPER ${tema}:`, JSON.stringify(knapper))
        console.log(`ATLETSIDE ${tema}:`, (await tekst(coach)).slice(0, 1500))
      })
      await coach.screenshot({ path: join(OUT_DIR, `2682-${tema}-atletside.png`) })
      for (const fane of (process.env.FANER || 'Beskeder,Kost & mål,Oversigt').split(',')) {
        await trin(coach, `${tema}-${fane}`, 1, async () => {
          const k = coach.getByRole('button', { name: new RegExp(`^${fane.replace('&', '\\&')}`) }).first()
          await k.click({ timeout: 8000 }); await coach.waitForTimeout(2200)
          const tk = await tekst(coach)
          console.log(`FANE ${tema} ${fane}:`, tk.slice(0, 2600))
          if (BRUD.test(tk)) stop(1, `${tema}-${fane}`, `brud i teksten: ${(tk.match(BRUD) || [])[0]}`)
          if (fane === 'Oversigt' && /lå under planen/.test(tk)) stop(2, `${tema}-${fane}`, 'Oversigt dømmer en igangværende uge som "lå under planen"')
          const g = gentagelser(tk); if (g.length) stop(2, `${tema}-${fane}`, `gentaget tekst: ${g.join(' | ')}`)
          await ingenScroll(coach, `${tema}-${fane}`)
          await coach.screenshot({ path: join(OUT_DIR, `2682-${tema}-${fane.replace(/\W+/g, '')}.png`) })
        })
      }
      await trin(coach, `${tema}-ugebrev`, 1, async () => {
        await coach.getByRole('button', { name: /^Beskeder/ }).first().click(); await coach.waitForTimeout(1500)
        await coach.getByRole('button', { name: /Lav udkast til ugebrev/ }).first().click({ timeout: 8000 }); await coach.waitForTimeout(2500)
        const ta = coach.locator('textarea').first()
        const brev = (await ta.count()) ? await ta.inputValue() : ''
        const tk = await tekst(coach)
        console.log(`UGEBREV ${tema}:`, JSON.stringify(brev))
        console.log(`UGEBREV-SIDE ${tema}:`, tk.slice(tk.indexOf('Samtale med atleten'), tk.indexOf('Samtale med atleten') + 2200))
        if (BRUD.test(brev)) stop(1, `${tema}-ugebrev`, `brud i brevet: ${(brev.match(BRUD) || [])[0]}`)
        if ((brev.match(/for lidt til et ugesnit/g) || []).length > 1) stop(3, `${tema}-ugebrev`, 'ugebrevet siger "for lidt til et ugesnit" mere end én gang')
        await ingenScroll(coach, `${tema}-ugebrev`)
        await coach.screenshot({ path: join(OUT_DIR, `2682-${tema}-ugebrev.png`) })
      })
      await trin(coach, `${tema}-ugerapport`, 1, async () => {
        await coach.goto(APP_URL)
        await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().waitFor({ timeout: 20000 })
        await coach.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true }))
        await coach.waitForTimeout(1500)
        const fold = coach.locator('details[data-coach-fold="ugerapport"]')
        console.log(`UGERAPPORT-FOLD ${tema}:`, await fold.count())
        const tk = (await coach.locator('body').innerText()).replace(/\s+/g, ' ')
        console.log(`FORSIDE-ALLE-FOLDE ${tema}:`, tk.slice(0, 3500))
        if (/Ugerne følger planen/.test(tk)) stop(1, `${tema}-uge-for-uge`, 'Uge for uge siger "Ugerne følger planen" for en klient uden afsluttede uger')
        if (!/Ingen afsluttede uger med data endnu/.test(tk)) stop(1, `${tema}-uge-for-uge`, 'Uge for uge mangler beskeden om, at der ingen afsluttede uger er endnu')
        // 2686: ingen uger eller dage fra tiden foer klientens start (uge 1 startede 7. dec.).
        if (/uge 4[6-9] til uge 49|uge 46/.test(tk)) stop(1, `${tema}-uge-for-uge-start`, 'Uge for uge tæller uger før klientens start')
        console.log(`TILKNYTTET ${tema}: Ikke tilknyttet ${/Ikke tilknyttet/.test(tk)}; ${(tk.match(/Ingen log i \d+ dage?/g) || ['ingen Ingen-log-linje']).join(' | ')}`)
        if (/Ikke tilknyttet/.test(tk)) stop(1, `${tema}-tilknyttet`, 'forsiden siger Ikke tilknyttet trods tilknyttet login')
        const traening = tk.match(/Træningslog [\d-]+ – [\d-]+: (\d+)\/(\d+) dage registreret/)
        console.log(`TRAENINGSLOG ${tema}:`, traening ? traening[0] : 'ingen linje')
        if (traening && Number(traening[2]) > 6) stop(1, `${tema}-dage-for-start`, `træningsloggen tæller ${traening[2]} dage, klienten startede for 6 dage siden`)
        if (!/Pas logget: 1 af 2 planlagte/.test(tk)) stop(1, `${tema}-forside-pas`, 'forsiden viser ikke "Pas logget: 1 af 2 planlagte"')
        if (BRUD.test(tk)) stop(1, `${tema}-ugerapport`, `brud i teksten: ${(tk.match(BRUD) || [])[0]}`)
        await coach.screenshot({ path: join(OUT_DIR, `2682-${tema}-forside.png`), fullPage: true })
      })
      await cctx.close()
    }
    if (fejl.length) stop(1, 'browserfejl', fejl.join(' | ').slice(0, 300))
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
  console.log('\nSTOPS:', JSON.stringify(stops, null, 1))
  if (stops.some(s => s.niv === 1)) process.exitCode = 1
}
main().catch(e => { console.error(e); process.exit(1) })
