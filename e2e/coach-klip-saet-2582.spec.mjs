// ORDRE 2582: coachens klipkort siger hvilket sæt klippet hører til (mock, syntetisk coach og klip, 390x844, lys og moerk).
// Koersel: E2E_VITE_PORT=5582 E2E_MOCK_PORT=8982 VITE_SUPABASE_URL=http://127.0.0.1:8982 node e2e/coach-klip-saet-2582.spec.mjs
import assert from 'node:assert/strict'
import { buildSeed, COACH_USER } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
const s = buildSeed({ withAnalyzedVideo: true })
const klip = s.tables.video_analyses[0]
Object.assign(klip, { status: 'draft', load_kg: 80, reps_count: 3 })
Object.assign(klip.session_context, { video_set: { set_id: 's1', set_key: 'k1', set_number: 2, exercise_id: 'e1', exercise_name: 'Knæbøjning', lift: 'squat', load_kg: 80, reps: 3 } })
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
    const linje = page.locator('[data-klip-saet]')
    await linje.first().waitFor({ state: 'visible', timeout: 15000 })
    assert.equal(await linje.count(), 1, `${tema}: sætlinjen står én gang`)
    assert.equal((await linje.first().innerText()).trim(), 'Knæbøjning · sæt 2 · 80 kg · 3 gentagelser')
    assert.equal(await page.getByText('80 kg').count(), 1, `${tema}: kg står kun i sætlinjen`)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema}: ingen vandret scroll`)
    if (process.env.SKAERM) await linje.first().scrollIntoViewIfNeeded().then(() => page.screenshot({ path: process.env.SKAERM + '-' + tema + '.png' }))
    await ctx.close(); console.log(`${tema}: OK`)
  }
  console.log('coach-klip-saet-2582: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
