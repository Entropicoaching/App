// ORDRE 3150: kropsvaegt kan skrives og ses i Kost og staar ogsaa paa Hjem (mock, syntetisk atlet, 390x844).
// Koersel: E2E_VITE_PORT=5350 E2E_MOCK_PORT=8950 VITE_SUPABASE_URL=http://127.0.0.1:8950 node e2e/kost-vaegt-3150.spec.mjs
import assert from 'node:assert/strict'
import { ATHLETE_USER, buildSeed, kostPakkeTilAtlet } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
const seed = buildSeed(); kostPakkeTilAtlet(seed.tables)
const mock = createMockSupabase({ users: seed.users, tables: structuredClone(seed.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' }); const page = await ctx.newPage()
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kort = page.getByRole('region', { name: 'Kost i dag' }); await kort.waitFor({ state: 'visible', timeout: 20000 })
  const blok = kort.locator('[data-kost-i-dag-vaegt]'); await blok.waitFor({ timeout: 15000 })
  const felt = kort.getByLabel('Vægt i kg'); await felt.fill('81,6')
  await kort.getByRole('button', { name: 'Gem vægt' }).click()
  await page.waitForFunction(() => /Vægt: 81,6 kg/.test(document.querySelector('[data-kost-i-dag-vaegt]')?.textContent || ''), null, { timeout: 15000 })
  await page.screenshot({ path: 'C:/Users/nugga/Hara/plan/3150/1-kost-vaegt-390.png' })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 391), 'vandret scroll ved 390 px')
  await page.getByRole('button', { name: 'Hjem', exact: true }).first().click()
  await page.waitForFunction(() => /Klaret: vægt ✓/.test(document.body.innerText), null, { timeout: 15000 })
  console.log('EFTER 3150: vaegt 81,6 gemt i Kost, Hjem viser Klaret: vaegt')
  await ctx.close()
} finally { await browser.close(); await vite.stop(); await mock.close?.() }
process.exit(0)
