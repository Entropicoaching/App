// ORDRE 4300: løfteren ser top set fremgang over uger på Hjem i enkel visning (mock, syntetiske data).
// Prioritet 5 i overdragelsen 14. dec.: "Træning: fremgang og top set". Marc 28. nov.: gør Entropi Coaching bedre.
// En opdigtet løfter med 6 ugers loggede top sets i squat, bænkpres og dødløft åbner Hjem ved 390 × 844. Ved hvert
// top set står én kort linje med seneste top set og ændringen siden ugen før; ét tryk folder ugerne ud med kg × reps.
// Et løft med kun én uges log viser intet. Krydser atleten dagens top set af (kg-feltet, 4286), står den nye uge øverst
// med det samme og tælles én gang; et afkrydset sæt bærer mærket "Pas lavet" og tæller som løftet (kontrol 4300).
// Kør: E2E_VITE_PORT=5300 E2E_MOCK_PORT=8300 VITE_SUPABASE_URL=http://127.0.0.1:8300 node e2e/traening-fremgang-4300.spec.mjs
// E2E_SKAERM_DIR=<mappe> gemmer skærmbillederne der i stedet for outputs/_seneste/e2e.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { ATHLETE_ID, ATHLETE_USER, COACH_USER, SESSION_ID, EXERCISE_ID, buildSeed } from './fixtures.mjs'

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

const iSyne = loc => loc.evaluate(el => { const r = el.getBoundingClientRect()
  if (!(r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight)) return false
  const ram = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!ram && (ram === el || el.contains(ram)) })

const vite = await startVite(); const browser = await launchBrowser()
try {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  try {
    const { ctx, page, sidefejl } = await logInd(browser, ATHLETE_USER, true)
    try {
      const pas = page.locator(`[data-enkel-visning] [data-enkel-pas="${SESSION_ID}"]`).first()
      await pas.waitFor({ state: 'visible', timeout: 30000 })
      const linje = ex => pas.locator(`[data-enkel-fremgang-top="${ex}"]`)
      const kom = await linje(EXERCISE_ID).first().waitFor({ state: 'attached', timeout: 20000 }).then(() => true, () => false)
      kraev(kom, 'squat top set har en fremgangslinje')
      await page.waitForTimeout(500)
      await page.screenshot({ path: join(DIR, 'fremgang-390.png'), fullPage: false })

      // 1. Én kort linje pr. løft: seneste top set og ændringen siden ugen før.
      const forventet = [[EXERCISE_ID, 'Squat', /150 kg × 3/, /\+2,5 kg/], [BAENK, 'Bænkpres', /100 kg × 3/, /\+1 rep/], [DOED, 'Dødløft', /180 kg × 2/, /\+2,5 kg/]]
      for (const [ex, navn, top, aendring] of forventet) {
        const l = linje(ex)
        const findes = await l.count() === 1
        kraev(findes, `${navn}: én fremgangslinje`)
        if (!findes) continue
        const tekst = (await l.locator('summary').innerText()).trim()
        console.log(`MAAL ${navn}: "${tekst}"`)
        kraev(top.test(tekst), `${navn}: linjen viser seneste top set (${top})`)
        kraev(aendring.test(tekst) && /sidste uge/.test(tekst), `${navn}: linjen viser ændringen fra sidste uge (${aendring})`)
        kraev(await l.evaluate(el => el.querySelector('summary').getBoundingClientRect().height <= 48), `${navn}: linjen er én kort linje`)
        kraev(await l.evaluate(el => { const t = el.querySelector('summary span'); return t.scrollWidth <= t.clientWidth }), `${navn}: linjen står helt uden afkortning ved 390 px`)
        kraev(await l.evaluate(el => !el.open), `${navn}: ugerne er foldet sammen fra start`)
      }
      kraev(await linje(ROW).count() === 0, 'roning med kun én uges log viser ingen fremgangslinje')

      // 2. Atleten krydser dagens top set af med 152,5 kg: linjen viser den nye uge med det samme, sættet tælles én gang.
      const kg = pas.locator(`[data-enkel-top-kg="${EXERCISE_ID}"]`)
      await kg.fill('152,5')
      await pas.locator(`[data-enkel-saet-bokse="${EXERCISE_ID}"] [data-enkel-saet="1"]`).click()
      const ny = await vent(async () => /Sidst 152,5 kg × 3 · \+2,5 kg fra sidste uge/.test(await linje(EXERCISE_ID).locator('summary').innerText()))
      kraev(ny, `efter kryds viser linjen dagens top set (${(await linje(EXERCISE_ID).locator('summary').innerText()).split('\n')[0]})`)
      kraev(mock.table('exercise_logs').filter(r => r.exercise_id === EXERCISE_ID).length === 1, 'dagens top set er gemt én gang')

      // 3. Ét tryk folder ugerne ud: kg og reps for de seneste uger, nyeste først.
      const squat = linje(EXERCISE_ID)
      if (await squat.count() === 1) {
        await squat.locator('summary').scrollIntoViewIfNeeded()
        await squat.locator('summary').click()
        const uger = squat.locator('[data-enkel-fremgang-uge]')
        const antal = await uger.count()
        kraev(antal === 7, `ét tryk viser 7 uger, også denne uge og den afkrydsede uge (fandt ${antal})`)
        const tekster = await uger.allInnerTexts()
        console.log('MAAL squat uger:', JSON.stringify(tekster))
        kraev(/152,5 kg × 3/.test(tekster[0] ?? '') && /150 kg × 3/.test(tekster[1] ?? '') && /140 kg × 3/.test(tekster.at(-1) ?? ''), 'ugerne står nyeste først med kg × reps')
        kraev(tekster.some(t => /145 kg × 3/.test(t)), 'den afkrydsede uge (145 kg × 3) står med')
        await page.waitForTimeout(800)
        kraev(await iSyne(uger.first()), 'første uge ses efter ét tryk')
        kraev(await iSyne(uger.last()), 'ældste uge ses efter ét tryk, ikke under "Pas lavet"')
        await squat.locator('summary').screenshot({ path: join(DIR, 'fremgang-linje-390.png') }).catch(() => {})
        await page.screenshot({ path: join(DIR, 'efter-fremgang-390.png'), fullPage: false })
      }
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning')
      kraev(sidefejl.length === 0, `ingen sidefejl hos atleten ${sidefejl.join(' | ')}`)
    } finally { await ctx.close() }

    // 4. Coachen: Hjem uden enkel visning er uændret og uden sidefejl.
    const c = await logInd(browser, COACH_USER, false)
    try {
      await c.page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click({ timeout: 30000 })
      await c.page.waitForTimeout(1500)
      kraev(await c.page.locator('[data-enkel-fremgang-top]').count() === 0, 'coachens visning har ingen enkel-linje')
      kraev(c.sidefejl.length === 0, `ingen sidefejl hos coachen ${c.sidefejl.join(' | ')}`)
    } finally { await c.ctx.close() }
  } finally { await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: top set fremgang over uger 4300')
