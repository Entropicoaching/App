// ORDRE 2543: coachens klipliste viser atletens notat paa raekken (mock, syntetisk coach og klip, 390x844, lys og moerk).
// Koersel: E2E_VITE_PORT=5543 E2E_MOCK_PORT=8943 VITE_SUPABASE_URL=http://127.0.0.1:8943 node e2e/coach-klip-notat-2543.spec.mjs
import assert from 'node:assert/strict'
import { buildSeed, COACH_USER } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
const NOTAT = 'Syntetisk notat: knaeet goer ondt i bunden ' + 'x'.repeat(900)
const s = buildSeed({ withAnalyzedVideo: true })
s.tables.video_analyses[0].session_context.athlete_note = NOTAT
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
    const linje = page.locator('[data-klip-notat]')
    await linje.first().waitFor({ state: 'visible', timeout: 15000 })
    assert.equal(await linje.count(), 1, `${tema}: notatet staar én gang`)
    const tekst = await linje.first().innerText()
    assert.match(tekst, /^Atletens notat: Syntetisk notat: knaeet goer ondt/, `${tema}: notatets tekst`)
    const m = await linje.first().evaluate(el => ({ h: el.getBoundingClientRect().height, lh: parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.5, ell: getComputedStyle(el).textOverflow, clipped: el.scrollWidth > el.clientWidth }))
    assert.equal(m.ell, 'ellipsis'); assert.ok(m.clipped, `${tema}: langt notat afkortes`); assert.ok(m.h < m.lh * 1.6, `${tema}: én linje (${m.h} mod ${m.lh})`)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema}: ingen vandret scroll`)
    if (process.env.SKAERM) await linje.first().scrollIntoViewIfNeeded().then(() => page.screenshot({ path: process.env.SKAERM + '-' + tema + '.png' }))
    await ctx.close(); console.log(`${tema}: OK`)
  }
  console.log('coach-klip-notat-2543: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
