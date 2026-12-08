// Ordre 3289 (Marc 7. dec. kl. 13:19 og 13:51: forvirrede atleter, Enkel visning): en kostklient i Enkel visning ved 390 px
// ser "X af Y måltider" og protein mod plan på Hjem og logger næste planmåltid med ét tryk (Kost i dags egen "spist som planlagt").
// Kun syntetisk "Atlet W", mock uden RLS. Kør: E2E_VITE_PORT=5289 E2E_MOCK_PORT=8289 VITE_SUPABASE_URL=http://127.0.0.1:8289 node e2e/enkel-kost-3289.spec.mjs
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, APP_URL } from './harness.mjs'
import { seed as ugeSeed } from './kost-set-paa-main.spec.mjs'

const MOBILE = { width: 390, height: 844 }
const raekker = (mock, today) => mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID && r.date === today)
async function until(fn, timeout = 15000) {
  const end = Date.now() + timeout
  for (;;) {
    const v = await fn()
    if (v) return v
    if (Date.now() > end) throw new Error('tiden løb ud')
    await new Promise(r => setTimeout(r, 200))
  }
}

const s = ugeSeed()
s.tables.meal_logs = (s.tables.meal_logs ?? []).filter(r => r.athlete_id !== ATHLETE_ID)
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), fejl = []
let svigt = null
try {
  const ctx = await browser.newContext({ viewport: MOBILE })
  await ctx.addInitScript(({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
  }, { id: ATHLETE_ID })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000); page.on('pageerror', e => fejl.push(e.message))
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.locator('[data-enkel-visning]').waitFor({ state: 'visible', timeout: 20000 })

  // 1. Uden at forlade Enkel visning: "0 af 2 måltider" og protein mod plan, og én knap til næste planmåltid.
  const kort = page.locator('[data-enkel-kost]')
  await kort.waitFor({ state: 'visible' })
  const tekst0 = await kort.innerText()
  assert.match(tekst0, /0 af 2 måltider/, tekst0)
  assert.match(tekst0, / 0 af \d+ g protein/, tekst0)
  assert.match(tekst0, / 0 af \d+ kcal/, tekst0) // 3328
  const knap = kort.locator('button')
  assert.equal(await knap.count(), 1)
  assert.match(await knap.first().innerText(), /som planlagt/)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px')
  const navn = (await knap.first().getAttribute('aria-label')).replace('Spist som planlagt: ', '')

  // 2. Ét tryk: måltidet gemmes af Kost i dag, præcis én række.
  await knap.first().click()
  await until(() => raekker(mock, s.today).some(r => r.meal === navn))
  await page.waitForTimeout(2500)
  assert.equal(raekker(mock, s.today).filter(r => r.meal === navn).length, 1)

  // 3. Tilbage på Hjem i Enkel visning står "1 af 2".
  await page.getByRole('button', { name: 'Hjem', exact: true }).first().click()
  await page.locator('[data-enkel-kost]').waitFor({ state: 'visible' })
  await until(async () => /1 af 2 måltider/.test(await page.locator('[data-enkel-kost]').innerText()))
  assert.doesNotMatch(await page.locator('[data-enkel-kost]').innerText(), / 0 af \d+ g protein/)
  if (fejl.length) throw new Error('browserfejl: ' + fejl.join('; '))
  console.log('PASS: 1 tryk, "X af Y" og protein ses i Enkel visning')
} catch (e) { svigt = e } finally { await browser.close(); await vite.stop(); await mock.close?.() }
if (svigt) { console.error(svigt); process.exitCode = 1 }
