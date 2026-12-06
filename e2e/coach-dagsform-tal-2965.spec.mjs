// ORDRE 2965: coachens Oversigt viser atletens dagstal (søvnkvalitet, vand, kost færdig, sult) som én linje under Parathed i dag.
// Smerten står kun i rækken, ikke i linjen. 390x844 og 1280x800, Chromium, mock, kun syntetiske data.
// Egen kørsel: E2E_VITE_PORT=5965 E2E_MOCK_PORT=8965 VITE_SUPABASE_URL=http://127.0.0.1:8965 node e2e/coach-dagsform-tal-2965.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_ID, COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

async function main() {
  const seed = buildSeed({ withLogs: true })
  const dag = seed.tables.readiness_logs[0].logged_date
  seed.tables.readiness_logs[0].hunger = 3
  seed.tables.tracking_daily_v1 = [{ athlete_id: ATHLETE_ID, logged_date: dag, sleep_quality: 4, pain: 6, pain_location: 'venstre knæ', water_ml: 2400, kost_done_at: `${dag}T18:00:00Z` }]
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []
  try {
    for (const vp of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
      const ctx = await browser.newContext({ viewport: vp })
      const page = await ctx.newPage(); page.setDefaultTimeout(15000); page.on('pageerror', e => fejl.push(e.message))
      await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
      await page.goto(APP_URL)
      await page.locator('#athlete-auth-email').fill(COACH_USER.email)
      await page.locator('#athlete-auth-password').fill(COACH_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click({ timeout: 30000 })
      await page.getByRole('button', { name: /Oversigt/ }).first().click()
      const kort = page.getByText('Parathed i dag').first()
      await kort.waitFor({ state: 'visible' })
      const linje = page.getByText('Søvnkvalitet 4/5 · Vand 2400 ml · Kost færdig · Sult 3/5')
      await linje.first().waitFor({ state: 'visible' })
      assert.equal(await linje.count(), 1, 'linjen står én gang')
      const krop = await page.evaluate(() => document.body.innerText)
      assert.equal((krop.match(/Smerte\s+6\/10/gi) || []).length, 1, 'smerten står kun i rækken')
      assert.ok(!/Søvnkvalitet 4\/5 · Vand 2400 ml · Kost færdig · Sult 3\/5[^\n]*Smerte/.test(krop), 'linjen indeholder ikke smerte')
      const bredde = await page.evaluate(() => document.documentElement.scrollWidth)
      assert.ok(bredde <= vp.width + 1, `vandret scroll (${bredde} px) ved ${vp.width}`)
      await page.screenshot({ path: join(OUT_DIR, `coach-dagstal-2965-${vp.width}.png`), fullPage: false })
      console.log(`OK ${vp.width}x${vp.height}`)
      await ctx.close()
    }
    assert.deepEqual(fejl, [], 'ingen sidefejl')
    console.log('GRØN: coachen ser dagens søvnkvalitet, vand, kost færdig og sult som én linje ved 390 og 1280 px.')
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close(); await vite.stop(); await mock.close() }
}
main()
