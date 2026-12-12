// 3202: et måltid logget uden net står på telefonen med besked og sendes præcis én gang, når nettet er tilbage.
// Søg og Log samt "som planlagt" fra kostplanen; desuden genåbning i ny fane. 390 px, kun syntetiske data.
// Kør: E2E_VITE_PORT=5376 E2E_MOCK_PORT=8976 VITE_SUPABASE_URL=http://127.0.0.1:8976 node e2e/kost-maaltid-koe-3202.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, ATHLETE_USER, ATHLETE_ID, kostPakkeTilAtlet } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { seed as planSeed } from './kost-set-paa-main.spec.mjs'

const MOBILE = { width: 390, height: 844 }
const KOE = /gemt på telefonen og sendes, når der er net/
const tekst = async page => (await page.locator('body').innerText()).replace(/\s+/g, ' ')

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

async function soeg(page, context, rows) {
  const k = await kost(page)
  await k.getByRole('searchbox').fill('banan')
  await k.getByRole('group', { name: 'Forslag' }).getByRole('button').first().click()
  const foer = rows()
  await context.setOffline(true)
  await k.getByRole('button', { name: /^Log / }).last().click({ timeout: 5000 })
  await page.waitForTimeout(4000)
  const under = await tekst(page)
  const bredde = await page.evaluate(() => document.documentElement.scrollWidth)
  await page.screenshot({ path: join(OUT_DIR, '3202-maaltid-offline-390.png'), fullPage: false })
  // Prøv igen uden net giver ingen række og intet nyt i køen.
  await k.getByRole('button', { name: 'Prøv igen' }).first().click({ timeout: 5000 }).catch(() => {})
  await k.getByRole('button', { name: 'Prøv igen' }).first().click({ timeout: 2000 }).catch(() => {})
  await page.waitForTimeout(1500)
  const underRaekker = rows()
  await context.setOffline(false)
  await page.waitForTimeout(6000)
  const efter = await tekst(page)
  await k.getByRole('button', { name: 'Prøv igen' }).first().click({ timeout: 1500 }).catch(() => {})
  await page.waitForTimeout(1500)
  return { log: 'søg', foer, underRaekker, efter: rows(), besked: KOE.test(under), sendt: /fra telefonen er sendt/.test(efter), bredde }
}

async function plan(page, context, rows) {
  const k = await kost(page)
  const knap = k.getByRole('button', { name: /: spist som planlagt$/ }).first()
  await knap.waitFor({ timeout: 20000 })
  const foer = rows()
  await context.setOffline(true)
  await knap.click()
  // 3943: planmåltidets gem går via en genhentning og venter nu længere offline; vent på beskeden i stedet for fast 4 s.
  await page.getByText(KOE).first().waitFor({ timeout: 30000 }).catch(() => {})
  await page.waitForTimeout(500)
  const under = await tekst(page)
  const underRaekker = rows()
  // Genåbning: siden lukkes uden net; nettet kommer, og en ny fane åbner Kost.
  await page.close()
  await context.setOffline(false)
  const ny = await context.newPage()
  await login(ny).catch(() => {})
  await ny.getByRole('button', { name: 'Hjem', exact: true }).first().waitFor({ state: 'attached', timeout: 60000 })
  await kost(ny)
  await ny.waitForTimeout(5000)
  const efter = await tekst(ny)
  return { log: 'plan', foer, underRaekker, efter: rows(), besked: KOE.test(under), uafklaret: /uafklaret/.test(efter) }
}

async function main() {
  const now = new Date()
  const s = buildSeed({ now })
  kostPakkeTilAtlet(s.tables, { now })
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(now)
  const vite = await startVite()
  const browser = await launchBrowser()
  const resultater = []
  try {
    // Planscenariet bruger 2373/2392's frø med en godkendt plan, der gælder i dag.
    for (const [navn, fn, frø] of [['søg', soeg, s], ['plan', plan, planSeed(now)]]) {
      const mock = createMockSupabase({ users: frø.users, tables: structuredClone(frø.tables) })
      await mock.listen(MOCK_PORT)
      const rows = () => mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID && r.date === today).length
      const context = await browser.newContext({ viewport: MOBILE })
      const page = await context.newPage()
      const errors = []
      context.on('page', p => p.on('pageerror', err => errors.push(err.message)))
      page.on('pageerror', err => errors.push(err.message))
      try {
        await login(page)
        const r = await fn(page, context, rows)
        r.browserfejl = errors.slice(0, 3)
        resultater.push(r)
        console.log(JSON.stringify(r))
      } catch (e) { resultater.push({ log: navn, fejl: e.message.split('\n')[0] }); console.log(navn, 'FEJL', e.message.split('\n')[0]) }
      finally { await context.close(); await mock.close?.() }
    }
  } finally { await browser.close(); await vite.stop() }
  const roede = resultater.filter(r => r.fejl || !r.besked || r.underRaekker !== r.foer || r.efter !== r.foer + 1
    || r.uafklaret || (r.bredde ?? 390) > 390 || r.browserfejl?.length)
  console.log(roede.length ? `RØD: ${roede.map(r => r.log).join(', ')}` : 'GRØN: begge måltider stod på telefonen med besked og blev sendt præcis én gang.')
  if (roede.length) process.exitCode = 1
}

if (import.meta.url === `file:///${process.argv[1].split(String.fromCharCode(92)).join('/')}`) main().catch(err => { console.error(err); process.exitCode = 1 })
