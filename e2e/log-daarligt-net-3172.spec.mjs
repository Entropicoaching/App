// 3172: logger atleten et sæt, et måltid og en vægt med nettet slået fra i 10 s (Playwright offline) og derefter tilbage.
// Måler pr. log: rækker i mocken før, under og efter, og hvad atleten ser på skærmen. 390 px, kun syntetiske data.
// Kør: E2E_VITE_PORT=5372 E2E_MOCK_PORT=8972 VITE_SUPABASE_URL=http://127.0.0.1:8972 node e2e/log-daarligt-net-3172.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, ATHLETE_USER, ATHLETE_ID, kostPakkeTilAtlet } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const OFFLINE_MS = 10000
const tekst = async page => (await page.locator('body').innerText()).replace(/\s+/g, ' ')
const BESKED = /(ikke gemt|ikke logget|prøv igen|gemt lokalt|sendes|venter|ingen forbindelse|offline|ikke sendt)[^.]{0,80}/gi
const beskeder = t => [...new Set(t.match(BESKED) ?? [])].slice(0, 6)

const roller = async page => [...new Set((await page.locator('[role=alert],[role=status]').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim()).filter(Boolean))].slice(0, 6)

async function login(page) {
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Hjem', exact: true }).first().waitFor({ state: 'attached', timeout: 60000 })
}

async function offlineVindue(page, context, handling, tag) {
  await context.setOffline(true)
  let fejl = null
  try { await handling() } catch (e) { fejl = e.message.split('\n')[0] }
  await page.waitForTimeout(OFFLINE_MS)
  const under = await tekst(page)
  const underRoller = await roller(page)
  await page.screenshot({ path: join(OUT_DIR, `3172-${tag}-offline.png`), fullPage: true })
  await context.setOffline(false)
  await page.waitForTimeout(8000)
  const efter = await tekst(page)
  const efterRoller = await roller(page)
  await page.screenshot({ path: join(OUT_DIR, `3172-${tag}-online.png`), fullPage: true })
  const bredde = await page.evaluate(() => document.documentElement.scrollWidth)
  return { handlingFejl: fejl, underBeskeder: beskeder(under), efterBeskeder: beskeder(efter), underRoller, efterRoller, bredde }
}

async function saet(page, context, mock) {
  const raekker = () => mock.table('exercise_logs').filter(r => r.athlete_id === ATHLETE_ID || !r.athlete_id).length
  await page.getByRole('button', { name: /Start dagens pas/ }).first().click()
  await page.getByText('Sæt 1 af 4', { exact: true }).waitFor({ timeout: 15000 })
  const foer = raekker()
  const r = await offlineVindue(page, context, async () => {
    await page.getByRole('button', { name: /^(Godkendt|Som planlagt|Som sidste sæt)$/ }).first().click()
    await page.waitForTimeout(600)
  }, 'saet')
  return { log: 'sæt', foer, efter: raekker(), ...r }
}

async function maaltid(page, context, mock, today) {
  const raekker = () => mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID && r.date === today).length
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.waitFor({ state: 'visible', timeout: 20000 })
  await kost.getByRole('searchbox').fill('banan')
  await kost.getByRole('group', { name: 'Forslag' }).getByRole('button').first().click()
  const foer = raekker()
  const r = await offlineVindue(page, context, async () => {
    await kost.getByRole('button', { name: /^Log /, exact: false }).last().click({ timeout: 5000 })
  }, 'maaltid')
  return { log: 'måltid', foer, efter: raekker(), ...r }
}

async function vaegt(page, context, mock) {
  const raekker = () => mock.table('weight_logs').filter(r => r.athlete_id === ATHLETE_ID).length
  const kort = page.locator('[data-u5-weight]')
  const felt = kort.getByLabel('Din kropsvægt i kg')
  await felt.waitFor({ timeout: 20000 })
  await felt.fill('81,4')
  const foer = raekker()
  const r = await offlineVindue(page, context, async () => {
    await kort.getByRole('button', { name: /^Gem 81,4 kg$/ }).click({ timeout: 5000 })
  }, 'vaegt')
  const felt2 = await felt.inputValue().catch(() => '(felt væk)')
  return { log: 'vægt', foer, efter: raekker(), feltEfter: felt2, ...r }
}

async function main() {
  const now = new Date()
  const s = buildSeed({ now })
  kostPakkeTilAtlet(s.tables, { now })
  s.tables.weight_logs = (s.tables.weight_logs ?? []).filter(r => r.athlete_id !== ATHLETE_ID)
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(now)
  const vite = await startVite()
  const browser = await launchBrowser()
  const resultater = []
  let fejl = null
  try {
    for (const [navn, fn] of [['saet', saet], ['maaltid', maaltid], ['vaegt', vaegt]]) {
      const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
      await mock.listen(MOCK_PORT)
      const context = await browser.newContext({ viewport: MOBILE })
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', err => errors.push(err.message))
      try {
        await login(page)
        const r = await fn(page, context, mock, today)
        r.browserfejl = errors.slice(0, 3)
        resultater.push(r)
        console.log(JSON.stringify(r))
      } catch (e) { resultater.push({ log: navn, fejl: e.message.split('\n')[0] }); console.log(navn, 'FEJL', e.message.split('\n')[0]) }
      finally { await context.close(); await mock.close?.() }
    }
  } catch (e) { fejl = e } finally { await browser.close(); await vite.stop() }
  if (fejl) throw fejl
  // Godt nok: loggen når mocken præcis én gang, eller intet gemmes og atleten ser tydeligt "ikke gemt". Tavst tab eller dobbelt er rødt.
  const tydelig = r => [...r.underRoller, ...r.efterRoller].some(t => /ikke gemt/i.test(t))
  const tabt = resultater.filter(r => r.efter !== undefined && r.efter !== r.foer + 1 && !(r.efter === r.foer && tydelig(r)))
  for (const r of resultater) if (r.efter === r.foer && tydelig(r)) console.log(`${r.log}: ikke gemt, men atleten ser det tydeligt.`)
  console.log(tabt.length ? `RØD: ${tabt.map(r => `${r.log} ${r.foer}->${r.efter}`).join(', ')}` : 'GRØN: intet gik tabt i det skjulte og intet blev dobbelt.')
  if (tabt.length || resultater.some(r => r.fejl)) process.exitCode = 1
}

if (import.meta.url === `file:///${process.argv[1].split(String.fromCharCode(92)).join('/')}`) main().catch(err => { console.error(err); process.exitCode = 1 })
