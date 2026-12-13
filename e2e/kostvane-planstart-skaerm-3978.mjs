import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, APP_URL } from './harness.mjs'
import { seed } from './kost-set-paa-main.spec.mjs'
const s = seed()
const plus = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
// Planen starter i morgen (som soendag aften foer en uge fra mandag): alle 7 dage flyttes 3+1 dage frem.
for (const p of s.tables.kostplan_v1_plans) p.valid_from = plus(p.valid_from, 4)
for (const v of s.tables.kostplan_v1_versions) v.effective_from = plus(v.effective_from, 4)
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
let fejl = null
try {
  for (const [w, h, navn] of [[390, 844, '390'], [1280, 900, '1280']]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' }), page = await ctx.newPage()
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
    await page.getByRole('button', { name: 'Uge og indkøb' }).first().click({ timeout: 15000 })
    const kort = page.getByText(/af \d kostdage/).first()
    await kort.waitFor({ timeout: 20000 })
    const tekst = await kort.innerText()
    console.log(navn, tekst)
    if (!/0 af 7 kostdage/.test(tekst)) throw new Error('forventede 0 af 7: ' + tekst)
    await kort.scrollIntoViewIfNeeded()
    await page.screenshot({ path: `plan/3978/3978-kostvane-planstart-${navn}.png` })
    await ctx.close()
  }
  console.log('PASS 3978')
} catch (e) { fejl = e } finally { await browser.close(); await vite.stop(); await mock.close?.() }
if (fejl) { console.error('FAIL 3978', fejl); process.exitCode = 1 }
