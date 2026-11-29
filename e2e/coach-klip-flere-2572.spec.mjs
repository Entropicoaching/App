// ORDRE 2572: coachens klipliste siger "N flere klip" under raekken (mock, syntetisk coach og klip, 390x844, lys og moerk).
// Koersel: E2E_VITE_PORT=5572 E2E_MOCK_PORT=8972 VITE_SUPABASE_URL=http://127.0.0.1:8972 node e2e/coach-klip-flere-2572.spec.mjs
import assert from 'node:assert/strict'
import { buildSeed, COACH_USER } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
const s = buildSeed({ withAnalyzedVideo: true })
const f = s.tables.video_analyses[0]
for (let i = 1; i < 7; i++) s.tables.video_analyses.push({ ...f, id: f.id + '-x' + i, client_analysis_id: (f.client_analysis_id || f.id) + '-x' + i, analyzed_at: new Date(Date.now() - i * 3600000).toISOString() })
const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
try {
  for (const tema of ['lys', 'moerk']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' }); const page = await ctx.newPage()
    await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(COACH_USER.email); await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().waitFor({ timeout: 20000 })
    await page.evaluate(v => (v === 'lys' ? document.documentElement.setAttribute('data-tema', 'lys') : document.documentElement.removeAttribute('data-tema')), tema)
    await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click()
    await page.waitForTimeout(1500)
    await page.locator('button[aria-expanded]').filter({ hasText: '▾' }).first().click()
    await page.getByRole('button', { name: /Analyse$/ }).click()
    const flere = page.locator('[data-klip-flere] summary')
    await flere.first().waitFor({ state: 'visible', timeout: 15000 })
    assert.equal(await flere.count(), 1, `${tema}: linjen står én gang`)
    assert.equal((await flere.first().innerText()).trim(), '3 flere klip')
    assert.equal(await page.getByRole('button', { name: 'Gennemgå måling' }).count(), 4, `${tema}: fire klip før tryk`)
    await flere.first().click()
    assert.equal(await page.getByRole('button', { name: 'Gennemgå måling' }).count(), 7, `${tema}: resten vises ved tryk`)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema}: ingen vandret scroll`)
    if (process.env.SKAERM) await flere.first().scrollIntoViewIfNeeded().then(() => page.screenshot({ path: process.env.SKAERM + '-' + tema + '.png' }))
    await ctx.close(); console.log(`${tema}: OK`)
  }
  console.log('coach-klip-flere-2572: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
