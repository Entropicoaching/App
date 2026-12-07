// ORDRE 2949: atletens ugentlige check-in sendes til weekly_checkin_v1, gensend samme uge retter rækken,
// en fejlet afsendelse bevarer kladden og prøves igen ved næste åbning, og coachen ser ugen som tal på Oversigt.
// Mock, 390x844, Chromium, kun syntetiske data. Mocken har ingen RLS; RLS er bevist i plan\2944 (PGlite).
// Egen kørsel: E2E_VITE_PORT=5949 E2E_MOCK_PORT=8949 VITE_SUPABASE_URL=http://127.0.0.1:8949 node e2e/checkin-send-2949.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const MOCK = `http://127.0.0.1:${MOCK_PORT}`
const KOMMENTAR = 'Syntetisk uge med lidt travlhed.'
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
  await mere.waitFor({ state: 'visible', timeout: 20000 })
  if (!(await page.locator('[data-home-mere][open]').count())) await mere.click()
  const card = page.locator('[data-home-checkin]')
  if (!(await page.locator('[data-home-checkin][open]').count())) await card.locator(':scope > summary').click()
  await card.getByRole('button', { name: 'Send til coach', exact: true }).waitFor({ state: 'visible' })
  return card
}
const summary = page => page.locator('[data-home-checkin] > summary').innerText()

async function main() {
  const seed = buildSeed()
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []
  try {
    const init = ({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    }
    const actx = await browser.newContext({ viewport: MOBILE })
    await actx.addInitScript(init, { id: ATHLETE_ID })
    const atlet = await actx.newPage(); atlet.setDefaultTimeout(10000); atlet.on('pageerror', e => fejl.push(`atlet: ${e.message}`))
    await login(atlet, ATHLETE_USER)

    // 1. Send: én række med tal; kladden bliver på telefonen.
    let card = await openCheckIn(atlet)
    await card.getByLabel('Søvn (timer pr. nat)').fill('7.5')
    await card.getByLabel('Energi').selectOption('4')
    await card.getByLabel('Stress').selectOption('2')
    await card.getByLabel('Smerte').selectOption('1')
    await card.getByLabel('Kommentar').fill(KOMMENTAR)
    await atlet.screenshot({ path: join(OUT_DIR, 'checkin-send-2949-01-udfyldt.png'), fullPage: true })
    await card.getByRole('button', { name: 'Send til coach', exact: true }).click()
    await until(() => rows(mock).length === 1)
    const [first] = rows(mock)
    assert.equal(Number(first.sleep_hours), 7.5); assert.equal(first.energy, 4); assert.equal(first.stress, 2)
    assert.equal(first.pain, 1); assert.equal(first.comment, KOMMENTAR)
    assert.equal(new Date(`${first.week_start}T00:00:00Z`).getUTCDay(), 1, 'week_start er en mandag')
    await until(async () => /Sendt til din coach/.test(await summary(atlet)))
    const draftKeys = await atlet.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('entropi2:checkin:v1:')))
    assert.equal(draftKeys.length, 1, 'kladden bliver på telefonen')
    await atlet.screenshot({ path: join(OUT_DIR, 'checkin-send-2949-02-sendt.png'), fullPage: true })
    console.log('OK send')

    // 2. Gensend samme uge retter rækken.
    card = await openCheckIn(atlet)
    assert.equal(await card.getByLabel('Energi').inputValue(), '4', 'kladden er forudfyldt efter Send')
    await card.getByLabel('Energi').selectOption('3')
    await card.getByRole('button', { name: 'Send til coach', exact: true }).click()
    await until(() => rows(mock)[0]?.energy === 3)
    assert.equal(rows(mock).length, 1, 'gensend laver ingen ny række')
    console.log('OK gensend')

    // 3. Fejl: serveren svarer 500. Kladden bevares, teksten er rolig, og Send prøves igen ved næste åbning.
    await fetch(`${MOCK}/__e2e/fault`, { method: 'POST', body: JSON.stringify({ pathPrefix: '/rest/v1/weekly_checkin_v1', method: 'PATCH', mode: '500', times: 1 }) })
    card = await openCheckIn(atlet)
    await card.getByLabel('Stress').selectOption('3')
    await card.getByRole('button', { name: 'Send til coach', exact: true }).click()
    await card.getByText(/Ikke sendt endnu/).first().waitFor({ state: 'visible' })
    assert.equal(rows(mock)[0].stress, 2, 'den fejlede afsendelse har ikke ændret rækken')
    assert.equal(await card.getByLabel('Stress').inputValue(), '3', 'svaret står stadig i formen')
    await atlet.screenshot({ path: join(OUT_DIR, 'checkin-send-2949-03-ikke-sendt.png'), fullPage: true })
    await atlet.reload()
    await atlet.locator('summary', { hasText: 'Mere i dag' }).first().waitFor({ state: 'visible', timeout: 20000 })
    await until(() => rows(mock)[0]?.stress === 3, 15000)
    console.log('OK fejl og nyt forsøg ved næste åbning')

<<<<<<< HEAD
    // 4. Coachen ser ugen som tal på Oversigt; kommentaren står åben (3013).
=======
    // 4. Coachen ser ugen som tal på Oversigt; kommentaren står åben (ordre 3013) og kan foldes ind.
>>>>>>> f80e1595
    const cctx = await browser.newContext({ viewport: MOBILE })
    await cctx.addInitScript(init, { id: ATHLETE_ID })
    const coach = await cctx.newPage(); coach.setDefaultTimeout(10000); coach.on('pageerror', e => fejl.push(`coach: ${e.message}`))
    await login(coach, COACH_USER)
    await coach.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click({ timeout: 30000 })
    await coach.getByRole('button', { name: 'Oversigt', exact: true }).first().click()
    const linje = coach.locator('[data-coach-weekly-checkin]')
    await linje.waitFor({ state: 'visible', timeout: 15000 })
    assert.match(await linje.innerText(), /Uge \d+: søvn 7,5 t, energi 3\/5, stress 3\/5, smerte 1\/10/)
<<<<<<< HEAD
    assert.equal(await linje.getByText(KOMMENTAR).isVisible(), true, 'kommentaren står åben (3013)')
=======
>>>>>>> f80e1595
    await linje.getByText(KOMMENTAR).waitFor({ state: 'visible' })
    assert.equal(await linje.getByText(KOMMENTAR).isVisible(), true, 'kommentaren er åben uden tryk')
    await linje.getByText('Læs kommentar').click()
    await linje.getByText(KOMMENTAR).waitFor({ state: 'hidden' })
    const bredde = await coach.evaluate(() => document.documentElement.scrollWidth)
    assert.ok(bredde <= MOBILE.width + 1, `vandret scroll hos coachen (${bredde} px)`)
    await coach.screenshot({ path: join(OUT_DIR, 'checkin-send-2949-04-coach.png'), fullPage: true })
    console.log('OK coach')

    assert.deepEqual(fejl, [], 'ingen sidefejl')
    console.log('GRØN: check-in sendes til weekly_checkin_v1, gensend retter rækken, fejl bevarer kladden og sendes ved næste åbning, coachen ser ugen som tal.')
    process.exitCode = 0
  } catch (err) {
    console.error('\nFEJL:', err.message)
    process.exitCode = 1
  } finally {
    await browser.close()
    await vite.stop()
    await mock.close()
  }
}

main()
