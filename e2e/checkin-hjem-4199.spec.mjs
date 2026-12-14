// ORDRE 4199: check-in hele vejen på Hjem ved 390 px i mock. Før: Hjem viser den rolige påmindelse "Ugens check-in
// mangler" og kortet "Seneste vægte". Atleten udfylder check-in med smerte og vægt og sender; uden genindlæsning
// forsvinder påmindelsen, og "Seneste vægte" viser vejningen fra check-in i dag (varigt signal i HomeSession, ingen toast).
// Coachen ser check-in'et med smerten som eget mærke med sted. Seed: buildSeed({ withCheckin: true }). Kun syntetiske data.
// Egen kørsel: E2E_VITE_PORT=5999 E2E_MOCK_PORT=8999 VITE_SUPABASE_URL=http://127.0.0.1:8999 node e2e/checkin-hjem-4199.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const ugeRaekker = mock => mock.table('weekly_checkin_v1').filter(r => r.athlete_id === ATHLETE_ID)
const idag = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
const SHOT_DIR = process.env.E2E_SHOT_DIR || OUT_DIR
const shot = (page, navn, fullPage = true) => page.screenshot({ path: join(SHOT_DIR, `checkin-hjem-4199-${navn}.png`), fullPage })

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

async function main() {
  // Programugen starter for seks dage siden, så i dag er ugens sidste dag med pas tilbage: påmindelsen står (ordre 3856).
  const seed = buildSeed({ withCheckin: true })
  const start = new Date(`${idag}T00:00:00Z`); start.setUTCDate(start.getUTCDate() - 6)
  seed.tables.weeks = seed.tables.weeks.map(w => ({ ...w, start_date: start.toISOString().slice(0, 10) }))
  // Sidste uges check-in ligger en uge længere tilbage, så denne programuge ikke står som sendt.
  const tidligere = new Date(start); tidligere.setUTCDate(tidligere.getUTCDate() - 14)
  seed.tables.weekly_checkin_v1 = seed.tables.weekly_checkin_v1.map(r => ({ ...r, week_start: tidligere.toISOString().slice(0, 10) }))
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

    // 1. Før: påmindelsen og de seneste vægte står på Hjem.
    const vaegte = atlet.locator('[data-hjem-seneste-vaegte]')
    await vaegte.waitFor({ state: 'visible', timeout: 20000 })
    const foerVaegte = await vaegte.innerText()
    assert.doesNotMatch(foerVaegte, /82,4 kg i dag/, 'ingen vejning i dag før check-in')
    const mangler = atlet.getByText('Ugens check-in mangler')
    await mangler.first().waitFor({ state: 'visible', timeout: 15000 })
    await shot(atlet, '01-foer-hjem', false)
    console.log('OK før: påmindelse og seneste vægte:', foerVaegte.replace(/\s+/g, ' '))

    // 2. Atleten åbner check-in, udfylder smerte og vægt og sender.
    // Check-in sendes fra "Mere i dag" (samme form); fejlen fra 4156: påmindelsen stod, til Hjem blev åbnet igen.
    const mere = atlet.locator('summary', { hasText: 'Mere i dag' }).first()
    if (!(await atlet.locator('[data-home-mere][open]').count())) await mere.click()
    const card = atlet.locator('[data-home-checkin]')
    if (!(await atlet.locator('[data-home-checkin][open]').count())) await card.locator(':scope > summary').click()
    await card.getByRole('button', { name: 'Send til coach', exact: true }).waitFor({ state: 'visible' })
    await card.getByRole('button', { name: 'Energi 4', exact: true }).click()
    await card.getByRole('button', { name: 'Smerte 6', exact: true }).click()
    await card.getByLabel('Hvor gør det ondt?').fill('venstre knæ')
    await card.getByLabel('Kropsvægt (kg)').fill('82,4')
    await card.getByLabel('Kommentar').fill('Syntetisk uge.')
    await shot(atlet, '02-udfyldt')
    await card.getByRole('button', { name: 'Send til coach', exact: true }).click()
    await until(() => ugeRaekker(mock).some(r => r.pain === 6), 15000)
    // Formen lukker efter Send; kortets overskrift er den varige kvittering.
    await card.locator(':scope > summary', { hasText: /Sendt til din coach/ }).waitFor({ state: 'visible' })

    // 3. Efter: påmindelsen er væk, og vejningen fra check-in står i dag, uden genindlæsning.
    await until(async () => (await atlet.getByText('Ugens check-in mangler').count()) === 0, 10000)
    await until(async () => /82,4 kg i dag/.test(await vaegte.innerText()), 10000)
    await atlet.evaluate(() => window.scrollTo(0, 0))
    assert.ok(await atlet.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'ingen vandret rulning')
    await shot(atlet, '03-efter-hjem', false)
    console.log('OK efter: påmindelse væk, seneste vægte:', (await vaegte.innerText()).replace(/\s+/g, ' '))

    // 4. Coachen ser smerten som eget mærke med sted.
    const cctx = await browser.newContext({ viewport: MOBILE })
    await cctx.addInitScript(init, { id: ATHLETE_ID })
    const coach = await cctx.newPage(); coach.setDefaultTimeout(10000); coach.on('pageerror', e => fejl.push(`coach: ${e.message}`))
    await login(coach, COACH_USER)
    await coach.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click({ timeout: 30000 })
    await coach.getByRole('button', { name: 'Oversigt', exact: true }).first().click()
    const maerke = coach.locator('[data-coach-checkin-smerte]')
    await maerke.waitFor({ state: 'visible', timeout: 15000 })
    assert.equal((await maerke.innerText()).trim(), 'Smerte 6/10 · venstre knæ')
    await maerke.scrollIntoViewIfNeeded()
    await shot(coach, '04-coach', false)
    console.log('OK coach ser smerten markeret')

    assert.deepEqual(fejl, [], 'ingen sidefejl')
    console.log('GRØN: check-in hele vejen på Hjem.')
    process.exitCode = 0
  } catch (err) {
    console.error('\nFEJL:', err.message)
    if (process.env.E2E_DEBUG) for (const pg of browser.contexts().flatMap(c => c.pages())) await shot(pg, `fejl-${Date.now()}`).catch(() => {})
    process.exitCode = 1
  } finally {
    await browser.close()
    await vite.stop()
    await mock.close()
  }
}
main()
