// ORDRE 4411: "Justér næste uge" laver ugen, hvis den mangler, ved 390 x 844 som coach. Tre opdigtede atleter, mock,
// uret styres (mandag 21. dec. 2026, ugen 14.-20. dec. er slut). Atlet A har INGEN uge fra 21. dec.; ugen laves med
// den eksisterende vej bag Næste træningsuge (kopi af ugen 14. dec.), og forslaget står straks ved Squat top set.
// Kør: E2E_VITE_PORT=5197 E2E_MOCK_PORT=8997 VITE_SUPABASE_URL=http://127.0.0.1:8997 node -r C:/Users/nugga/Hara/ordrer/koe/4405-lav.cjs e2e/ugereview-laver-4411.spec.mjs
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { ATHLETE_ID, COACH_USER, SESSION_ID, EXERCISE_ID, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')
const DIR = process.env.E2E_SKAERM_DIR || 'C:/Users/nugga/Hara/plan/4411'
mkdirSync(DIR, { recursive: true })
const NU = new Date('2026-12-21T09:00:00+01:00')
const B_ID = '33333333-4411-4411-8411-00000000000b', C_ID = '33333333-4411-4411-8411-00000000000c'
const BSS_ID = '66666666-4411-4411-8411-0000000000b1'
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }

function seed() {
  const s = buildSeed({ now: new Date('2026-12-14T09:00:00+01:00') })
  s.tables.athletes.push({ ...s.tables.athletes[0], id: B_ID, user_id: null, name: 'Prøveatlet B', email: 'b4411@e2e.test' },
    { ...s.tables.athletes[0], id: C_ID, user_id: null, name: 'Prøveatlet C', email: 'c4411@e2e.test' })
  s.tables.weeks.push({ ...s.tables.weeks[0], id: '44444444-4411-4411-8411-00000000000b', athlete_id: B_ID },
    { ...s.tables.weeks[0], id: '44444444-4411-4411-8411-00000000000c', athlete_id: C_ID })
  // Atlet A har kun ugen 14. dec.; næste uge (21. dec.) findes ikke.
  s.tables.exercises = [{ id: EXERCISE_ID, session_id: SESSION_ID, name: 'Squat top set', sets: 1, reps: '3', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 150 },
    { id: BSS_ID, session_id: SESSION_ID, name: 'Bulgarian split squat', sets: 3, reps: '8', intensity: 'RPE 8', note: null, exercise_order: 2, recommended_weight: 30 }]
  let n = 0
  const log = (id, kg, reps, dag, rpe) => ({ id: `77777777-4411-4411-8411-${String(++n).padStart(12, '0')}`, exercise_id: EXERCISE_ID, athlete_id: id,
    set_number: 1, weight: kg, reps_completed: reps, note: null, rpe_actual: rpe, rpe_planned: 8, skipped: false, logged_at: `${dag}T16:00:00.000Z` })
  // Atlet A: RPE 7 mod plan 8 i ugen 14.-20. dec. giver forslaget 152,5 kg.
  s.tables.exercise_logs = [log(ATHLETE_ID, 147.5, 3, '2026-12-09', 8), log(ATHLETE_ID, 150, 3, '2026-12-15', 7),
    log(B_ID, 130, 3, '2026-12-08', 8), log(B_ID, 125, 3, '2026-12-16', 9), log(C_ID, 100, 5, '2026-12-17', 8)]
  const v = ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-14', '2026-12-15', '2026-12-16']
  s.tables.weight_logs = [ATHLETE_ID, B_ID, C_ID].flatMap((id, a) => v.map((d, i) => ({ id: `vejning-4411-${a}-${i}`, athlete_id: id, weight: 82 + a * 4 - i * 0.2, logged_at: d, created_at: `${d}T07:00:00.000Z` })))
  s.tables.weekly_checkin_v1 = [
    { athlete_id: ATHLETE_ID, week_start: '2026-12-14', sleep_hours: 7.5, energy: 4, stress: 2, pain: 1, comment: 'God uge, squat føltes let', sent_at: '2026-12-20T18:00:00.000Z' },
    { athlete_id: B_ID, week_start: '2026-12-14', sleep_hours: 6, energy: 2, stress: 4, pain: 6, comment: 'Knæet gør ondt i bunden af squat', sent_at: '2026-12-20T19:00:00.000Z' },
  ]
  s.tables.meal_logs = []
  s.tables.coach_signal_actions = []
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

    const ugerA = () => mock.table('weeks').filter(w => w.athlete_id === ATHLETE_ID)
    const nyeA = () => ugerA().filter(w => w.start_date === '2026-12-21')
    kraev(nyeA().length === 0, 'før: atlet A har ingen uge fra 21. dec.')
    const sek = page.locator('section[data-ugereview]')
    await sek.first().waitFor({ timeout: 20000 })
    await sek.locator('[data-ugereview-linje-top]').click()
    await sek.locator(`li[data-ugereview-raekke="${ATHLETE_ID}"] button`).click()
    const juster = sek.locator('[data-ugereview-skaerm] [data-ugereview-juster]')
    await juster.waitFor()
    await juster.click()

    const ops = page.locator('section[data-ugereview-naeste]')
    await ops.waitFor({ timeout: 20000 })
    const ny = await page.waitForFunction(() => {
      const v = document.querySelector('section[data-ugereview-naeste]')?.getAttribute('data-ugereview-naeste-uge')
      return v && v !== 'mangler' ? v : null
    }, null, { timeout: 20000 }).then(x => x.jsonValue(), () => null)
    const nyUge = nyeA()[0]
    kraev(!!nyUge, 'ugen fra 21. dec. er lavet uden ekstra tryk')
    kraev(nyeA().length === 1, 'ugen er lavet præcis én gang')
    kraev(!!nyUge && ny === nyUge.id, `opsummeringen kender den nye uge (${ny})`)
    const nyePas = nyUge ? mock.table('sessions').filter(x => x.week_id === nyUge.id).map(x => x.id) : []
    const nySquat = mock.table('exercises').find(x => nyePas.includes(x.session_id) && x.name === 'Squat top set')
    const nyBss = mock.table('exercises').find(x => nyePas.includes(x.session_id) && x.name === 'Bulgarian split squat')
    kraev(Number(nySquat?.recommended_weight) === 150, 'den nye uge er kopi af ugen 14. dec. (Squat top set 150 kg)')
    const opsTekst = await ops.innerText()
    console.log('OPSUMMERING\n' + opsTekst)
    kraev(/Squat 152,5 kg \(\+2,5\)/.test(opsTekst), 'forslaget Squat 152,5 kg (+2,5) står i opsummeringen')
    kraev(!/findes ikke endnu/.test(opsTekst), 'ingen besked om at ugen mangler')
    kraev(!/NaN|undefined|null/.test(opsTekst), 'ingen NaN/undefined/null')
    const forslag = page.locator(`[data-ugereview-forslag="${nySquat?.id}"]`)
    const fundet = nySquat ? await forslag.waitFor({ timeout: 15000 }).then(() => true, () => false) : false
    kraev(fundet, 'den nye uge er åbnet, og forslaget står straks ved Squat top set')
    kraev(!nyBss || await page.locator(`[data-ugereview-forslag="${nyBss.id}"]`).count() === 0, 'intet forslag ved Bulgarian split squat (ikke hovedløft)')
    kraev(Number(mock.table('exercises').find(x => x.id === nySquat?.id)?.recommended_weight) === 150, 'intet ændret før coachens tryk (150 kg)')
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'ingen sidelæns rulning ved 390')
    if (fundet) {
      await forslag.evaluate(el => el.scrollIntoView({ block: 'center' }))
      await page.screenshot({ path: join(DIR, 'review-uden-uge-390.png') })
      await forslag.locator('[data-ugereview-forslag-brug]').click()
      await page.waitForTimeout(1500)
      kraev(Number(mock.table('exercises').find(x => x.id === nySquat.id)?.recommended_weight) === 152.5, 'Brug gemmer 152,5 kg på den nye uges øvelse')
      kraev(Number(mock.table('exercises').find(x => x.id === EXERCISE_ID)?.recommended_weight) === 150, 'ugen 14. dec. er ikke ændret')
    }
    await ops.evaluate(el => el.scrollIntoView({ block: 'start' }))
    await page.screenshot({ path: join(DIR, 'opsummering-ny-uge-390.png') })
    await page.waitForTimeout(1000)
    kraev(nyeA().length === 1, 'stadig præcis én uge fra 21. dec.')
    kraev(mock.table('weeks').filter(w => w.athlete_id !== ATHLETE_ID && w.start_date === '2026-12-21').length === 0, 'ingen uge lavet for andre atleter')
    kraev(sidefejl.length === 0, `ingen sidefejl ${sidefejl.join(' | ')}`)
    await ctx.close()
  } finally { await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: ugereview-laver 4411')
