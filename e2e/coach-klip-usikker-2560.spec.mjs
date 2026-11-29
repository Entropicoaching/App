// ORDRE 2560: coachens klipliste viser usikker sporing og ventetid paa raekken (mock, syntetisk coach og klip, 390x844, lys og moerk).
// Koersel: E2E_VITE_PORT=5560 E2E_MOCK_PORT=8960 VITE_SUPABASE_URL=http://127.0.0.1:8960 node e2e/coach-klip-usikker-2560.spec.mjs
import assert from 'node:assert/strict'
import { buildSeed, COACH_USER } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
const s = buildSeed({ withAnalyzedVideo: true })
Object.assign(s.tables.video_analyses[0], { status: 'draft', low_conf_pct: 30, created_at: new Date(Date.now() - 3 * 86400000).toISOString() })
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
    const usik = page.locator('[data-klip-usikker]'), venter = page.locator('[data-klip-venter]')
    await usik.first().waitFor({ state: 'visible', timeout: 15000 })
    assert.equal(await usik.count(), 1, `${tema}: usikker sporing står én gang`)
    assert.equal(await venter.count(), 1, `${tema}: ventelinjen står én gang`)
    assert.equal((await usik.first().innerText()).trim(), 'Usikker sporing')
    assert.equal((await venter.first().innerText()).trim(), 'Venter på dig i 3 dage')
    let ekstra = 0, lh = 0
    for (const linje of [usik, venter]) {
      const m = await linje.first().evaluate(el => ({ h: el.getBoundingClientRect().height, lh: parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.5, mt: parseFloat(getComputedStyle(el).marginTop) }))
      assert.ok(m.h < m.lh * 1.6, `${tema}: én linje (${m.h} mod ${m.lh})`); ekstra += m.h; lh = m.lh
    }
    assert.ok(ekstra <= lh * 2 * 1.1, `${tema}: højst to linjer ekstra (${ekstra}px)`)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema}: ingen vandret scroll`)
    if (process.env.SKAERM) await usik.first().scrollIntoViewIfNeeded().then(() => page.screenshot({ path: process.env.SKAERM + '-' + tema + '.png' }))
    await ctx.close(); console.log(`${tema}: OK`)
  }
  console.log('coach-klip-usikker-2560: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
