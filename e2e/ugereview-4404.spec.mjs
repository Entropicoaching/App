// ORDRE 4404 KONTROL: coachens "Klar til review" ved 390 x 844. Opdigtet atlet, mock, uret styres (torsdag 17. dec. 2026).
// Ordre 4405: forsidens liste er erstattet af linjen "Klar til review (N)" og review-skærmen; se e2e/ugereview-skaerm-4405.spec.mjs.
// Kør: E2E_VITE_PORT=5194 E2E_MOCK_PORT=8994 VITE_SUPABASE_URL=http://127.0.0.1:8994 node -r C:/Users/nugga/Hara/ordrer/koe/4404-lav.cjs e2e/ugereview-4404.spec.mjs
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { ATHLETE_ID, COACH_USER, SESSION_ID, EXERCISE_ID, buildSeed, kostPakkeTilAtlet } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')
const DIR = process.env.E2E_SKAERM_DIR || 'C:/Users/nugga/Hara/plan/4404'
mkdirSync(DIR, { recursive: true })
const NU = new Date('2026-12-17T09:00:00+01:00')
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }

function seed() {
  const s = buildSeed({ now: new Date('2026-12-09T09:00:00+01:00') })
  s.tables.exercises = [{ id: EXERCISE_ID, session_id: SESSION_ID, name: 'Squat top set', sets: 1, reps: '3', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 152.5 }]
  const log = (n, kg, reps, dag) => ({ id: `77777777-4404-4404-8404-${String(n).padStart(12, '0')}`, exercise_id: EXERCISE_ID, athlete_id: ATHLETE_ID,
    set_number: 1, weight: kg, reps_completed: reps, note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: `${dag}T16:00:00.000Z` })
  s.tables.exercise_logs = [log(1, 147.5, 3, '2026-12-09'), log(2, 150, 3, '2026-12-15')]
  const v = ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-14', '2026-12-15', '2026-12-16']
  s.tables.weight_logs = v.map((d, i) => ({ id: `vejning-4404-${i}`, athlete_id: ATHLETE_ID, weight: 82 - i * 0.2, logged_at: d, created_at: `${d}T07:00:00.000Z` }))
  s.tables.weekly_checkin_v1 = [{ athlete_id: ATHLETE_ID, week_start: '2026-12-14', sleep_hours: 7.5, energy: 4, stress: 2, pain: null, comment: null, sent_at: '2026-12-16T18:00:00.000Z' }]
  kostPakkeTilAtlet(s.tables, { now: new Date('2026-12-09T09:00:00+01:00') })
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
    const mockFejl = []; page.on('response', r => { if (r.status() >= 400 && r.url().includes(`:${MOCK_PORT}`)) mockFejl.push(`${r.status()} ${r.url().slice(0, 160)}`) })
    await page.clock.setFixedTime(NU)
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-coach-idag]').first().waitFor({ state: 'visible', timeout: 30000 })
    const sek = page.locator('section[data-ugereview]')
    const synlig = await sek.first().waitFor({ timeout: 20000 }).then(() => true, () => false)
    kraev(synlig, 'sektionen "Klar til review" vises')
    console.log('MOCKFEJL', JSON.stringify(mockFejl))
    if (synlig) {
      console.log('RUBRIK', await sek.locator('h2').innerText())
      const raekker = sek.locator('li[data-ugereview-atlet]')
      console.log('RAEKKER', await raekker.count())
      const denne = sek.locator('li[data-ugereview-uge="2026-12-14"]')
      kraev(await denne.count() === 1, 'rækken for denne uge (14. dec.) findes')
      await denne.locator('summary').click()
      await page.waitForTimeout(500)
      await denne.scrollIntoViewIfNeeded()
      const tekst = (await sek.innerText())
      console.log('TEKST\n' + tekst)
      kraev(!/NaN|undefined|null/.test(tekst), 'ingen NaN/undefined/null')
      kraev(/Check-in: søvn 7,5 t, energi 4, stress 2, smerte mangler/.test(tekst), 'check-in viser smerte som mangler')
      kraev(/Vægt: snit/.test(tekst), 'vægtlinje med snit')
      kraev(/Squat/.test(tekst), 'squat top set vises')
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'ingen sidelæns rulning (scrollWidth <= 390)')
      kraev(await page.evaluate(() => { const r = document.querySelector('section[data-ugereview]').getBoundingClientRect(); return r.right <= 390 && r.left >= 0 }), 'sektionen ligger inden for 390 px')
      await page.screenshot({ path: join(DIR, 'efter-ugereview-390.png') })
      const antalFoer = await raekker.count()
      await denne.locator('[data-ugereview-set]').click()
      await page.waitForTimeout(1500)
      kraev(await sek.locator('li[data-ugereview-uge="2026-12-14"]').count() === 0, 'rækken forsvinder efter Markér som set')
      const gemt = mock.table('coach_signal_actions').filter(r => r.detector === 'entropi2_ugereview_set')
      console.log('GEMT', JSON.stringify(gemt))
      kraev(gemt.length === 1 && gemt[0].athlete_id === ATHLETE_ID, 'mocken har én coach_signal_actions-række entropi2_ugereview_set')
      kraev(/2026-12-14/.test(gemt[0]?.signal_fingerprint ?? ''), 'fingerprint indeholder 2026-12-14')
      console.log('RAEKKER efter', await page.locator('li[data-ugereview-atlet]').count(), 'foer', antalFoer)
      await page.screenshot({ path: join(DIR, 'efter-set-390.png') })
    }
    kraev(sidefejl.length === 0, `ingen sidefejl ${sidefejl.join(' | ')}`)
    await ctx.close()
  } finally { await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: ugereview 4404')
