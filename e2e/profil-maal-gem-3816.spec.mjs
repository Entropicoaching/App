// ORDRE 3816: atletens vægtklasse og kropsvægtmål på Profil står der efter Gem og genindlæsning (mock, syntetisk atlet, 390x844).
// Kører mod vite dev (StrictMode), hvor plan\3795\TJEK.md fund 1 altid slukkede formularen.
// Kørsel: E2E_VITE_PORT=5816 E2E_MOCK_PORT=8816 VITE_SUPABASE_URL=http://127.0.0.1:8816 node e2e/profil-maal-gem-3816.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { ATHLETE_USER, buildSeed } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { launchBrowser, startVite, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const FAST = new Date('2026-12-10T08:00:00Z')
const seed = buildSeed({ now: FAST })
const mock = createMockSupabase({ users: seed.users, tables: structuredClone(seed.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' }); const page = await ctx.newPage()
  page.setDefaultNavigationTimeout(240000); page.setDefaultTimeout(60000)
  const fejl = []
  page.on('pageerror', err => fejl.push(err.message))
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  await page.clock.setFixedTime(FAST)
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} })
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  const hjem = () => page.getByRole('button', { name: 'Hjem', exact: true }).first().waitFor({ state: 'attached', timeout: 25000 })
  const aabnProfil = async () => {
    await page.locator('[data-entropi2-bundnav] summary').first().click(); await page.getByRole('button', { name: 'Mig', exact: true }).first().click()
    await page.locator('section[aria-label="Mine mål og stævne"]').waitFor({ state: 'visible', timeout: 15000 })
    await page.waitForFunction(() => !document.body.innerText.includes('Henter dine mål'), null, { timeout: 10000 })
  }
  const kort = () => page.locator('section[aria-label="Mine mål og stævne"]').innerText()
  await hjem(); await aabnProfil()

  // 1. Atleten taster vægtklasse og kropsvægtmål og trykker Gem.
  await page.locator('summary', { hasText: 'Rediger mål og stævne' }).click()
  await page.locator('#entropi2-profile-goal-weight_class').fill('93')
  await page.locator('#entropi2-profile-goal-target_weight').fill('91,5')
  assert.equal(await page.locator('#entropi2-profile-goal-weight_class').inputValue(), '93', 'indtastningen bliver stående')
  await page.getByRole('button', { name: 'Gem mål' }).click()
  await page.getByText(/Gemt på denne enhed/).first().waitFor({ state: 'visible', timeout: 10000 })

  // 2. Genindlæsning: målene står der stadig.
  await page.reload(); await hjem(); await aabnProfil()
  const k = await kort()
  assert.ok(/93 kg/.test(k) && /91,5 kg/.test(k), `målene står efter genindlæsning: ${k.slice(0, 300)}`)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'intet vandret overløb')
  await page.locator('section[aria-label="Mine mål og stævne"]').scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(OUT_DIR, 'profil-maal-gem-3816.png') })
  assert.deepEqual(fejl, [], `sidefejl ${JSON.stringify(fejl)}`)
  await ctx.close(); console.log('3816: OK')
} finally {
  await browser.close(); await vite.stop(); await mock.close?.()
}
