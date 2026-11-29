// ORDRE 2550: Mine data viser snit af atletens vurdering af pas (mock, syntetisk atlet, 390x844, lys og moerk).
// Koersel: E2E_VITE_PORT=5550 E2E_MOCK_PORT=8950 VITE_SUPABASE_URL=http://127.0.0.1:8950 node e2e/atlet-minedata-vurdering-2550.spec.mjs
import assert from 'node:assert/strict'
import { ATHLETE_USER, ATHLETE_ID, WEEK_ID, SESSION_ID, EXERCISE_ID, buildSeed } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
const seed = buildSeed()
// To gennemfoerte pas i den aktuelle uge: vurdering 4 og 5 giver snit 4,5 over 2 pas.
const nu = new Date().toISOString(), PAS2 = '25500000-0000-4000-8000-000000000001', OEV2 = '25500000-0000-4000-8000-000000000002'
const t = seed.tables
t.sessions[0].athlete_rating = 4; t.exercises[0].sets = 1
t.sessions.push({ id: PAS2, week_id: WEEK_ID, title: 'Dag 2 Syntetisk', session_order: 2, weekday: t.sessions[0].weekday, athlete_rating: 5, athlete_comment: null })
t.exercises.push({ id: OEV2, session_id: PAS2, name: 'Syntetisk traek', sets: 1, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 100 })
t.exercise_logs = [[EXERCISE_ID, 80, '25500000-0000-4000-8000-000000000003'], [OEV2, 100, '25500000-0000-4000-8000-000000000004']].map(([exercise_id, weight, id]) => ({
  id, exercise_id, athlete_id: ATHLETE_ID, set_number: 1, weight, reps_completed: 5, note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: nu }))
const mock = createMockSupabase({ users: seed.users, tables: structuredClone(seed.tables) }); await mock.listen(MOCK_PORT)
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
    await page.getByText('Fremgang', { exact: true }).last().click(); await page.waitForTimeout(2500)
    await page.locator('summary', { hasText: 'Ugerapport og flere analyser' }).click({ timeout: 5000 })
    await page.locator('summary', { hasText: 'Mine data' }).click({ timeout: 5000 })
    await page.waitForTimeout(800)
    const tekst = await page.evaluate(() => document.body.innerText)
    if (process.env.DUMP) console.log(tekst)
    assert.ok((tekst.match(/Din vurdering: snit 4,5 af 5 over 2 pas/g) || []).length === 1, `${tema}: Mine data viser linjen praecis een gang`)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema}: ingen vandret overloeb`)
    await ctx.close(); console.log(`${tema}: OK`)
  }
  console.log('atlet-minedata-vurdering-2550: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
