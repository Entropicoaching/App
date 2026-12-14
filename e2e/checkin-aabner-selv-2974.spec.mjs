// ORDRE 2974 (Marc 6. dec.): når atleten klarer ugens sidste planlagte sæt, åbner ugens check-in selv på Hjem,
// forudfyldt med dagsformen. Luk giver linjen "Ugens check-in mangler", som står efter genindlæsning; linjen åbner
// formen igen, Send giver "Sendt til coach" og rækken i weekly_checkin_v1, og derefter er Hjem roligt.
// Mock, 390 og 1280 px, Chromium, kun syntetiske data. Mocken har ingen RLS.
// Egen kørsel: E2E_VITE_PORT=5974 E2E_MOCK_PORT=8974 VITE_SUPABASE_URL=http://127.0.0.1:8974 node e2e/checkin-aabner-selv-2974.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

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

async function koer(browser, viewport, navn) {
  // Sæt 1 til 3 er logget; sæt 4 i dagens pas er ugens sidste planlagte sæt.
  const mock = createMockSupabase(buildSeed({ withLogs: true })); await mock.listen(MOCK_PORT)
  const fejl = []
  const ctx = await browser.newContext({ viewport })
  try {
    await ctx.addInitScript(({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    }, { id: ATHLETE_ID })
    const page = await ctx.newPage(); page.setDefaultTimeout(10000); page.on('pageerror', e => fejl.push(e.message))
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-u9-pas]').waitFor({ state: 'visible', timeout: 20000 })
    assert.equal(await page.locator('[data-checkin-aabner-selv]').count(), 0, 'formen åbner ikke, før ugens sidste sæt er klaret')

    // 1. Sidste sæt klares; check-in åbner selv, forudfyldt med dagsformen.
    await page.getByRole('button', { name: /Start dagens pas/ }).first().click()
    await page.getByText('Sæt 4 af 4', { exact: true }).waitFor({ state: 'visible', timeout: 15000 })
    await page.getByRole('button', { name: /^Som (planlagt|sidste sæt)$/ }).first().click(); await page.waitForTimeout(700)
    await until(() => mock.table('exercise_logs').filter(r => r.athlete_id === ATHLETE_ID && !r.skipped).length === 4)
    const lukPas = page.getByRole('button', { name: 'Luk pas', exact: true })
    if (await lukPas.count()) await lukPas.first().click().catch(() => {})
    const kort = page.locator('[data-checkin-aabner-selv]')
    await kort.waitFor({ state: 'visible', timeout: 15000 })
    assert.equal(await kort.getByLabel('Søvn (timer pr. nat)').inputValue(), '8', 'søvn fra dagsformen')
    // Ordre 4199: energi og smerte er knapper siden 4156 (radiogruppe med value), ikke valglister.
    assert.equal(await kort.getByRole('radiogroup', { name: 'Energi', exact: true }).getAttribute('value'), '4', 'energi fra dagsformen')
    assert.match(await kort.innerText(), /Pas: 1 af 1 klaret/)
    // Ordre 3052: én kort linje før felterne; Søvn og Energi står over folden, når kortet står øverst.
    // Toplinjen og bundmenuen dækker hver ca. 60 px; kortet rulles til lige under toplinjen.
    await kort.evaluate(el => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 64))
    const energi = await kort.getByRole('radiogroup', { name: 'Energi', exact: true }).boundingBox()
    const soevn = await kort.getByLabel('Søvn (timer pr. nat)').boundingBox()
    assert.ok(soevn.y >= 60 && energi.y + energi.height <= viewport.height - 60,`Søvn og Energi over folden (${Math.round(energi.y + energi.height)} px)`)
    assert.equal(await kort.locator('[data-checkin-om-kladden]').evaluate(el => el.open), false, 'Om kladden er lukket')
    assert.doesNotMatch(await kort.innerText(), /delt enhed|Dine svar er ikke gemt/)
    await page.screenshot({ path: join(OUT_DIR, `checkin-aabner-selv-2974-${navn}-01-aaben.png`) })
    console.log(`OK ${navn} åbner selv`)

    // 2. Luk giver én rolig linje, som står efter genindlæsning.
    await kort.getByRole('button', { name: 'Luk', exact: true }).click()
    const linje = page.locator('[data-checkin-mangler]')
    await linje.waitFor({ state: 'visible' })
    assert.equal((await linje.innerText()).trim(), 'Ugens check-in mangler')
    await page.reload()
    await linje.waitFor({ state: 'visible', timeout: 20000 })
    assert.equal(await page.locator('[data-checkin-aabner-selv]').count(), 0)
    console.log(`OK ${navn} linjen står`)

    // 3. Linjen åbner formen; Send giver kvittering og rækken hos coachen.
    await linje.click()
    await kort.waitFor({ state: 'visible' })
    await kort.getByRole('button', { name: 'Smerte 1', exact: true }).click()
    await kort.getByRole('button', { name: 'Send til coach', exact: true }).click()
    await until(() => rows(mock).length === 1)
    const [row] = rows(mock)
    assert.equal(Number(row.sleep_hours), 8); assert.equal(row.energy, 4); assert.equal(row.pain, 1)
    await page.locator('[data-checkin-kvittering]').getByText('Sendt til coach', { exact: true }).waitFor({ state: 'visible' })
    await page.locator('[data-checkin-kvittering]').scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(OUT_DIR, `checkin-aabner-selv-2974-${navn}-02-sendt.png`) })
    await page.locator('[data-checkin-kvittering]').getByRole('button', { name: 'Luk', exact: true }).click()

    // 4. Allerede sendt: efter genindlæsning hverken form eller linje.
    await page.reload()
    await page.locator('[data-u9-pas]').waitFor({ state: 'visible', timeout: 20000 })
    await page.waitForTimeout(1500)
    assert.equal(await page.locator('[data-checkin-aabner-selv], [data-checkin-mangler]').count(), 0, 'sendt uge viser intet')
    const bred = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    assert.equal(bred, false, 'ingen vandret rulning')
    assert.deepEqual(fejl, [])
    console.log(`OK ${navn} sendt og roligt`)
  } finally {
    await ctx.close(); await mock.close?.()
  }
}

async function main() {
  const vite = await startVite(); const browser = await launchBrowser()
  try {
    await koer(browser, { width: 390, height: 844 }, '390')
    await koer(browser, { width: 1280, height: 900 }, '1280')
    console.log('checkin-aabner-selv-2974: PASS')
  } finally {
    await browser.close(); await vite.stop()
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
