// ORDRE 2637: "RPE de seneste 6 uger" tegnes, naar atleten selv har sat RPE (mock, syntetisk atlet, 390x844, moerk).
// Koersel: E2E_VITE_PORT=5637 E2E_MOCK_PORT=8937 VITE_SUPABASE_URL=http://127.0.0.1:8937 node e2e/atlet-rpe-historik-2637.spec.mjs
import assert from 'node:assert/strict'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { seed } from './coach-ret-uge-maal-2500.mjs'
import { rpeNote } from '../src/rpeEvidence.mjs'
const UGE = '26370000-0000-4000-8000-000000000001', PAS = '26370000-0000-4000-8000-000000000002', OEV = '26370000-0000-4000-8000-000000000003'
const frisk = (eget) => {
  const s = seed(); const t = s.tables
  const mandag = new Date(t.weeks[0].start_date + 'T00:00:00Z'); mandag.setUTCDate(mandag.getUTCDate() - 7)
  t.weeks.push({ id: UGE, athlete_id: ATHLETE_ID, week_number: 0, block_name: 'Base', start_date: mandag.toISOString().slice(0, 10) })
  t.sessions.push({ id: PAS, week_id: UGE, title: 'Dag 1 Squat', session_order: 1, weekday: 0, athlete_rating: null, athlete_comment: null })
  t.exercises.push({ id: OEV, session_id: PAS, name: 'Squat', sets: 1, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 100 })
  const logged_at = mandag.toISOString().slice(0, 10) + 'T09:00:00Z'
  const raekke = { id: '26370000-0000-4000-8000-000000000004', exercise_id: OEV, athlete_id: ATHLETE_ID, set_number: 1, weight: 100, reps_completed: 5, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at }
  t.exercise_logs.push({ ...raekke, note: eget ? rpeNote('', raekke, true) : null })
  return s
}
async function koer(eget, billede) {
  const s0 = frisk(eget); const mock = createMockSupabase({ users: s0.users, tables: structuredClone(s0.tables) }); await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' }); const page = await ctx.newPage()
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: 'Hjem', exact: true }).first().waitFor({ state: 'attached', timeout: 25000 })
    await page.waitForTimeout(1500)
    await page.getByText('Fremgang', { exact: true }).last().click(); await page.waitForTimeout(2500)
    await page.locator('summary', { hasText: 'Ugerapport og flere analyser' }).click({ timeout: 5000 })
    await page.waitForTimeout(800)
    const sektion = page.getByText('RPE de seneste 6 uger')
    const antal = await sektion.count()
    if (eget && billede) { await sektion.first().scrollIntoViewIfNeeded(); await page.screenshot({ path: billede }) }
    await ctx.close()
    return antal
  } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
try {
  assert.ok(await koer(true, process.env.BILLEDE) > 0, 'atletens eget RPE: sektionen vises')
  assert.equal(await koer(false), 0, 'forudfyldt RPE: sektionen vises ikke')
  console.log('atlet-rpe-historik-2637: OK')
} catch (e) { console.error(e); process.exitCode = 1 }
