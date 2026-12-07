// ORDRE 3179: ugeskiftet søndag til mandag med frosset tid (Playwright clock) i Europe/Copenhagen og UTC, som atlet ved 390 px.
// Hjem siger aldrig "En ny uge er startet" søndag aften, og Program viser samme uge som Hjem efter dansk kalenderdag.
// Kørsel: E2E_VITE_PORT=5379 E2E_MOCK_PORT=8979 VITE_SUPABASE_URL=http://127.0.0.1:8979 node e2e/ugeskifte-3179.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { ugeskifteSeed, TIDER } from './ugeskifte-3179-seed.mjs'

const vite = await startVite(), browser = await launchBrowser()
try {
  for (const t of TIDER) {
    const mock = createMockSupabase(ugeskifteSeed()); await mock.listen(MOCK_PORT)
    const fejl = []
    try {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: t.tz })
      await ctx.addInitScript(({ id }) => {
        try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
        localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
      }, { id: ATHLETE_ID })
      const page = await ctx.newPage(); page.setDefaultTimeout(15000)
      page.on('pageerror', e => fejl.push(e.message))
      await page.clock.setFixedTime(new Date(t.at))
      await page.goto(APP_URL)
      await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
      await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      const kort = page.locator('[data-u9-pas]')
      await kort.waitFor({ state: 'visible', timeout: 30000 })
      await page.getByRole('button', { name: /Start (dagens|næste) pas/ }).first().waitFor()
      await page.waitForTimeout(800)
      const hjem = await kort.innerText()
      assert.doesNotMatch(hjem, /En ny uge er startet/, `${t.navn}: Hjem må ikke bede om genindlæsning lige efter login`)
      const soendag = t.dag === '2026-12-06'
      if (soendag) {
        assert.match(hjem, /Passet hører til næste uge\. Du kan registrere det fra 7\. dec\./, `${t.navn}: søndag forklarer, hvornår passet kan registreres`)
        assert.match(await page.locator('main, #root').first().innerText(), /Ugens check-in mangler/, `${t.navn}: check-in-linjen står søndag`)
      } else {
        assert.equal(await page.getByRole('button', { name: 'Start dagens pas' }).first().isEnabled(), true, `${t.navn}: mandagens pas kan startes`)
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 391, `${t.navn}: vandret scroll ved 390 px`)
      await page.screenshot({ path: join(OUT_DIR, `3179-${t.navn}-hjem.png`), fullPage: true })
      await page.getByRole('button', { name: 'Kost', exact: true }).first().click()
      const kost = page.getByRole('region', { name: 'Kost i dag' }); await kost.waitFor({ timeout: 20000 })
      await kost.getByText(/1\.050 kcal/).first().waitFor({ timeout: 15000 })
      await page.getByRole('button', { name: 'Program', exact: true }).first().click()
      const forventet = soendag ? 'Uge 1 · 30. nov. til 6. dec.' : 'Uge 2 · 7. dec. til 13. dec.'
      await page.getByText(forventet, { exact: true }).first().waitFor({ timeout: 15000 })
      await page.screenshot({ path: join(OUT_DIR, `3179-${t.navn}-program.png`), fullPage: true })
      assert.deepEqual(fejl, [], `${t.navn}: browserfejl`)
      console.log(`OK ${t.navn}`)
      await ctx.close()
    } finally { await mock.close().catch(() => {}) }
  }
  console.log('ugeskifte-3179: OK, seks frosne tider i København og UTC ved 390 px')
} catch (e) { console.error('FAIL ugeskifte-3179', e); process.exitCode = 1 }
finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}) }
