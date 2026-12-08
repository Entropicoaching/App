// ORDRE 3259 (Marc 7. dec.: "har nogle atleter der stadig er emget forvirrede over appen"; 6. dec.: "kost og appens funktionalitet er helt sikkert prioritet").
// Atlet med godkendt kostplan og Enkel visning slået til: kan atleten nå Kost fra Hjem med højst to tryk, se dagens plan
// og logge et planlagt måltid og et glas vand? Mock, 390x844, kun syntetisk data. Mocken har ingen RLS.
// Kør: E2E_VITE_PORT=5379 E2E_MOCK_PORT=8979 VITE_SUPABASE_URL=http://127.0.0.1:8979 node e2e/enkel-kost-3259.spec.mjs
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, APP_URL } from './harness.mjs'
import { seed as ugeSeed } from './kost-set-paa-main.spec.mjs'

const MOBILE = { width: 390, height: 844 }
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }

const s = ugeSeed()
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), errors = []
let fejl = null
try {
  const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'dark' }), page = await ctx.newPage()
  page.on('pageerror', err => errors.push(err.message))
  await page.addInitScript(id => { try { localStorage.setItem(`entropi_enkel_visning:${id}`, '1') } catch { /* ignoreret */ } }, ATHLETE_ID)
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.locator('[data-enkel-visning]').waitFor({ timeout: 20000 })
  krav(await page.locator('[data-u9-pas]').count() === 0, 'Enkel visning er ikke slået til på Hjem')
  // Tryk 1: Kost i bundmenuen.
  const kostKnap = page.getByRole('button', { name: 'Kost', exact: true }).first()
  await kostKnap.waitFor({ timeout: 15000 })
  await kostKnap.click()
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
  console.log('KOST nået med 1 tryk, dagens plan synlig')
  // Planlagt måltid.
  const maaltid = kost.locator('[aria-label$=": spist som planlagt"]').first()
  await maaltid.waitFor({ timeout: 15000 })
  await maaltid.click()
  const t0 = Date.now(), iDag = () => mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID && r.date === s.today)
  while (!iDag().some(r => ['Morgenmad', 'Frokost', 'Aftensmad'].includes(r.meal)) && Date.now() - t0 < 15000) await page.waitForTimeout(250)
  krav(iDag().some(r => ['Morgenmad', 'Frokost', 'Aftensmad'].includes(r.meal)), 'planlagt måltid blev ikke gemt i meal_logs')
  console.log('MÅLTID gemt')
  // Vand.
  const vand = kost.locator('[aria-label="Drukket 250 ml vand"]').first()
  await vand.scrollIntoViewIfNeeded(); await vand.click()
  await page.getByText(/250( af [\d.]+)? ml/).first().waitFor({ timeout: 15000 })
  console.log('VAND logget')
  krav(await page.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px')
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
  console.log('PASS 3259')
} catch (e) { fejl = e } finally { await browser.close(); await vite.stop(); await mock.close?.() }
if (fejl) { console.error('FAIL 3259', fejl); process.exitCode = 1 }
