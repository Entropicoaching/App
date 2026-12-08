// ORDRE 3347: enkel visning viser Hjems check-in-påmindelse, også når ugens pas ikke er klaret; ét tryk åbner check-in. 390 px, lys og mørk.
// Mock, kun syntetiske data. Egen kørsel: E2E_VITE_PORT=5347 E2E_MOCK_PORT=8347 VITE_SUPABASE_URL=http://127.0.0.1:8347 node e2e/enkel-checkin-3347.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

// Tirsdag kl. 13 dansk tid i indeværende uge: inde i påmindelsens vindue, ugens pas ikke klaret.
const mandag = new Date(); mandag.setUTCDate(mandag.getUTCDate() - ((mandag.getUTCDay() + 6) % 7)); mandag.setUTCHours(0, 0, 0, 0)
const FAST = new Date(mandag.getTime() + 36 * 3600 * 1000)

async function koer(browser, farve) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: farve })
  try {
    await ctx.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
    const page = await ctx.newPage(); page.setDefaultTimeout(15000)
    await page.clock.setFixedTime(FAST)
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.waitForTimeout(3000)
    await page.locator('[data-entropi2-bundnav] summary').first().click()
    await page.locator('[data-entropi2-bundnav] button[data-konto-punkt]', { hasText: 'Mig' }).first().click()
    const valg = page.locator('[data-enkel-visning-til]')
    await valg.scrollIntoViewIfNeeded()
    await valg.click()
    await page.getByRole('button', { name: 'Tilbage', exact: true }).first().click()
    await page.locator('[data-enkel-visning]').waitFor({ state: 'visible' })
    const paamindelse = page.locator('[data-home-reminder]')
    await paamindelse.waitFor({ state: 'visible', timeout: 15000 })
    console.log(farve, 'PAAMINDELSE:', (await paamindelse.innerText()).trim(), ' AABNER-KORT:', await page.locator('[data-checkin-aabner-selv],[data-checkin-mangler]').count())
    await paamindelse.scrollIntoViewIfNeeded()
    if (farve === 'light') await page.screenshot({ path: join('C:/Users/nugga/Hara/plan/3347', 'enkel-checkin-3347-390-lys.png') })
    await page.screenshot({ path: join(OUT_DIR, `enkel-checkin-3347-390-${farve}.png`) })
    await paamindelse.click()
    await page.locator('[data-home-checkin] form').waitFor({ state: 'visible', timeout: 10000 })
    console.log(farve, 'CHECK-IN AABEN: ja')
  } finally { await ctx.close() }
}

async function main() {
  const seed = buildSeed()
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  try { await koer(browser, 'light'); await koer(browser, 'dark') }
  finally { await browser.close(); await vite.stop(); await mock.close?.() }
}
main().catch(e => { console.error(e); process.exitCode = 1 })
