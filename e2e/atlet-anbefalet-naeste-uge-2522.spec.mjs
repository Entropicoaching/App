// ORDRE 2522: atleten ser coachens anbefalede vaegt ogsaa i en kommende uge (mock, syntetisk atlet, 390x844, lys og moerk).
// Koersel: E2E_VITE_PORT=5522 E2E_MOCK_PORT=8922 VITE_SUPABASE_URL=http://127.0.0.1:8922 node e2e/atlet-anbefalet-naeste-uge-2522.spec.mjs
import assert from 'node:assert/strict'
import { ATHLETE_USER, ATHLETE_ID, WEEK_ID } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { seed } from './coach-ret-uge-maal-2500.mjs'
const NY_UGE = '52220000-0000-4000-8000-000000000001', NYT_PAS = '52220000-0000-4000-8000-000000000002'
const frisk = () => {
  const s = seed(); const t = s.tables
  const mandag = new Date(t.weeks[0].start_date + 'T00:00:00Z'); mandag.setUTCDate(mandag.getUTCDate() + 7)
  t.weeks.push({ id: NY_UGE, athlete_id: ATHLETE_ID, week_number: 2, block_name: 'Base', start_date: mandag.toISOString().slice(0, 10) })
  t.sessions.push({ id: NYT_PAS, week_id: NY_UGE, title: 'Dag 1 Squat', session_order: 1, weekday: 0, athlete_rating: null, athlete_comment: null })
  t.exercises.push({ id: '52220000-0000-4000-8000-000000000003', session_id: NYT_PAS, name: 'Squat', sets: 4, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 107.5 })
  t.exercises.push({ id: '52220000-0000-4000-8000-000000000004', session_id: NYT_PAS, name: 'Planke', sets: 3, reps: '30 sek', intensity: '', note: null, exercise_order: 2, recommended_weight: null })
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
    await page.getByRole('button', { name: 'Næste uge →' }).first().click({ timeout: 15000 })
    await page.waitForTimeout(800)
    await page.locator('h2 button[aria-expanded="false"]').first().click({ timeout: 10000 })
    await page.waitForTimeout(800)
    const tekst = await page.evaluate(() => document.body.innerText)
    if (process.env.DUMP) console.log(tekst)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema}: ingen vandret overloeb`)
    assert.match(tekst, /Anbefalet: 107,5\s*kg/, `${tema}: næste uge viser Anbefalet: 107,5 kg`)
    assert.ok((tekst.match(/Anbefalet:/g) || []).length === 1, `${tema}: kun øvelsen med vægt har en anbefaling`)
    await ctx.close(); console.log(`${tema}: OK`)
  }
  console.log('atlet-anbefalet-naeste-uge-2522: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
