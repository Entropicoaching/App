// ORDRE 2555: Udvikling viser aendring siden forrige staevne (mock, syntetisk atlet, 390x844, lys og moerk).
// Koersel: E2E_VITE_PORT=5555 E2E_MOCK_PORT=8955 VITE_SUPABASE_URL=http://127.0.0.1:8955 node e2e/atlet-minedata-vurdering-2555.spec.mjs
import assert from 'node:assert/strict'
import { ATHLETE_USER, ATHLETE_ID, WEEK_ID, SESSION_ID, EXERCISE_ID, buildSeed } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
const seed = buildSeed()
const t = seed.tables
t.meet_results = [
  { id: '25555000-0000-4000-8000-000000000001', athlete_id: ATHLETE_ID, meet_date: '2026-03-14', meet_name: 'Syntetisk forarsstaevne', squat: 180, bench: 120, deadlift: 220, total: 520 },
  { id: '25555000-0000-4000-8000-000000000002', athlete_id: ATHLETE_ID, meet_date: '2026-09-20', meet_name: 'Syntetisk efteraarsstaevne', squat: 185, bench: 122.5, deadlift: 225, total: 532.5 }]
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
    await page.waitForTimeout(800)
    const tekst = await page.evaluate(() => document.body.innerText)
    if (process.env.DUMP) console.log(tekst)
    assert.ok((tekst.match(/Total \+12,5 kg siden forrige stævne \(SQ \+5 · BP \+2,5 · DL \+5\)/g) || []).length === 1, `${tema}: Stævneændringen står præcis én gang`)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema}: ingen vandret overloeb`)
    await ctx.close(); console.log(`${tema}: OK`)
  }
  console.log('atlet-staevne-aendring-2555: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
