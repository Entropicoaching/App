// ORDRE 3005 · søndag (ugens sidste dag) åbner Program næste uge og dens første træning, uden tryk. Onsdag: aktuel uge.
// Koersel: E2E_VITE_PORT=5305 E2E_MOCK_PORT=8905 VITE_SUPABASE_URL=http://127.0.0.1:8905 node e2e/naeste-uge-aaben-3005.spec.mjs
import assert from 'node:assert/strict'
import { COACH_USER, ATHLETE_ID, WEEK_ID, buildSeed } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
const NU = new Date('2026-12-06T09:00:00+01:00')
const seed = (now) => {
  const s = buildSeed({ now })
  s.tables.weeks.push({ id: '44444444-4444-4444-8444-444444444445', athlete_id: ATHLETE_ID, week_number: 2, block_name: 'Base', start_date: '2026-12-07' })
  s.tables.sessions.push({ id: '55555555-5555-4555-8555-555555555556', week_id: '44444444-4444-4444-8444-444444444445', title: 'Dag 1 — Nyuge', session_order: 1, weekday: 0, athlete_rating: null, athlete_comment: null })
  s.tables.exercises.push({ id: '66666666-6666-4666-8666-666666666667', session_id: '55555555-5555-4555-8555-555555555556', name: 'Nyuge Bænk', sets: 3, reps: '5', intensity: 'RPE 7', note: null, exercise_order: 1, recommended_weight: 60 })
  return s
}
async function koer(now, bredde, forventNy) {
  const mock = createMockSupabase(seed(now)); await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  try {
    const ctx = await browser.newContext({ viewport: { width: bredde, height: 844 } }); const page = await ctx.newPage(); page.setDefaultTimeout(15000)
    await page.clock.setFixedTime(now)
    await page.goto(APP_URL); await page.locator('#athlete-auth-email').fill(COACH_USER.email); await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click(); await page.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
    await page.getByRole('button', { name: 'Åbn programmet for Testatlet' }).first().click()
    const ny = page.getByRole('button', { name: 'Rediger Nyuge Bænk' }), gammel = page.getByRole('button', { name: 'Rediger Squat' })
    await (forventNy ? ny : gammel).waitFor({ timeout: 8000 })
    await page.waitForTimeout(800)
    assert.equal(await (forventNy ? gammel : ny).count(), 0, forventNy ? 'aktuel uge skal ikke vise sin træning åben' : 'næste uge skal være lukket')
  } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
try {
  for (const bredde of [390, 1280]) {
    await koer(NU, bredde, true)
    await koer(new Date('2026-12-02T09:00:00+01:00'), bredde, false)
  }
  console.log('naeste-uge-aaben-3005: OK, soendag aabner uge 2 ved 390 og 1280, onsdag uge 1')
} catch (e) { console.error(e); process.exitCode = 1 }
