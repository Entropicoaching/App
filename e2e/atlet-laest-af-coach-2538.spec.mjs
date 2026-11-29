// ORDRE 2538: atleten ser "Læst" paa sin nyeste besked, naar coachen har laest den (mock, syntetisk atlet, 390x844, lys og moerk).
// Koersel: E2E_VITE_PORT=5538 E2E_MOCK_PORT=8938 VITE_SUPABASE_URL=http://127.0.0.1:8938 node e2e/atlet-laest-af-coach-2538.spec.mjs
import assert from 'node:assert/strict'
import { buildSeed, ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
const ago = min => new Date(Date.now() - min * 60000).toISOString()
const data = buildSeed()
data.tables.messages.push(
  { id: 'c5380000-0000-4000-8000-000000000001', athlete_id: ATHLETE_ID, sender_role: 'athlete', content: 'Syntetisk aeldre besked',
    category: 'besked', created_at: ago(180), read_at: null, read_by_coach: true },
  { id: 'c5380000-0000-4000-8000-000000000002', athlete_id: ATHLETE_ID, sender_role: 'athlete', content: 'Syntetisk nyeste besked',
    category: 'besked', created_at: ago(60), read_at: null, read_by_coach: true })
const mock = createMockSupabase({ users: data.users, tables: structuredClone(data.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
try {
  for (const tema of ['lys', 'moerk']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' }); const page = await ctx.newPage()
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: /^Beskeder/ }).first().click({ timeout: 25000 })
    await page.locator('ol > li[data-key^="message:"]').first().waitFor({ state: 'visible', timeout: 25000 })
    await page.waitForTimeout(1000)
    const etiketter = await page.locator('ol > li[data-key^="message:"] > button').allInnerTexts()
    assert.equal(etiketter.length, 2, `${tema}: to beskeder`)
    assert.equal(etiketter.filter(t => t.includes('Læst')).length, 1, `${tema}: Læst præcis én gang`)
    assert.ok(etiketter[1].includes('Læst') && !etiketter[0].includes('Læst'), `${tema}: Læst står på den nyeste`)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema}: ingen vandret overloeb`)
    console.log(tema, JSON.stringify(etiketter), 'scrollWidth', await page.evaluate(() => document.documentElement.scrollWidth))
    await ctx.close(); console.log(`${tema}: OK`)
  }
  console.log('atlet-laest-af-coach-2538: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
