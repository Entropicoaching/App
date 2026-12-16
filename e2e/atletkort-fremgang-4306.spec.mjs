// ORDRE 4306: coachens atletkort viser samme top set fremgang som atleten ser på Hjem (4300), én linje pr. løft under
// kostlinjen (4297), uden at coachen åbner programmet. Mock, opdigtet løfter med 6 ugers top sets (samme data som 4300).
// Kør: E2E_VITE_PORT=5306 E2E_MOCK_PORT=8306 VITE_SUPABASE_URL=http://127.0.0.1:8306 node e2e/atletkort-fremgang-4306.spec.mjs
// E2E_SKAERM_DIR=<mappe> gemmer skærmbillederne der i stedet for outputs/_seneste/e2e.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { ATHLETE_ID, ATHLETE_USER, COACH_USER, SESSION_ID, EXERCISE_ID, buildSeed, kostPakkeTilAtlet } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const DIR = process.env.E2E_SKAERM_DIR || OUT_DIR
mkdirSync(DIR, { recursive: true })
const BAENK = '66666666-0000-4000-8000-000000004300'
const DOED = '66666666-0000-4000-8000-000000014300'
const ROW = '66666666-0000-4000-8000-000000024300'

let fejl = 0
const vent = async (f, ms = 20000) => { const slut = Date.now() + ms; while (Date.now() < slut) { if (await f()) return true; await new Promise(r => setTimeout(r, 200)) } return false }
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }

// Mandag i ugen for n uger siden (dansk kalender), kl. 17 UTC, plus dage.
function dato(ugerSiden, dage = 0) {
  const idag = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
  const d = new Date(`${idag}T17:00:00Z`)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - 7 * ugerSiden + dage)
  return d.toISOString()
}

// Seks tidligere uger: squat 140 til 150, bænkpres 95 til 100, dødløft 170 til 180 (ældste først).
const UGER = [6, 5, 4, 3, 2, 1]
const SQUAT = [[140, 3], [142.5, 3], [142.5, 4], [145, 3], [147.5, 3], [150, 3]]
const BAENKP = [[95, 3], [95, 4], [97.5, 3], [97.5, 3], [100, 2], [100, 3]]
const DOEDL = [[170, 2], [172.5, 2], [175, 2], [175, 3], [177.5, 2], [180, 2]]

function seed() {
  const s = buildSeed()
  s.tables.sessions[0].title = 'Dag 1 — Tunge løft'
  s.tables.exercises = [
    { id: EXERCISE_ID, session_id: SESSION_ID, name: 'Squat top set', sets: 1, reps: '3', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 152.5 },
    { id: BAENK, session_id: SESSION_ID, name: 'Bænkpres top set', sets: 1, reps: '3', intensity: 'RPE 8', note: null, exercise_order: 2, recommended_weight: 102.5 },
    { id: DOED, session_id: SESSION_ID, name: 'Dødløft top set', sets: 1, reps: '2', intensity: 'RPE 8', note: null, exercise_order: 3, recommended_weight: 182.5 },
    { id: ROW, session_id: SESSION_ID, name: 'Roning', sets: 3, reps: '10', intensity: 'RPE 7', note: null, exercise_order: 4, recommended_weight: 60 },
  ]
  // Tidligere ugers øvelser har egne id'er (andre uger har andre id'er) og samme navne.
  const logs = []
  let n = 0
  const tidligere = (navn, ugerSiden, kg, reps, ekstra = {}) => {
    const id = `66666666-4300-4300-8300-${String(++n).padStart(12, '0')}`
    s.tables.exercises.push({ id, session_id: `55555555-4300-4300-8300-${String(ugerSiden).padStart(12, '0')}`, name: navn, sets: 1, reps: String(reps), intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: kg })
    logs.push({ id: `77777777-4300-4300-8300-${String(n).padStart(12, '0')}`, exercise_id: id, athlete_id: ATHLETE_ID, set_number: 1, weight: kg, reps_completed: reps,
      note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: dato(ugerSiden, 1), ...ekstra })
  }
  UGER.forEach((u, i) => {
    // Uge 3 i squat er krydset af i enkel visning (planens tal med "Pas lavet"-mærket).
    tidligere('Squat top set', u, ...SQUAT[i], u === 3 ? { note: 'Pas lavet' } : {})
    tidligere('Bænkpres top set', u, ...BAENKP[i])
    tidligere('Dødløft top set', u, ...DOEDL[i])
  })
  // Roning har kun én uges log: ingen fremgangslinje.
  tidligere('Roning', 1, 60, 10)
  s.tables.exercise_logs = logs
  // 4297: opdigtede måltider de sidste dage, så kostlinjen står i kortet og fremgangen kan ses under den.
  const dag = n => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date(Date.now() - n * 864e5))
  kostPakkeTilAtlet(s.tables)
  s.tables.meal_logs = [...(s.tables.meal_logs ?? []), ...[[1, 2400], [2, 2300]].map(([n, kcal], i) => ({ id: `00000000-0000-4000-8000-00000004306${i}`,
    athlete_id: ATHLETE_ID, date: dag(n), meal: 'Opdigtet måltid', kcal, protein: 40, carb: 200, fat: 60, created_at: `${dag(n)}T12:00:00.000Z` }))]
  return s
}

async function logInd(browser, user, enkel) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  await ctx.addInitScript(({ id, enkel }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    if (enkel) localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
  }, { id: ATHLETE_ID, enkel })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page, sidefejl }
}

const flad = t => t.replace(/\s+/g, ' ').trim()
// Samme tal som atleten ser ved top settet på Hjem (4300).
const FORVENTET = [[EXERCISE_ID, 'Squat', 'Sidst 150 kg × 3 · +2,5 kg fra sidste uge'], [BAENK, 'Bænkpres', 'Sidst 100 kg × 3 · +1 rep fra sidste uge'],
  [DOED, 'Dødløft', 'Sidst 180 kg × 2 · +2,5 kg fra sidste uge']]

const vite = await startVite(); const browser = await launchBrowser()
try {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  try {
    // 1. Atleten: linjerne på Hjem i enkel visning (grundlaget coachen skal se det samme som).
    const atletLinjer = {}
    const a = await logInd(browser, ATHLETE_USER, true)
    try {
      const pas = a.page.locator(`[data-enkel-visning] [data-enkel-pas="${SESSION_ID}"]`).first()
      await pas.waitFor({ state: 'visible', timeout: 30000 })
      await pas.locator(`[data-enkel-fremgang-top="${EXERCISE_ID}"]`).first().waitFor({ state: 'attached', timeout: 20000 }).catch(() => {})
      for (const [ex, navn] of FORVENTET) {
        const l = pas.locator(`[data-enkel-fremgang-top="${ex}"] summary`)
        atletLinjer[navn] = await l.count() ? flad((await l.first().innerText()).split('\n')[0]) : null
        console.log(`ATLET ${navn}: "${atletLinjer[navn]}"`)
      }
      kraev(a.sidefejl.length === 0, `ingen sidefejl hos atleten ${a.sidefejl.join(' | ')}`)
      await a.page.screenshot({ path: join(DIR, 'atletkort-fremgang-4306-atlet-390.png') })
    } finally { await a.ctx.close() }

    // 2. Coachen: forsidens atletkort (Flere tal) viser én linje pr. løft under kostlinjen, uden at åbne programmet.
    const c = await logInd(browser, COACH_USER, false)
    try {
      await c.page.locator('[data-coach-idag]').first().waitFor({ state: 'visible', timeout: 30000 })
      await c.page.waitForTimeout(1000)
      await c.page.locator('details[data-u11-flere] > summary[aria-label="Flere tal for Testatlet"]').first().click()
      const kort = c.page.locator('[data-u11-flere] [data-coach-athlete-workspace]').first()
      await kort.waitFor({ state: 'attached', timeout: 20000 })
      const kom = await vent(async () => await c.page.locator('[data-coach-fremgang]').count() > 0, 15000)
      kraev(kom, 'atletkortet har fremgangslinjer')
      const tekst = flad(await kort.innerText())
      console.log('ATLETKORT', tekst.slice(0, 500))
      const kostIdx = tekst.search(/Kost: \d af 7 dage logget/)
      kraev(kostIdx >= 0, 'kostlinjen fra 4297 står i kortet')
      let forrige = kostIdx
      for (const [, navn, linje] of FORVENTET) {
        const hel = `${navn}: ${linje}`
        const idx = tekst.indexOf(hel)
        kraev(idx >= 0, `coachen ser "${hel}"`)
        kraev(idx > forrige, `${navn} står under kostlinjen og i rækkefølge`)
        if (idx >= 0) forrige = idx
        const coachLinje = idx >= 0 ? tekst.slice(idx + navn.length + 2, idx + hel.length) : null
        kraev(atletLinjer[navn] === linje && coachLinje === atletLinjer[navn], `${navn}: samme tal hos atlet ("${atletLinjer[navn]}") og coach ("${coachLinje}")`)
      }
      kraev(!/Roning: Sidst/.test(tekst), 'roning med kun én uges log giver ingen linje')
      const linjer = c.page.locator('[data-coach-fremgang]')
      kraev(await linjer.count() === 3, `tre fremgangslinjer (fandt ${await linjer.count()})`)
      for (let i = 0; i < await linjer.count(); i++) {
        kraev(await linjer.nth(i).evaluate(el => el.getBoundingClientRect().height <= 48 && el.scrollWidth <= el.clientWidth + 1), `linje ${i + 1} er kort og uden afkortning ved 390 px`)
      }
      kraev(await c.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning hos coachen')
      kraev(c.sidefejl.length === 0, `ingen sidefejl hos coachen ${c.sidefejl.join(' | ')}`)
      // Billedet viser kostlinjen og de tre fremgangslinjer (kontrol 4306: billedet tages af kortet selv, ikke af skærmen).
      await c.page.setViewportSize({ width: 390, height: 1600 })
      await linjer.nth(2).scrollIntoViewIfNeeded()
      await c.page.waitForTimeout(300)
      await kort.screenshot({ path: join(DIR, 'efter-atletkort-fremgang-390.png') })
    } finally { await c.ctx.close() }
  } finally { await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: atletkort top set fremgang 4306')
