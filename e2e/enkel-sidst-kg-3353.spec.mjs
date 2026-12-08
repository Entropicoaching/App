// ORDRE 3353: enkel visning viser "Sidst: X kg" ved en øvelse uden anbefalet vægt. Mock, 390 px lys og mørk, syntetisk atlet.
// Egen kørsel: E2E_VITE_PORT=5353 E2E_MOCK_PORT=8353 VITE_SUPABASE_URL=http://127.0.0.1:8353 node e2e/enkel-sidst-kg-3353.spec.mjs
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, EXERCISE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const FAST = new Date('2026-12-02T09:00:00+01:00')
const BILLEDER = 'C:/Users/nugga/Hara/plan/3353'
const flad = t => t.replace(/\s+/g, ' ').trim()

function seed() {
  const s = buildSeed({ now: FAST }); const t = s.tables
  t.exercises.find(e => e.id === EXERCISE_ID).recommended_weight = null
  t.weeks.push({ id: '33530000-0000-4000-8000-000000000001', athlete_id: ATHLETE_ID, week_number: 0, block_name: 'Base', start_date: '2026-11-23' })
  t.sessions.push({ id: '33530000-0000-4000-8000-000000000002', week_id: '33530000-0000-4000-8000-000000000001', title: 'Dag 1', session_order: 1, weekday: 0, athlete_rating: null, athlete_comment: null })
  t.exercises.push({ id: '33530000-0000-4000-8000-000000000003', session_id: '33530000-0000-4000-8000-000000000002', name: 'Squat', sets: 2, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 90 })
  ;[[1, 90], [2, 92.5]].forEach(([n, kg]) => t.exercise_logs.push({ id: `33530000-0000-4000-8000-00000000010${n}`, exercise_id: '33530000-0000-4000-8000-000000000003', athlete_id: ATHLETE_ID,
    set_number: n, weight: kg, reps_completed: 5, note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: '2026-11-24T10:00:00+01:00' }))
  return s
}

async function kor(browser, skema) {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: skema })
  await ctx.addInitScript(({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
  }, { id: ATHLETE_ID })
  const page = await ctx.newPage(); page.setDefaultTimeout(10000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  try {
    await page.clock.setFixedTime(FAST)
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-enkel-visning]').waitFor({ state: 'visible', timeout: 25000 })
    await page.getByRole('button', { name: 'Program', exact: true }).first().click()
    await page.locator('[data-enkel-pas]').first().waitFor({ state: 'visible' })
    await page.getByText(/Sidst: /).first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {})
    const tekst = flad(await page.locator('[data-enkel-pas]').first().innerText())
    mkdirSync(BILLEDER, { recursive: true })
    await page.screenshot({ path: `${BILLEDER}/enkel-sidst-kg-3353-390-${skema === 'dark' ? 'moerk' : 'lys'}.png` })
    return { tekst, fejl, logs: mock.table('exercise_logs').length }
  } finally { await ctx.close(); await mock.close?.() }
}

async function main() {
  const vite = await startVite(); const browser = await launchBrowser(); const r = {}
  try { for (const skema of ['light', 'dark']) r[skema] = await kor(browser, skema) } finally { await browser.close(); await vite.stop() }
  for (const [skema, x] of Object.entries(r)) {
    console.log(`MAAL ${skema}: ${x.tekst}`)
    assert.match(x.tekst, /Sidst: 92,5 kg/, `${skema}: Sidst-linje mangler`)
    assert.doesNotMatch(x.tekst, /Anbefalet|Forslag/, `${skema}: intet forslag`)
    assert.equal(x.logs, 2, `${skema}: intet gemt`)
    assert.deepEqual(x.fejl, [], `${skema}: ingen browserfejl`)
  }
  console.log('enkel-sidst-kg-3353: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
