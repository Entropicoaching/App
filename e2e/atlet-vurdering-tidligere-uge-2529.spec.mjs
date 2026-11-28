// ORDRE 2529: atleten ser sin gemte vurdering i en tidligere uge (mock, syntetisk atlet, 390x844, lys og moerk).
// Koersel: E2E_VITE_PORT=5529 E2E_MOCK_PORT=8929 VITE_SUPABASE_URL=http://127.0.0.1:8929 node e2e/atlet-vurdering-tidligere-uge-2529.spec.mjs
import assert from 'node:assert/strict'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { seed } from './coach-ret-uge-maal-2500.mjs'
const GAMMEL_UGE = '52290000-0000-4000-8000-000000000001', GAMMELT_PAS = '52290000-0000-4000-8000-000000000002', GAMMEL_OEV = '52290000-0000-4000-8000-000000000003'
const frisk = () => {
  const s = seed(); const t = s.tables
  const mandag = new Date(t.weeks[0].start_date + 'T00:00:00Z'); mandag.setUTCDate(mandag.getUTCDate() - 7)
  t.weeks.push({ id: GAMMEL_UGE, athlete_id: ATHLETE_ID, week_number: 0, block_name: 'Base', start_date: mandag.toISOString().slice(0, 10) })
  t.sessions.push({ id: GAMMELT_PAS, week_id: GAMMEL_UGE, title: 'Dag 1 Squat', session_order: 1, weekday: 0, athlete_rating: 4, athlete_comment: null })
  t.exercises.push({ id: GAMMEL_OEV, session_id: GAMMELT_PAS, name: 'Squat', sets: 1, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 100 })
  t.exercise_logs.push({ id: '52290000-0000-4000-8000-000000000004', exercise_id: GAMMEL_OEV, athlete_id: ATHLETE_ID, set_number: 1, weight: 100, reps_completed: 5, note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: mandag.toISOString().slice(0, 10) + 'T09:00:00Z' })
  return s
}
const s0 = frisk(); const mock = createMockSupabase({ users: s0.users, tables: structuredClone(s0.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
try {
  for (const tema of ['lys', 'moerk']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' }); const page = await ctx.newPage()
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: 'Hjem', exact: true }).first().waitFor({ state: 'attached', timeout: 25000 })
    await page.waitForTimeout(1500)
    await page.getByRole('button', { name: 'Program', exact: true }).first().evaluate(el => el.click())
    await page.getByRole('button', { name: '← Forrige uge' }).first().click({ timeout: 15000 })
    await page.waitForTimeout(1000)
    await page.locator('h2 button[aria-expanded="false"]').first().click({ timeout: 10000 })
    await page.waitForTimeout(800)
    const tekst = await page.evaluate(() => document.body.innerText)
    if (process.env.DUMP) console.log(tekst)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema}: ingen vandret overloeb`)
    assert.match(tekst, /Træningsfeedback gemt[^\n]*4 af 5/, `${tema}: forrige uge viser vurderingen 4 af 5`)
    assert.doesNotMatch(tekst, /Hvordan gik træningen\?/, `${tema}: ingen vurderingsformular i tidligere uge`)
    await ctx.close(); console.log(`${tema}: OK`)
  }
  console.log('atlet-vurdering-tidligere-uge-2529: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
