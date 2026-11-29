// ORDRE 2578: granskningsvinduet viser videoens kvalitetsflag (mock, syntetisk coach og klip, 390x844, lys og moerk).
// Koersel: E2E_VITE_PORT=5578 E2E_MOCK_PORT=8978 VITE_SUPABASE_URL=http://127.0.0.1:8943 node e2e/coach-granskning-kvalitetsflag-2578.spec.mjs
import assert from 'node:assert/strict'
import { buildSeed, COACH_USER } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
const s = buildSeed({ withAnalyzedVideo: true })
s.tables.video_analyses[0].quality_flags = ['tracking_coverage_low', 'tracking_confidence_low', 'noget_ukendt']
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
    await page.getByRole('button', { name: 'Gennemgå måling' }).first().click()
    for (const tekst of ['Sporingen dækker ikke hele løftet', 'Usikker sporing']) {
      const chip = page.getByText(tekst, { exact: true })
      await chip.first().waitFor({ state: 'visible', timeout: 15000 })
      assert.equal(await chip.count(), 1, tema + ': ' + tekst + ' står én gang')
    }
    assert.equal(await page.getByText('noget_ukendt').count(), 0, tema + ': ukendt flag vises ikke')
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), tema + ': ingen vandret scroll')
    if (process.env.SKAERM) await page.screenshot({ path: process.env.SKAERM + '-' + tema + '.png' })
    await ctx.close(); console.log(`${tema}: OK`)
  }
  console.log('coach-granskning-kvalitetsflag-2578: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
