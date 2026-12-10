// ORDRE 3772: datoen paa seneste vaegt i Kost i dag (3751): 12 dage gammel viser dansk dato, ny vaegt viser "i dag" efter genindlaesning.
// Koersel: E2E_VITE_PORT=5372 E2E_MOCK_PORT=8972 VITE_SUPABASE_URL=http://127.0.0.1:8972 node e2e/kost-vaegt-dato-3772.spec.mjs
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed, kostPakkeTilAtlet } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
const DAY = 864e5
const NU = new Date(process.env.E2E_NU || '2026-11-28T12:00:00Z')
const UT = 'C:/Users/nugga/Hara/plan/3772'; mkdirSync(UT, { recursive: true })
const seed = buildSeed({ now: NU }); kostPakkeTilAtlet(seed.tables, { now: NU })
seed.tables.weight_logs = [{ id: '37720000-0000-4000-8000-000000000001', athlete_id: ATHLETE_ID, weight: 82.3,
  logged_at: new Date(NU.getTime() - 12 * DAY).toISOString().slice(0, 10) }]
const mock = createMockSupabase({ users: seed.users, tables: structuredClone(seed.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const tekst = page => page.evaluate(() => document.querySelector('[data-kost-i-dag-vaegt]')?.textContent || '')
let fejl = 0
try {
  for (const tema of ['lys', 'moerk']) {
    mock.table('weight_logs').splice(0, Infinity, ...structuredClone(seed.tables.weight_logs))
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' }); const page = await ctx.newPage(); page.setDefaultNavigationTimeout(240000); page.setDefaultTimeout(60000)
    page.on('pageerror', e => { fejl++; console.log('pageerror', e.message) })
    await page.clock.setFixedTime(NU)
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 90000 })
    const kort = page.getByRole('region', { name: 'Kost i dag' }); await kort.waitFor({ state: 'visible', timeout: 90000 })
    await page.waitForFunction(() => /Vægt: 82,3 kg/.test(document.querySelector('[data-kost-i-dag-vaegt]')?.textContent || ''), null, { timeout: 90000 })
    const gammel = await tekst(page)
    assert.match(gammel, /Vægt: 82,3 kg \(16\. nov\.\)/, `gammel vaegt skal vise dansk dato, fik: ${gammel}`)
    assert.ok(!/i dag\)/.test(gammel), 'gammel vaegt maa ikke staa som i dag')
    if (tema === 'lys') await page.screenshot({ path: `${UT}/1-gammel-vaegt-lys-390.png` })
    if (tema === 'moerk') await page.screenshot({ path: `${UT}/2-gammel-vaegt-moerk-390.png` })
    if (tema === 'lys') {
      await kort.getByLabel('Vægt i kg').fill('81,6')
      await kort.getByRole('button', { name: 'Gem vægt' }).click()
      await page.waitForFunction(() => /Vægt: 81,6 kg \(i dag\)/.test(document.querySelector('[data-kost-i-dag-vaegt]')?.textContent || ''), null, { timeout: 90000 })
      await page.reload()
      await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 90000 })
      await page.getByRole('region', { name: 'Kost i dag' }).waitFor({ state: 'visible', timeout: 90000 })
      await page.waitForFunction(() => /Vægt: 81,6 kg \(i dag\)/.test(document.querySelector('[data-kost-i-dag-vaegt]')?.textContent || ''), null, { timeout: 90000 })
      await page.screenshot({ path: `${UT}/3-ny-vaegt-i-dag-390.png` })
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 391), 'vandret scroll ved 390 px')
    await ctx.close()
  }
  assert.equal(fejl, 0, 'pageerror')
  console.log('EFTER 3772: gammel vaegt viser 16. nov., ny vaegt viser i dag efter genindlaesning, lys og moerk')
} finally { await browser.close(); await vite.stop(); await mock.close?.() }
process.exit(0)
