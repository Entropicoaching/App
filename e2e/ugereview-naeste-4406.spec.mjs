// ORDRE 4406 KONTROL: fra coachens ugereview til justeret næste uge ved 390 x 844. Tre opdigtede atleter, mock, uret
// styres (mandag 21. dec. 2026, ugen 14.-20. dec. er slut). Atlet A har næste uge (fra 21. dec.) med Squat top set.
// Kør: E2E_VITE_PORT=5196 E2E_MOCK_PORT=8996 VITE_SUPABASE_URL=http://127.0.0.1:8996 node -r C:/Users/nugga/Hara/ordrer/koe/4405-lav.cjs e2e/ugereview-naeste-4406.spec.mjs
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { ATHLETE_ID, COACH_USER, SESSION_ID, EXERCISE_ID, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')
const DIR = process.env.E2E_SKAERM_DIR || 'C:/Users/nugga/Hara/plan/4406'
mkdirSync(DIR, { recursive: true })
const NU = new Date('2026-12-21T09:00:00+01:00')
const B_ID = '33333333-4406-4406-8406-00000000000b', C_ID = '33333333-4406-4406-8406-00000000000c'
const NAESTE_UGE = '44444444-4406-4406-8406-0000000000a2', NAESTE_PAS = '55555555-4406-4406-8406-0000000000a2'
const NAESTE_SQUAT = '66666666-4406-4406-8406-0000000000a2', NAESTE_BSS = '66666666-4406-4406-8406-0000000000b2'
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }

function seed() {
  const s = buildSeed({ now: new Date('2026-12-14T09:00:00+01:00') })
  s.tables.athletes.push({ ...s.tables.athletes[0], id: B_ID, user_id: null, name: 'Prøveatlet B', email: 'b4406@e2e.test' },
    { ...s.tables.athletes[0], id: C_ID, user_id: null, name: 'Prøveatlet C', email: 'c4406@e2e.test' })
  s.tables.weeks.push({ ...s.tables.weeks[0], id: '44444444-4406-4406-8406-00000000000b', athlete_id: B_ID },
    { ...s.tables.weeks[0], id: '44444444-4406-4406-8406-00000000000c', athlete_id: C_ID },
    { ...s.tables.weeks[0], id: NAESTE_UGE, week_number: 2, start_date: '2026-12-21' })
  s.tables.sessions.push({ ...s.tables.sessions[0], id: NAESTE_PAS, week_id: NAESTE_UGE, title: 'Dag 1 Squat' })
  s.tables.exercises = [{ id: EXERCISE_ID, session_id: SESSION_ID, name: 'Squat top set', sets: 1, reps: '3', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 150 },
    { id: NAESTE_SQUAT, session_id: NAESTE_PAS, name: 'Squat top set', sets: 1, reps: '3', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 150 },
    { id: NAESTE_BSS, session_id: NAESTE_PAS, name: 'Bulgarian split squat', sets: 3, reps: '8', intensity: 'RPE 8', note: null, exercise_order: 2, recommended_weight: 30 }]
  let n = 0
  const log = (id, kg, reps, dag, rpe) => ({ id: `77777777-4406-4406-8406-${String(++n).padStart(12, '0')}`, exercise_id: EXERCISE_ID, athlete_id: id,
    set_number: 1, weight: kg, reps_completed: reps, note: null, rpe_actual: rpe, rpe_planned: 8, skipped: false, logged_at: `${dag}T16:00:00.000Z` })
  // Atlet A: RPE 7 mod plan 8 i ugen 14.-20. dec. giver forslaget 152,5 kg.
  s.tables.exercise_logs = [log(ATHLETE_ID, 147.5, 3, '2026-12-09', 8), log(ATHLETE_ID, 150, 3, '2026-12-15', 7),
    log(B_ID, 130, 3, '2026-12-08', 8), log(B_ID, 125, 3, '2026-12-16', 9), log(C_ID, 100, 5, '2026-12-17', 8)]
  const v = ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-14', '2026-12-15', '2026-12-16']
  s.tables.weight_logs = [ATHLETE_ID, B_ID, C_ID].flatMap((id, a) => v.map((d, i) => ({ id: `vejning-4406-${a}-${i}`, athlete_id: id, weight: 82 + a * 4 - i * 0.2, logged_at: d, created_at: `${d}T07:00:00.000Z` })))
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

    const sek = page.locator('section[data-ugereview]')
    await sek.first().waitFor({ timeout: 20000 })
    await sek.locator('[data-ugereview-linje-top]').click()
    await sek.locator(`li[data-ugereview-raekke="${ATHLETE_ID}"] button`).click()
    const skaerm = sek.locator('[data-ugereview-skaerm]')
    await skaerm.waitFor()
    const juster = skaerm.locator('[data-ugereview-juster]')
    kraev(await juster.count() === 1, 'review-skærmen har "Justér næste uge"')
    kraev(await juster.evaluate(el => {
      const set = el.parentElement.querySelector('[data-ugereview-set]')
      return !!set && (set.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    }), 'Justér næste uge står nederst, efter Markér som set')
    await juster.evaluate(el => el.scrollIntoView({ block: 'center' }))
    await page.screenshot({ path: join(DIR, 'review-juster-390.png') })
    await juster.click()

    const ops = page.locator('section[data-ugereview-naeste]')
    await ops.waitFor({ timeout: 20000 })
    const opsTekst = await ops.innerText()
    console.log('OPSUMMERING\n' + opsTekst)
    kraev(await ops.getAttribute('data-ugereview-naeste-uge') === NAESTE_UGE, 'opsummeringen kender næste uge (21. dec.)')
    kraev(/Squat 152,5 kg \(\+2,5\)/.test(opsTekst), 'forslaget Squat 152,5 kg (+2,5) står i opsummeringen')
    kraev(!/NaN|undefined|null/.test(opsTekst), 'ingen NaN/undefined/null')
    kraev(await page.evaluate(() => {
      const a = document.querySelector('section[data-ugereview-naeste]').getBoundingClientRect().top
      const b = document.querySelector('[data-naeste-traeningsuge], [role="heading"][aria-level="2"]')?.getBoundingClientRect().top ?? Infinity
      return a < b
    }), 'opsummeringen står øverst i Program-fanen')
    const forslag = page.locator(`[data-ugereview-forslag="${NAESTE_SQUAT}"]`)
    const fundet = await forslag.waitFor({ timeout: 15000 }).then(() => true, () => false)
    kraev(fundet, 'næste uge er åbnet, og forslaget står ved Squat top set')
    kraev(await page.locator(`[data-ugereview-forslag="${NAESTE_BSS}"]`).count() === 0, 'intet forslag ved Bulgarian split squat (ikke hovedløft)')
    kraev(mock.table('exercises').find(x => x.id === NAESTE_SQUAT)?.recommended_weight === 150, 'intet ændret før coachens tryk (150 kg)')
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'ingen sidelæns rulning ved 390')
    if (fundet) {
      await forslag.evaluate(el => el.scrollIntoView({ block: 'center' }))
      await page.screenshot({ path: join(DIR, 'program-forslag-390.png') })
      await forslag.locator('[data-ugereview-forslag-brug]').click()
      await page.waitForTimeout(1500)
      kraev(Number(mock.table('exercises').find(x => x.id === NAESTE_SQUAT)?.recommended_weight) === 152.5, 'Brug gemmer 152,5 kg på øvelsen')
      kraev(/står på forslaget/.test(await forslag.innerText()), 'efter Brug står vægten på forslaget')
      kraev(Number(mock.table('exercises').find(x => x.id === EXERCISE_ID)?.recommended_weight) === 150, 'ugen før er ikke ændret')
    }
    await ops.evaluate(el => el.scrollIntoView({ block: 'start' }))
    await page.screenshot({ path: join(DIR, 'opsummering-390.png') })
    kraev(mock.table('coach_signal_actions').length === 0, 'intet markeret som set før send')
    await ops.locator('[data-ugereview-naeste-faerdig]').click()
    const tilbage = await page.locator('section[data-ugereview] [data-ugereview-skaerm]').waitFor({ timeout: 20000 }).then(() => true, () => false)
    kraev(tilbage, 'efter send er forsiden tilbage med review-skærmen åben')
    const gemt = mock.table('coach_signal_actions').filter(r => r.detector === 'entropi2_ugereview_set')
    kraev(gemt.length === 1 && gemt[0].athlete_id === ATHLETE_ID && /2026-12-14/.test(gemt[0].signal_fingerprint), 'reviewet er markeret som set for ugen 14. dec.')
    if (tilbage) {
      await page.waitForTimeout(1500)
      const ny = page.locator('section[data-ugereview] [data-ugereview-skaerm]')
      kraev(await ny.getAttribute('data-ugereview-atlet') !== ATHLETE_ID, `næste atlet er åben: ${await ny.getAttribute('data-ugereview-atlet')}`)
      kraev(/Klar til review \(2\)/.test(await page.locator('[data-ugereview-linje-top]').innerText()), 'tallet er faldet til 2')
      await page.screenshot({ path: join(DIR, 'naeste-atlet-390.png') })
    }
    kraev(sidefejl.length === 0, `ingen sidefejl ${sidefejl.join(' | ')}`)
    await ctx.close()
  } finally { await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: ugereview-naeste 4406')
