// ORDRE 2513 · coachens ugedagsknapper (Rediger pas, dag, Gem) er mindst 44x44 px, ingen vandret scroll, valgt dag tydelig.
// Koersel: E2E_VITE_PORT=5500 E2E_MOCK_PORT=8900 VITE_SUPABASE_URL=http://127.0.0.1:8900 node e2e/coach-ugedagsknapper-2513.spec.mjs
import assert from 'node:assert/strict'
import { COACH_USER } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { seed } from './coach-ret-uge-maal-2500.mjs'
const s = seed(); const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const maal = []
try {
  for (const [bredde, hoejde, tema] of [[390, 844, 'lys'], [390, 844, 'moerk'], [1280, 800, 'lys'], [1280, 800, 'moerk']]) {
    const ctx = await browser.newContext({ viewport: { width: bredde, height: hoejde } }); const page = await ctx.newPage()
    await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(COACH_USER.email); await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click(); await page.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
    await page.evaluate(v => (v === 'lys' ? document.documentElement.setAttribute('data-tema', 'lys') : document.documentElement.removeAttribute('data-tema')), tema)
    await page.getByRole('button', { name: 'Åbn programmet for Testatlet' }).first().click({ timeout: 15000 })
    await page.getByRole('button', { name: 'Rediger', exact: true }).first().waitFor({ timeout: 8000 })
    await page.getByRole('button', { name: 'Rediger', exact: true }).last().click()
    const gruppe = page.getByRole('group', { name: 'Fast ugedag (valgfri)' }); await gruppe.waitFor({ timeout: 8000 })
    const knapper = gruppe.getByRole('button'); const n = await knapper.count(); assert.equal(n, 8, 'Man..Søn og Ingen')
    for (let i = 0; i < n; i++) {
      const b = await knapper.nth(i).boundingBox(); const navn = await knapper.nth(i).innerText()
      maal.push(`${bredde} ${tema} ${navn}: ${Math.round(b.width)}x${Math.round(b.height)}`)
      assert.ok(b.width >= 43.5 && b.height >= 43.5, `${bredde} ${tema} ${navn}: mindst 44x44, var ${b.width}x${b.height}`)
    }
    await knapper.nth(1).click()
    const valgt = gruppe.locator('button[aria-pressed="true"]'); assert.equal(await valgt.count(), 1); assert.equal((await valgt.innerText()).trim().toLowerCase(), 'tir')
    const [bg, kant] = await valgt.evaluate(e => { const c = getComputedStyle(e); return [c.backgroundColor, c.borderColor] })
    const andenKant = await knapper.nth(3).evaluate(e => getComputedStyle(e).borderColor)
    assert.notEqual(kant, andenKant, 'valgt dag har egen kant'); assert.notEqual(bg, 'rgba(0, 0, 0, 0)', 'valgt dag har baggrund')
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${bredde} ${tema}: ingen vandret scroll`)
    await ctx.close()
  }
  console.log('coach-ugedagsknapper-2513: OK\n' + maal.filter((_, i) => i % 8 === 0 || true).slice(0, 8).join('\n'))
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
