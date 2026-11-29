// ORDRE 2537: coachens Program viser atletens vurdering pr. pas og oevelsesnavn ved noten (mock, syntetisk coach og atlet, 390x844, lys og moerk).
// Koersel: E2E_VITE_PORT=5537 E2E_MOCK_PORT=8937 VITE_SUPABASE_URL=http://127.0.0.1:8937 node e2e/coach-atletens-vurdering-2537.spec.mjs
import assert from 'node:assert/strict'
import { COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { seed } from './coach-ret-uge-maal-2500.mjs'
const UGE = '25370000-0000-4000-8000-000000000001', PAS = '25370000-0000-4000-8000-000000000002', OEV = '25370000-0000-4000-8000-000000000003'
const frisk = () => {
  const s = seed(); const t = s.tables
  const mandag = new Date(t.weeks[0].start_date + 'T00:00:00Z'); mandag.setUTCDate(mandag.getUTCDate() - 7)
  t.weeks.push({ id: UGE, athlete_id: ATHLETE_ID, week_number: 0, block_name: 'Base', start_date: mandag.toISOString().slice(0, 10) })
  t.sessions.push({ id: PAS, week_id: UGE, title: 'Dag 1 Squat', session_order: 1, weekday: 0, athlete_rating: 4, athlete_comment: 'tung men god' })
  t.exercises.push({ id: OEV, session_id: PAS, name: 'Squat', sets: 1, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 100 })
  t.exercise_logs.push({ id: '25370000-0000-4000-8000-000000000004', exercise_id: OEV, athlete_id: ATHLETE_ID, set_number: 1, weight: 100, reps_completed: 5, note: 'knæet ømt', rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: mandag.toISOString().slice(0, 10) + 'T09:00:00Z' })
  return s
}
const s0 = frisk(); const mock = createMockSupabase({ users: s0.users, tables: structuredClone(s0.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
try {
  for (const tema of ['lys', 'moerk']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' }); const page = await ctx.newPage()
    await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(COACH_USER.email); await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click(); await page.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
    await page.evaluate(v => (v === 'lys' ? document.documentElement.setAttribute('data-tema', 'lys') : document.documentElement.removeAttribute('data-tema')), tema)
    await page.getByRole('button', { name: 'Åbn programmet for Testatlet' }).first().click()
    await page.waitForTimeout(1500)
    await page.getByText('UGE 0', { exact: false }).first().click({ timeout: 15000 })
    await page.getByLabel('Coachens ugeoverblik for uge 0').waitFor({ timeout: 10000 })
    const tekst = await page.getByLabel('Coachens ugeoverblik for uge 0').innerText()
    if (process.env.DUMP) console.log(tekst)
    assert.match(tekst, /Squat: knæet ømt/, `${tema}: noten står med øvelsen`)
    assert.match(tekst, /Dag 1 Squat · 4 af 5 · tung men god/, `${tema}: vurderingen står pr. pas`)
    assert.equal((tekst.match(/4 af 5/g) || []).length, 1, `${tema}: vurderingen står én gang`)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema}: ingen vandret overløb`)
    await ctx.close(); console.log(`${tema}: OK`)
  }
  console.log('coach-atletens-vurdering-2537: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
