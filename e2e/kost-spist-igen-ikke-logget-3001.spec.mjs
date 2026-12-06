// Ordre 3001 (Marc 6. dec. kl. 08, flowgennemgang 2997 fund 1): et måltid logget i dag via Nyt måltid står ikke også under "Spist igen". 390 px. Kun syntetisk "Atlet W".
// Kør: E2E_VITE_PORT=5301 E2E_MOCK_PORT=8901 VITE_SUPABASE_URL=http://127.0.0.1:8901 UD_MAPPE=<mappe> node e2e/kost-spist-igen-ikke-logget-3001.spec.mjs
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, APP_URL } from './harness.mjs'
import { seed as ugeSeed } from './kost-set-paa-main.spec.mjs'

const MOBILE = { width: 390, height: 844 }
const UD = process.env.UD_MAPPE || join(import.meta.dirname, '..', 'plan', '3001')
mkdirSync(UD, { recursive: true })
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }

const s = ugeSeed()
s.tables.meal_logs = (s.tables.meal_logs ?? []).filter(r => r.athlete_id !== ATHLETE_ID)
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), errors = []
let fejl = null
try {
  const ctx = await browser.newContext({ viewport: MOBILE }), page = await ctx.newPage()
  page.on('pageerror', err => errors.push(err.message))
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch { /* ignoreret */ } }); await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.waitFor({ state: 'visible', timeout: 20000 })
  await kost.getByLabel('Nyt måltid').fill('skyr')
  await kost.getByRole('button', { name: /^Vælg / }).first().click({ timeout: 15000 })
  await kost.getByRole('button', { name: /^Log / }).click()
  await kost.getByRole('button', { name: /^Ret mængde: .*[Ss]kyr/ }).waitFor({ timeout: 15000 })
  await page.waitForTimeout(2000)
  const skyr = mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID && /skyr/i.test(r.meal))
  krav(skyr.length === 1, `forventede én skyr-række, fandt ${skyr.length}`)
  krav(await kost.getByRole('button', { name: /^Spist igen: .*[Ss]kyr/ }).count() === 0, 'skyr er logget i dag og må ikke stå under Spist igen')
  krav(await page.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px')
  await kost.scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(UD, '3001-spist-igen-390.png') })
  console.log(JSON.stringify({ skyrRaekker: skyr.length, spistIgenSkyr: 0 }))
  await ctx.close()
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
} catch (e) { fejl = e } finally { await browser.close(); await vite.stop(); await mock.close?.() }
if (fejl) { console.error(fejl); process.exitCode = 1 }
