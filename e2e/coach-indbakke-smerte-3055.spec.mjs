// ORDRE 3055 · Indbakkens check-in-linjer: smerte 5 eller mere står først med "smerte 6/10", atleten uden logget pas
// står derefter med "0 af 3 pas logget", resten er uændrede. Fem syntetiske atleter som i ordre 3041, mock, Chromium.
// Kørsel: E2E_VITE_PORT=5355 E2E_MOCK_PORT=8355 VITE_SUPABASE_URL=http://127.0.0.1:8355 [E2E_BREDDE=1280] node e2e/coach-indbakke-smerte-3055.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const BREDDE = Number(process.env.E2E_BREDDE || 390)
const NU = new Date('2026-12-06T10:00:00+01:00')
const UGE = '2026-11-30'
const uuid = n => `3055aaaa-0000-4000-8000-${String(n).padStart(12, '0')}`
const ATLETER = [
  { n: 1, navn: 'Alfa Syntetisk', pain: 1, logs: true },
  { n: 2, navn: 'Beta Syntetisk', pain: 6, logs: true },
  { n: 3, navn: 'Gamma Syntetisk', pain: 0, logs: false },
  { n: 4, navn: 'Delta Syntetisk', pain: 2, logs: true },
  { n: 5, navn: 'Epsilon Syntetisk', pain: 1, logs: true },
]

function seed() {
  const s = buildSeed({ now: NU }), t = s.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
  t.messages = []; t.video_analyses = []; t.weekly_checkin_v1 = []; t.coach_signal_actions = []
  for (const a of ATLETER) {
    const id = uuid(a.n), uid = uuid(100 + a.n)
    a.id = id
    t.athletes.push({ id, user_id: null, name: a.navn, coach_id: COACH_USER.id, email: `atlet${a.n}-3055@e2e.test`, status: 'active', hidden: false, snooze_until: null, competition_date: null, onboarding_completed_at: '2026-10-01T10:00:00Z' })
    t.weeks.push({ id: uid, athlete_id: id, week_number: 1, block_name: 'Base', start_date: UGE })
    ;['Squat', 'Bænk', 'Dødløft'].forEach((titel, i) => {
      const sid = uuid(200 + a.n * 10 + i), eid = uuid(400 + a.n * 10 + i)
      t.sessions.push({ id: sid, week_id: uid, title: `Dag ${i + 1} ${titel}`, session_order: i + 1, weekday: [0, 2, 4][i], athlete_rating: a.logs ? 4 : null, athlete_comment: null })
      t.exercises.push({ id: eid, session_id: sid, name: titel, sets: 3, reps: 5, intensity: '8', note: null, exercise_order: 1, recommended_weight: 100 })
      if (a.logs) for (let sn = 1; sn <= 3; sn++) t.exercise_logs.push({ id: uuid(1000 + a.n * 100 + i * 10 + sn), exercise_id: eid, athlete_id: id, set_number: sn, weight: 100, reps_completed: 5, note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: `2026-12-0${1 + i * 2}T17:00:00Z` })
    })
    t.weekly_checkin_v1.push({ athlete_id: id, week_start: UGE, sleep_hours: 7, energy: 4, stress: 2, pain: a.pain, comment: null, sent_at: `2026-12-05T1${a.n}:00:00Z` })
  }
  return s
}

async function aabnIndbakke(page) {
  const knap = page.getByRole('button', { name: /COACH BRIEFING/i })
  if (await knap.count()) await knap.last().click(); else await page.getByText(/COACH BRIEFING/i).first().click()
  await page.getByRole('heading', { name: 'Indbakke' }).waitFor({ state: 'visible', timeout: 20000 })
}

async function main() {
  const mock = createMockSupabase(seed())
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  try {
    const page = await browser.newPage({ viewport: { width: BREDDE, height: 844 }, colorScheme: 'dark' })
    const fejl = []
    page.on('pageerror', err => fejl.push(err.message))
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) fejl.push(m.text()) })
    await page.clock.setFixedTime(NU)
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-coach-idag]').waitFor({ timeout: 30000 })
    await page.waitForTimeout(1500)
    await aabnIndbakke(page)
    const linjer = page.locator('[data-coach-checkin]')
    await linjer.nth(4).waitFor({ state: 'visible', timeout: 15000 })
    await page.waitForFunction(() => /pas logget/.test(document.body.innerText), null, { timeout: 15000 })
    const ud = await linjer.evaluateAll(els => els.map(e => ({ id: e.getAttribute('data-coach-checkin'), tekst: e.innerText.trim(), label: e.getAttribute('aria-label') })))
    const af = n => ATLETER.find(a => a.n === n).id
    // Ordre 3106: efter fletningen med 3004 står rækken som initialer, navn · tekst · ventetid; prøven læser teksten i midten.
    for (const l of ud) l.tekst = l.tekst.replace(/^[^\n]*\n/, '').replace(/^[^·]*· /, '').replace(/ · (i dag|i går|\d+ dage)$/, '')
    assert.equal(ud.length, 5, JSON.stringify(ud))
    assert.equal(ud[0].id, af(2), `Beta med smerte står øverst: ${JSON.stringify(ud)}`)
    assert.equal(ud[0].tekst, 'Check-in uge 49 · smerte 6/10')
    assert.equal(ud[0].label, 'Check-in uge 49 · smerte 6/10 fra Beta Syntetisk, åbn Oversigt')
    assert.equal(ud[1].id, af(3), `Gamma uden logs står som nummer 2: ${JSON.stringify(ud)}`)
    assert.equal(ud[1].tekst, 'Check-in uge 49 · 0 af 3 pas logget')
    assert.match(ud[1].label, /0 af 3 pas logget fra Gamma Syntetisk/)
    for (const l of ud.slice(2)) assert.equal(l.tekst, 'Check-in uge 49', `uændret: ${JSON.stringify(l)}`)
    await page.screenshot({ path: join(process.env.E2E_3055_OUT || OUT_DIR, `coach-indbakke-smerte-3055-${BREDDE}.png`), fullPage: false })
    const bred = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(bred <= 0, `ingen vandret scroll, fandt ${bred}px`)
    assert.deepEqual(fejl, [], `Ingen fejl forventet: ${JSON.stringify(fejl)}`)
    console.log(`GRØN: ${BREDDE} px · ${ud.map(l => l.tekst).join(' | ')}`)
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
if (process.argv[1] && process.argv[1].endsWith('coach-indbakke-smerte-3055.spec.mjs')) main()
