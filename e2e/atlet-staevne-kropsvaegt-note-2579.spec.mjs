// ORDRE 2579: Tidligere staevner viser kropsvaegt og note (mock, syntetisk atlet, 390x844, lys og moerk).
// Koersel: E2E_VITE_PORT=5579 E2E_MOCK_PORT=8979 VITE_SUPABASE_URL=http://127.0.0.1:8979 node e2e/atlet-staevne-kropsvaegt-note-2579.spec.mjs
import assert from 'node:assert/strict'
import { ATHLETE_USER, ATHLETE_ID, WEEK_ID, SESSION_ID, EXERCISE_ID, buildSeed } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
const seed = buildSeed()
const t = seed.tables
t.athletes[0].competition_date = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10)
t.meet_results = [
  { id: '25790000-0000-4000-8000-000000000001', athlete_id: ATHLETE_ID, meet_date: '2026-03-14', meet_name: 'Syntetisk forarsstaevne', squat: 180, bench: 120, deadlift: 220, total: 520, bodyweight: 82.4, notes: 'Syntetisk note: rolig dag og gode lofter' }]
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
    await page.locator('details summary').last().click(); await page.getByRole('button', { name: 'Stævne' }).first().click(); await page.waitForTimeout(2500)
    await page.waitForTimeout(800)
    const tekst = await page.evaluate(() => document.body.innerText)
    if (process.env.DUMP) console.log(tekst)
    assert.equal((tekst.match(/Kropsvægt 82,4 kg/g) || []).length, 1, `${tema}: kropsvægt står præcis én gang`)
    assert.equal((tekst.match(/Syntetisk note: rolig dag og gode lofter/g) || []).length, 1, `${tema}: noten står præcis én gang`)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema}: ingen vandret overloeb`)
    await ctx.close(); console.log(`${tema}: OK`)
  }
  console.log('atlet-staevne-kropsvaegt-note-2579: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
