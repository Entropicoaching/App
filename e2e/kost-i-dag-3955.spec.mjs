// ORDRE 3955: Se opskrift ved planmåltidet, Annuller på ret-knappen og hele tal i hovedlinjen. Mock, 390x844, syntetisk data.
// Kør: E2E_VITE_PORT=5391 E2E_MOCK_PORT=8991 VITE_SUPABASE_URL=http://127.0.0.1:8991 node e2e/kost-i-dag-3955.spec.mjs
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
  krav(await kost.locator('[data-opskrift]').count() === 1, 'Se opskrift skal kun stå ved måltidet med opskrift_id')
  await opskrift.locator('summary').click()
  const tal = await kost.locator('[data-kost-i-dag-tal]').innerText()
  krav(!/\d,\d/.test(tal), 'hovedlinjen har decimaler: ' + tal)
  krav(await page.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px')
  await opskrift.scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'plan/3955/3955-kost-i-dag-opskrift-390.png' })
  console.log('HOVEDLINJE:', tal.replace(/\n/g, ' | '))
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
  console.log('PASS 3955')
} catch (e) { fejl = e } finally { await browser.close(); await vite.stop(); await mock.close?.() }
if (fejl) { console.error('FAIL 3955', fejl); process.exitCode = 1 }
