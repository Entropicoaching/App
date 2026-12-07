// 3063: "Udfyld dagsform" står ikke over den åbne fulde dagsform ved 390 px; gem virker. Kun syntetisk testatlet.
// Kør på egne porte: VITE_SUPABASE_URL=http://127.0.0.1:8996 E2E_VITE_PORT=5196 E2E_MOCK_PORT=8996 node e2e/dagsform-knap-3063.spec.mjs
import { buildSeed, ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, chromium, APP_URL, MOCK_PORT } from './harness.mjs'

const s = buildSeed()
const vite = await startVite()
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
await mock.listen(MOCK_PORT)
const browser = await launchBrowser().catch(() => chromium.launch({ headless: true, channel: 'msedge' }))
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const fejl = []
  page.on('pageerror', e => fejl.push(e.message))
  await page.goto(APP_URL)
  await page.evaluate(() => { try { localStorage.clear() } catch { /* ignoreret */ } })
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  const knap = page.getByRole('button', { name: 'Udfyld dagsform', exact: true })
  await knap.first().waitFor({ state: 'visible', timeout: 20000 })
  const foer = await knap.count()
  console.log('knapper foer aaben form:', foer)
  const quick = page.locator('[data-home-quick-logs] button').first()
  console.log('quicklogs foerste knap:', (await quick.innerText()).replace(/\s+/g, ' '))
  await knap.first().click()
  await page.waitForTimeout(1000)
  const efter = await knap.count()
  console.log('knapper efter aaben form:', efter)
  if (efter !== 0) throw new Error(`"Udfyld dagsform" står stadig ${efter} gange over den åbne form`)
  await page.screenshot({ path: 'C:/Users/nugga/Hara/plan/3063/dagsform-390.png' })
  const form = page.locator('[data-home-quick-logs]')
  await page.getByRole('button', { name: /^Gem/ }).first().scrollIntoViewIfNeeded()
  console.log('gem-knapper:', await page.getByRole('button', { name: /^Gem/ }).allInnerTexts())
  console.log('knapper:', (await form.getByRole('button').allInnerTexts()).join('/').slice(0, 300)); for (const i of [2, 7, 12, 17]) await form.locator('button').nth(i).click()
  await page.getByRole('button', { name: /^Gem dagsform|^Gem$/ }).first().click()
  const idag = () => mock.table('readiness_logs').filter(r => r.athlete_id === ATHLETE_ID && String(r.logged_date) === new Date().toLocaleDateString('sv-SE'))
  for (let i = 0; i < 40 && !idag().length; i++) await page.waitForTimeout(250)
  if (!idag().length) console.log((await page.locator('body').innerText()).replace(/s+/g, ' ').slice(0, 900))
  if (!idag().length) throw new Error('Gem skrev ingen dagsform for i dag i mocken')
  console.log('gem virker')
  if (fejl.length) throw new Error('sidefejl: ' + fejl.join(' | '))
  console.log('dagsform-knap-3063 OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally {
  await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
}
