// ORDRE 4156: atletens ugentlige check-in hele vejen på 390 px i mock: dagsform (energi, stress), smerte med grad
// og sted (vælg, fjern, vælg igen), kropsvægt (urimeligt tal afvises med besked, komma tages), kommentar og Send
// uden net. Svarene gemmes på telefonen og sendes, når nettet kommer; kvitteringen viser det, coachen fik.
// Seed: sidste uges check-in med smerte og en vejning i går (buildSeed({ withCheckin: true })). Kun syntetiske data.
// Egen kørsel: E2E_VITE_PORT=5956 E2E_MOCK_PORT=8956 VITE_SUPABASE_URL=http://127.0.0.1:8956 node e2e/checkin-smerte-vaegt-4156.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const KOMMENTAR = 'Syntetisk uge, knæet drillede i squat.'
const ugeRaekker = mock => mock.table('weekly_checkin_v1').filter(r => r.athlete_id === ATHLETE_ID)
const vejninger = mock => mock.table('weight_logs').filter(r => r.athlete_id === ATHLETE_ID)
const idag = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
const shot = (page, navn) => page.screenshot({ path: join(OUT_DIR, `checkin-smerte-vaegt-4156-${navn}.png`), fullPage: true })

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
const bredde = page => page.evaluate(() => document.documentElement.scrollWidth)

async function main() {
  const mock = createMockSupabase(buildSeed({ withCheckin: true })); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []
  try {
    assert.equal(ugeRaekker(mock).length, 1, 'seed: sidste uges check-in'); assert.equal(vejninger(mock).length, 1, 'seed: vejning i går')
    const init = ({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    }
    const actx = await browser.newContext({ viewport: MOBILE })
    await actx.addInitScript(init, { id: ATHLETE_ID })
    const atlet = await actx.newPage(); atlet.setDefaultTimeout(10000); atlet.on('pageerror', e => fejl.push(`atlet: ${e.message}`))
    await login(atlet, ATHLETE_USER)

    // 1. Dagsform og smerte med sted; smerten kan fjernes, og stedet forsvinder med den.
    const card = await openCheckIn(atlet)
    await shot(atlet, '01-aaben')
    await card.getByRole('button', { name: 'Energi 4', exact: true }).click()
    await card.getByRole('button', { name: 'Stress 2', exact: true }).click()
    await card.getByRole('button', { name: 'Smerte 6', exact: true }).click()
    const sted = card.getByLabel('Hvor gør det ondt?')
    await sted.fill('venstre knæ')
    await card.getByRole('button', { name: 'Smerte 6', exact: true }).click()
    assert.equal(await sted.count(), 0, 'stedet forsvinder, når smerten fjernes')
    assert.equal(await card.getByRole('button', { name: 'Smerte 6', exact: true }).getAttribute('aria-pressed'), 'false')
    await card.getByRole('button', { name: 'Smerte 6', exact: true }).click()
    await sted.fill('venstre knæ')
    console.log('OK smerte vælges, fjernes og vælges igen med sted')

    // 2. Vægt: 850 afvises med en forståelig besked, når feltet forlades; Send sender intet; 82,4 tages.
    const vaegt = card.getByLabel('Kropsvægt (kg)')
    await vaegt.fill('850')
    await card.getByLabel('Kommentar').click()
    await card.getByText('Tjek vægten. Den skal være mellem 30 og 250 kg, fx 82,4.').first().waitFor({ state: 'visible' })
    assert.equal(await vaegt.getAttribute('aria-invalid'), 'true')
    await shot(atlet, '02-vaegt-afvist')
    await card.getByRole('button', { name: 'Send til coach', exact: true }).click()
    await card.getByText(/Intet er gemt eller sendt/).waitFor({ state: 'visible' })
    assert.equal(ugeRaekker(mock).length, 1, 'intet sendt med urimelig vægt')
    await vaegt.fill('82,4')
    await card.getByLabel('Kommentar').fill(KOMMENTAR)
    assert.equal(await card.locator('[data-checkin-vaegt-fejl]').count(), 0, 'beskeden går væk, når tallet er rimeligt')
    await shot(atlet, '03-udfyldt')
    console.log('OK vægt afviser 850 og tager 82,4')

    // 3. Uden net: Send gemmer på telefonen og siger, at det sendes, når nettet er tilbage.
    await actx.setOffline(true)
    await card.getByRole('button', { name: 'Send til coach', exact: true }).click()
    await card.getByText(/Ikke sendt endnu\. Dine svar er gemt på denne enhed, og Send prøves igen, når nettet er tilbage/).waitFor({ state: 'visible' })
    assert.equal(ugeRaekker(mock).length, 1, 'intet nået frem uden net'); assert.equal(vejninger(mock).length, 1)
    const ventende = await atlet.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('entropi2:checkin:send:v1:')).map(([, v]) => JSON.parse(v).state))
    assert.deepEqual(ventende, ['pending'])
    await shot(atlet, '04-uden-net')
    console.log('OK uden net: gemt og ventende')

    // 4. Nettet kommer: ugen og vejningen når frem uden genåbning; formen viser kvitteringen.
    await actx.setOffline(false)
    await until(() => ugeRaekker(mock).length === 2, 15000)
    const uge = ugeRaekker(mock).find(r => r.comment?.includes(KOMMENTAR))
    assert.ok(uge, 'ugens række er sendt')
    assert.equal(uge.energy, 4); assert.equal(uge.stress, 2); assert.equal(uge.pain, 6)
    assert.equal(uge.comment, `Smerte: venstre knæ\n${KOMMENTAR}`)
    await until(() => vejninger(mock).length === 2, 10000)
    const vejning = vejninger(mock).find(r => r.logged_at === idag)
    assert.equal(Number(vejning?.weight), 82.4, 'vægten er logget i dag som 82,4')
    await card.getByText(/Sendt til din coach/).first().waitFor({ state: 'visible', timeout: 10000 })
    const kvit = await card.locator('[data-checkin-kvittering]').innerText()
    assert.match(kvit, /Din coach har fået: energi 4\/5, stress 2\/5, smerte 6\/10 \(venstre knæ\), vægt 82,4 kg, kommentar\./)
    assert.ok(await bredde(atlet) <= MOBILE.width + 1, 'ingen vandret rulning hos atleten')
    await shot(atlet, '05-sendt-kvittering')
    // Hjems egne kort (påmindelse og vægtkort) ejes af ordre 4152; her kun logget, ikke krævet.
    console.log('INFO Hjem efter send:', JSON.stringify({ mangler: await atlet.getByText('Ugens check-in mangler').count() }))
    console.log('OK nettet kom: sendt, vægt logget, kvittering')

    // 5. Coachen ser ugen med smerte og sted.
    const cctx = await browser.newContext({ viewport: MOBILE })
    await cctx.addInitScript(init, { id: ATHLETE_ID })
    const coach = await cctx.newPage(); coach.setDefaultTimeout(10000); coach.on('pageerror', e => fejl.push(`coach: ${e.message}`))
    await login(coach, COACH_USER)
    await coach.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click({ timeout: 30000 })
    await coach.getByRole('button', { name: 'Oversigt', exact: true }).first().click()
    const linje = coach.locator('[data-coach-weekly-checkin]')
    await linje.waitFor({ state: 'visible', timeout: 15000 })
    assert.match(await linje.innerText(), /energi 4\/5, stress 2\/5, smerte 6\/10/)
    await linje.getByText(/Smerte: venstre knæ/).first().waitFor({ state: 'visible' })
    await coach.screenshot({ path: join(OUT_DIR, 'checkin-smerte-vaegt-4156-06-coach.png'), fullPage: true })
    console.log('OK coach ser smerte og sted')

    assert.deepEqual(fejl, [], 'ingen sidefejl')
    console.log('GRØN: check-in med smerte og vægt hele vejen, også uden net.')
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
