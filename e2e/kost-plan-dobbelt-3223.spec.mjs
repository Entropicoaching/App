// 3223 (F13): to enheder med Kost åben trykker "spist som planlagt" på samme planmåltid; der bliver én række i meal_logs.
// To browserkontekster (hver sit lager, som to telefoner), begge 390 px, kun syntetiske data.
// Kør: E2E_VITE_PORT=5377 E2E_MOCK_PORT=8977 VITE_SUPABASE_URL=http://127.0.0.1:8977 node e2e/kost-plan-dobbelt-3223.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { seed as planSeed } from './kost-set-paa-main.spec.mjs'

const MOBILE = { width: 390, height: 844 }

async function login(page) {
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Hjem', exact: true }).first().waitFor({ state: 'attached', timeout: 60000 })
}

async function kost(page) {
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const k = page.getByRole('region', { name: 'Kost i dag' })
  await k.waitFor({ state: 'visible', timeout: 20000 })
  await page.waitForTimeout(1500)
  return k
}

async function main() {
  const now = new Date()
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(now)
  const frø = planSeed(now)
  const vite = await startVite()
  const browser = await launchBrowser()
  const mock = createMockSupabase({ users: frø.users, tables: structuredClone(frø.tables) })
  await mock.listen(MOCK_PORT)
  const rows = () => mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID && r.date === today)
  const errors = []
  let r = null
  try {
    const sider = []
    for (const navn of ['a', 'b']) {
      const context = await browser.newContext({ viewport: MOBILE })
      const page = await context.newPage()
      page.on('pageerror', err => errors.push(navn + ': ' + err.message))
      await login(page)
      sider.push({ navn, page, k: await kost(page) })
    }
    const knap = s => s.k.getByRole('button', { name: /: spist som planlagt$/ }).first()
    await knap(sider[0]).waitFor({ timeout: 20000 })
    await knap(sider[1]).waitFor({ timeout: 20000 })
    const navn = (await knap(sider[0]).getAttribute('aria-label')) ?? ''
    const foer = rows().length
    await knap(sider[0]).click()
    await sider[0].page.waitForTimeout(3000)
    const efterA = rows().length
    await knap(sider[1]).click()
    await sider[1].page.waitForTimeout(3000)
    const efterB = rows().length
    const tekstB = (await sider[1].page.locator('body').innerText()).replace(/\s+/g, ' ')
    const bredde = await sider[1].page.evaluate(() => document.documentElement.scrollWidth)
    await sider[1].page.screenshot({ path: join(OUT_DIR, '3223-plan-dobbelt-390.png'), fullPage: false })
    r = { maaltid: navn.replace(/: spist som planlagt$/, ''), foer, efterA, efterB, bredde,
      ikkeGemt: /blev ikke gemt|uafklaret/i.test(tekstB), browserfejl: errors.slice(0, 3) }
  } catch (e) { r = { fejl: e.message.split('\n')[0] } }
  finally { await browser.close(); await vite.stop(); await mock.close?.() }
  console.log(JSON.stringify(r))
  const groen = r && !r.fejl && r.efterA === r.foer + 1 && r.efterB === r.foer + 1 && !r.ikkeGemt && r.bredde <= 390 && !r.browserfejl.length
  console.log(groen ? 'GRØN: to enheder, samme planmåltid, én række i meal_logs.' : 'RØD')
  if (!groen) process.exitCode = 1
}

if (import.meta.url === `file:///${process.argv[1].split(String.fromCharCode(92)).join('/')}`) main().catch(err => { console.error(err); process.exitCode = 1 })
