// ORDRE 3959: ingredienser én gang og væskemål bag en lukket knap. Mock, 390x844, syntetisk data.
// Kør: E2E_VITE_PORT=5391 E2E_MOCK_PORT=8991 VITE_SUPABASE_URL=http://127.0.0.1:8991 node e2e/kost-faerre-gentagelser-3959.spec.mjs
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, APP_URL } from './harness.mjs'
import { seed as ugeSeed } from './kost-set-paa-main.spec.mjs'

const MOBILE = { width: 390, height: 844 }
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const s = ugeSeed()
for (const v of s.tables.kostplan_v1_versions) v.calculation_basis = { ...(v.calculation_basis ?? {}), opskrift_ids: ['hh-wrap-kylling-hummus', null] }
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), errors = []
let fejl = null
try {
  const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'dark' }), page = await ctx.newPage()
  page.on('pageerror', err => errors.push(err.message))
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
  const opskrift = kost.locator('[data-opskrift="hh-wrap-kylling-hummus"]')
  await opskrift.waitFor({ timeout: 15000 })
  const maaltider = await kost.locator('button', { hasText: 'som planlagt' }).first().locator('xpath=..').innerText()
  krav(/kcal · .* g protein/.test(maaltider), 'måltidet med opskrift skal vise kcal og protein: ' + maaltider)
  krav(await page.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px (Kost i dag)')
  await kost.scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'plan/3959/3959-kost-i-dag-390.png' })
  await page.getByRole('button', { name: 'Uge og indkøb' }).click()
  const lag = page.locator('[data-kost-detaljer="aaben"]'); await lag.waitFor({ timeout: 10000 })
  const vand = lag.locator('[data-kost-vand]'); await vand.waitFor({ timeout: 10000 })
  krav(await vand.evaluate(el => !el.open), 'væskemålet skal være lukket som standard')
  krav(await lag.evaluate(el => el.lastElementChild.hasAttribute('data-kost-vand')), 'væskemålet skal stå sidst i laget')
  krav(await page.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px (Uge og indkøb)')
  await lag.evaluate(el => el.scrollIntoView())
  await page.screenshot({ path: 'plan/3959/3959-uge-og-indkoeb-390.png' })
  console.log('LAG:', (await lag.innerText()).slice(0, 300).split('\n').join(' | '))
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
  console.log('PASS 3959')
} catch (e) { fejl = e } finally { await browser.close(); await vite.stop(); await mock.close?.() }
if (fejl) { console.error('FAIL 3959', fejl); process.exitCode = 1 }
