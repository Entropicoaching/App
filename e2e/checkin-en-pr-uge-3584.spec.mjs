// ORDRE 3584 (Marc 8. dec. 14:40): atleten sender ugens check-in, retter og sender igen samme uge; coachen ser én række
// med rettelsen; efter søndag kl. 24 (Copenhagen) er ugen en anden, og den gamle uges række røres ikke.
// Mock (ingen RLS), Chromium, 390 px lys (atlet) og mørk (atlet efter midnat og coach), kun syntetiske data, tre skærmbilleder.
// Kørsel: E2E_VITE_PORT=5584 E2E_MOCK_PORT=8584 VITE_SUPABASE_URL=http://127.0.0.1:8584 node e2e/checkin-en-pr-uge-3584.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const SOEN_AFTEN = new Date('2026-12-06T22:30:00Z') // søndag 23:30 dansk tid, uge fra 2026-11-30
const MANDAG_NAT = new Date('2026-12-06T23:10:00Z') // mandag 00:10 dansk tid, uge fra 2026-12-07
const rows = mock => mock.table('weekly_checkin_v1').filter(r => r.athlete_id === ATHLETE_ID)

async function until(fn, timeout = 10000) {
  const end = Date.now() + timeout
  for (;;) {
    const value = await fn()
    if (value) return value
    if (Date.now() > end) throw new Error('tiden løb ud')
    await new Promise(r => setTimeout(r, 200))
  }
}
async function login(page, user) {
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}
async function openCheckIn(page) {
  const mere = page.locator('summary', { hasText: 'Mere i dag' }).first()
  await mere.waitFor({ state: 'visible', timeout: 90000 }).catch(async e => { await page.screenshot({ path: join(OUT_DIR, '3584-fejl.png') }); console.log(JSON.stringify((await page.locator('body').innerText()).slice(0, 900))); throw e })
  if (!(await page.locator('[data-home-mere][open]').count())) await mere.click()
  const card = page.locator('[data-home-checkin]')
  if (!(await page.locator('[data-home-checkin][open]').count())) await card.locator(':scope > summary').click()
  await card.getByRole('button', { name: 'Send til coach', exact: true }).waitFor({ state: 'visible' })
  return card
}
const summary = page => page.locator('[data-home-checkin] > summary').innerText()

async function main() {
  const seed = buildSeed({ now: SOEN_AFTEN })
  seed.tables.weekly_checkin_v1 = []
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []
  try {
    const init = ({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    }
    const actx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' })
    await actx.addInitScript(init, { id: ATHLETE_ID })
    const atlet = await actx.newPage(); atlet.setDefaultTimeout(10000); atlet.setDefaultNavigationTimeout(90000); atlet.on('pageerror', e => fejl.push(`atlet: ${e.message}`))
    await atlet.clock.setFixedTime(SOEN_AFTEN)
    await login(atlet, ATHLETE_USER)

    // 1. Første Send søndag aften: én række.
    let card = await openCheckIn(atlet)
    await card.getByLabel('Søvn (timer pr. nat)').fill('7')
    await card.getByLabel('Energi').selectOption('4')
    await card.getByLabel('Stress').selectOption('2')
    await card.getByLabel('Smerte').selectOption('1')
    await card.getByRole('button', { name: 'Send til coach', exact: true }).click()
    await until(() => rows(mock).length === 1)
    const ugeStart = rows(mock)[0].week_start
    assert.equal(ugeStart, '2026-11-30', 'søndag 23:30 hører til ugen fra mandag 30. nov.')
    await until(async () => /Sendt til din coach/.test(await summary(atlet)))
    console.log('OK første Send')

    // 2. Ret og send igen samme uge: stadig én række, med rettelsen.
    card = await openCheckIn(atlet)
    assert.equal(await card.getByLabel('Energi').inputValue(), '4', 'kladden er forudfyldt efter Send')
    await card.getByLabel('Energi').selectOption('2')
    await card.getByLabel('Kommentar').fill('Syntetisk rettelse: dårligere uge end først skrevet.')
    await card.getByRole('button', { name: 'Send til coach', exact: true }).click()
    await until(() => rows(mock)[0]?.energy === 2)
    assert.equal(rows(mock).length, 1, 'rettelse og gensend laver ingen ny række')
    assert.equal(rows(mock)[0].week_start, ugeStart)
    await atlet.screenshot({ path: join(OUT_DIR, '3584-01-atlet-rettet-lys.png'), fullPage: true })
    console.log('OK ret og send igen, én række')

    // 3. Coachen (mørk) ser én række med rettelsen.
    const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'dark' })
    await cctx.addInitScript(init, { id: ATHLETE_ID })
    const coach = await cctx.newPage(); coach.setDefaultTimeout(10000); coach.setDefaultNavigationTimeout(90000); coach.on('pageerror', e => fejl.push(`coach: ${e.message}`))
    await coach.clock.setFixedTime(SOEN_AFTEN)
    await login(coach, COACH_USER)
    await coach.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click({ timeout: 30000 })
    await coach.getByRole('button', { name: 'Oversigt', exact: true }).first().click()
    const linjer = coach.locator('[data-coach-weekly-checkin]')
    await linjer.first().waitFor({ state: 'visible', timeout: 15000 })
    assert.equal(await linjer.count(), 1, 'coachen ser én række')
    assert.match(await linjer.first().innerText(), /energi 2\/5/)
    assert.ok((await coach.evaluate(() => document.documentElement.scrollWidth)) <= MOBILE.width + 1, 'vandret scroll hos coachen')
    await coach.screenshot({ path: join(OUT_DIR, '3584-03-coach-moerk.png'), fullPage: true })
    console.log('OK coach ser én række med rettelsen')

    // 4. Efter søndag kl. 24: ny uge. Den gamle uges række røres ikke, og formen er for den nye uge.
    const foer = JSON.stringify(rows(mock))
    await atlet.clock.setFixedTime(MANDAG_NAT)
    await atlet.reload()
    await atlet.locator('summary', { hasText: 'Mere i dag' }).first().waitFor({ state: 'visible', timeout: 20000 })
    await atlet.waitForTimeout(1500)
    assert.equal(JSON.stringify(rows(mock)), foer, 'ingen skrivning til den gamle uge efter midnat')
    card = await openCheckIn(atlet)
    assert.match(await card.innerText(), /Uge fra man. 7. dec/, 'formen er for den nye uge')
    await card.getByLabel('Energi', { exact: true }).selectOption('5')
    await card.getByRole('button', { name: 'Send til coach', exact: true }).click()
    await until(() => rows(mock).length === 2)
    assert.equal(rows(mock).find(r => r.week_start === ugeStart).energy, 2, 'den gamle uges række er uændret af Send efter midnat')
    assert.equal(rows(mock).find(r => r.week_start === '2026-12-07').energy, 5, 'Send efter midnat går til den nye uge')
    await atlet.emulateMedia({ colorScheme: 'dark' })
    await atlet.screenshot({ path: join(OUT_DIR, '3584-02-atlet-ny-uge-moerk.png'), fullPage: true })
    console.log('OK efter midnat: ny uge, gammel række uændret')

    assert.deepEqual(fejl, [], 'ingen sidefejl')
    console.log('checkin-en-pr-uge-3584: PASS')
  } catch (err) {
    console.error('\nFEJL:', err.message)
    process.exitCode = 1
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
}
main()
