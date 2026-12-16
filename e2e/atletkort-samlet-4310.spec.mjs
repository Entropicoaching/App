// ORDRE 4310: coachens atletkort samlet efter fletning af 4302 (kost, vægt), 4303 (video) og 4306 (fremgang) ved 390 x 844.
// Opdigtet atlet: vejninger, fem kostdage, to ugers top sets og én ubesvaret video. Kostdage, kcal-snit, ugens vægt, fremgang og video
// skal stå hver præcis én gang i atletkortets fold. Mock, uret styres i prøven.
// Kør: E2E_VITE_PORT=5310 E2E_MOCK_PORT=8310 VITE_SUPABASE_URL=http://127.0.0.1:8310 node e2e/atletkort-samlet-4310.spec.mjs
// E2E_SKAERM_DIR=<mappe> gemmer billedet der i stedet for outputs/_seneste/e2e.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { ATHLETE_ID, COACH_USER, SESSION_ID, EXERCISE_ID, buildSeed, kostPakkeTilAtlet } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const DIR = process.env.E2E_SKAERM_DIR || OUT_DIR
mkdirSync(DIR, { recursive: true })
const BAENK = '66666666-0000-4000-8000-000000004310'
const DOED = '66666666-0000-4000-8000-000000014310'
const NU = new Date('2026-12-15T09:00:00+01:00')
const BASE = new Date('2026-12-09T09:00:00+01:00')

let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
const flad = t => t.replace(/\s+/g, ' ').trim()

// Opdigtede vejninger: ugen før 82,4 kg hver dag, denne uge seks vejninger.
const UGEN_FOER = ['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08'].map(d => [d, 82.4])
const VEJNINGER = [['2026-12-09', 82.0], ['2026-12-10', 81.8], ['2026-12-11', 81.6], ['2026-12-13', 81.4], ['2026-12-14', 81.2], ['2026-12-15', 81.0]]
// Fem loggede kostdage, snit 11.750 / 5 = 2.350 kcal.
const MAALTIDER = [['2026-12-09', 2000], ['2026-12-10', 1500], ['2026-12-10', 1000], ['2026-12-11', 2400], ['2026-12-13', 2500], ['2026-12-15', 2350]]
const KOSTLINJE = 'Kost: 5 af 7 dage logget, snit 2.350 kcal'
const FORVENTET = [['Squat', 'Sidst 150 kg × 3 · +2,5 kg fra sidste uge'], ['Bænkpres', 'Sidst 100 kg × 3 · +1 rep fra sidste uge'],
  ['Dødløft', 'Sidst 180 kg × 2 · +2,5 kg fra sidste uge']]
// To tidligere uger (ældste først): squat, bænkpres, dødløft.
const UGER = [2, 1]
const SQUAT = [[147.5, 3], [150, 3]]
const BAENKP = [[100, 2], [100, 3]]
const DOEDL = [[177.5, 2], [180, 2]]

// Mandag i ugen for n uger siden (ud fra det styrede ur), kl. 17 UTC, plus dage.
function dato(ugerSiden, dage = 0) {
  const d = new Date('2026-12-15T17:00:00Z')
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - 7 * ugerSiden + dage)
  return d.toISOString()
}

// Tæller synlige blade i folden, hvis tekst matcher.
const taelSynlige = (kort, kilde) => kort.evaluate((root, src) => {
  const re = new RegExp(src, 'i')
  return [...root.querySelectorAll('*')].filter(el => el.offsetParent !== null &&
    [...el.childNodes].some(n => n.nodeType === 3 && re.test(n.textContent || ''))).length
}, kilde)

function seed() {
  const s = buildSeed({ now: BASE })
  s.tables.sessions[0].title = 'Dag 1 — Tunge løft'
  s.tables.exercises = [
    { id: EXERCISE_ID, session_id: SESSION_ID, name: 'Squat top set', sets: 1, reps: '3', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 152.5 },
    { id: BAENK, session_id: SESSION_ID, name: 'Bænkpres top set', sets: 1, reps: '3', intensity: 'RPE 8', note: null, exercise_order: 2, recommended_weight: 102.5 },
    { id: DOED, session_id: SESSION_ID, name: 'Dødløft top set', sets: 1, reps: '2', intensity: 'RPE 8', note: null, exercise_order: 3, recommended_weight: 182.5 },
  ]
  const logs = []
  let n = 0
  const tidligere = (navn, ugerSiden, kg, reps) => {
    const id = `66666666-4310-4310-8310-${String(++n).padStart(12, '0')}`
    s.tables.exercises.push({ id, session_id: `55555555-4310-4310-8310-${String(ugerSiden).padStart(12, '0')}`, name: navn, sets: 1, reps: String(reps), intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: kg })
    logs.push({ id: `77777777-4310-4310-8310-${String(n).padStart(12, '0')}`, exercise_id: id, athlete_id: ATHLETE_ID, set_number: 1, weight: kg, reps_completed: reps,
      note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: dato(ugerSiden, 1) })
  }
  UGER.forEach((u, i) => { tidligere('Squat top set', u, ...SQUAT[i]); tidligere('Bænkpres top set', u, ...BAENKP[i]); tidligere('Dødløft top set', u, ...DOEDL[i]) })
  s.tables.exercise_logs = logs
  s.tables.weight_logs = [...UGEN_FOER, ...VEJNINGER].map(([dag, kg], i) => ({ id: `vejning-4310-${i}`, athlete_id: ATHLETE_ID, weight: kg, logged_at: dag, created_at: `${dag}T07:00:00.000Z` }))
  kostPakkeTilAtlet(s.tables, { now: BASE })
  s.tables.meal_logs = [...(s.tables.meal_logs ?? []), ...MAALTIDER.map(([dag, kcal], i) => ({ id: `00000000-0000-4000-8000-00000004310${i}`,
    athlete_id: ATHLETE_ID, date: dag, meal: 'Opdigtet måltid', kcal, protein: 40, carb: 200, fat: 60, created_at: `${dag}T12:00:00.000Z` }))]
  // Én ubesvaret video (14. dec.).
  s.tables.video_analyses = [{ id: '43102222-2222-4222-8222-000000000001', athlete_id: ATHLETE_ID, lift: 'squat', variation: 'competition_squat',
    load_kg: 101, reps_count: 3, status: 'draft', source_mode: 'athlete_submission', analysis_state: null, created_at: '2026-12-14T17:30:00.000Z' }]
  return s
}

const vite = await startVite(); const browser = await launchBrowser()
try {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  mock.setClock?.(NU.toISOString())
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
    await ctx.addInitScript(({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    }, { id: ATHLETE_ID })
    const page = await ctx.newPage(); page.setDefaultTimeout(15000)
    const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
    await page.clock.setFixedTime(NU)
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-coach-idag]').first().waitFor({ state: 'visible', timeout: 30000 })
    await page.waitForTimeout(1000)
    await page.locator('details[data-u11-flere] > summary[aria-label="Flere tal for Testatlet"]').first().click()
    const fold = page.locator('[data-u11-flere]').first()
    await fold.locator('[data-coach-athlete-workspace]').first().waitFor({ state: 'attached', timeout: 20000 })
    await page.locator('[data-coach-kost-uge]').first().waitFor({ timeout: 15000 }).catch(() => {})
    await page.locator('[data-coach-fremgang]').first().waitFor({ timeout: 15000 }).catch(() => {})
    await page.locator('[data-coach-atletkort-video]').first().waitFor({ timeout: 15000 }).catch(() => {})
    await page.waitForTimeout(800)
    const tekst = flad(await fold.innerText())
    console.log('FOLD', tekst)
    const antal = {
      kostdage: await taelSynlige(fold, '\\d ?(af|/) ?7 (dage|kostdage)|kostdage'),
      kcalSnit: await taelSynlige(fold, '2\\.350 kcal'),
      ugensVaegt: await taelSynlige(fold, 'kg lavere end ugen før|Vægttrend'),
      checkIn: await taelSynlige(fold, 'check-?in'),
      // Ordre 4317: videolinjen står over folden i atletens række (samme li), med samme ord som Kræver dig.
      video: await taelSynlige(fold.locator('xpath=..'), 'Video venter på feedback'),
    }
    console.log('TAELLING', JSON.stringify(antal))
    kraev(antal.kostdage === 1, `kostdage står én gang (${antal.kostdage})`)
    kraev(antal.kcalSnit === 1, `kcal-snit står én gang (${antal.kcalSnit})`)
    kraev(antal.ugensVaegt === 1, `ugens vægt står én gang (${antal.ugensVaegt})`)
    kraev(antal.checkIn <= 1, `check-in står højst én gang (${antal.checkIn})`)
    kraev(antal.video === 1, `video står én gang (${antal.video})`)
    kraev(tekst.includes(KOSTLINJE), `kostlinjen "${KOSTLINJE}" findes`)
    kraev(tekst.includes('Vægttrend: 0,9 kg lavere end ugen før'), 'vægtlinjen findes')
    kraev(!/Video venter/.test(tekst), 'videolinjen gentages ikke inde i folden (ordre 4317)')
    const vIdx = tekst.indexOf('Vægttrend:'), kIdx = tekst.indexOf(KOSTLINJE)
    kraev(kIdx > vIdx, 'kostlinjen står under vægtlinjen')
    let forrige = kIdx
    for (const [navn, linje] of FORVENTET) {
      const idx = tekst.indexOf(`${navn}: ${linje}`)
      kraev(idx > forrige, `fremgang "${navn}: ${linje}" står under kostlinjen`)
      kraev(tekst.split(`${navn}: Sidst`).length === 2, `${navn} står præcis én gang`)
      if (idx >= 0) forrige = idx
    }
    kraev(await page.locator('[data-coach-fremgang]').count() === 3, 'tre fremgangslinjer')
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning ved 390 px')
    kraev(sidefejl.length === 0, `ingen sidefejl ${sidefejl.join(' | ')}`)
    const midt = page.locator('[data-coach-fremgang]').nth(1)
    if (await midt.count()) await midt.evaluate(el => el.scrollIntoView({ block: 'center' }))
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(DIR, 'efter-atletkort-samlet-390.png') })
    await ctx.close()
  } finally { await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: atletkort samlet 4310')
