// ORDRE 3682: atletens check-in-kladde. Dobbelttryk på Send giver én række i weekly_checkin_v1, og Slet kladde
// fjerner kladden, så genindlæsning viser en tom formular. Mock, 390x844, lys og mørk, Chromium, kun syntetiske data.
// Mocken har ingen RLS. Egen kørsel: E2E_VITE_PORT=5682 E2E_MOCK_PORT=8682 VITE_SUPABASE_URL=http://127.0.0.1:8682 node e2e/checkin-kladde-send-slet-3682.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const KOMMENTAR = 'Syntetisk kladde til dobbelttryk.'
const rows = mock => mock.table('weekly_checkin_v1').filter(r => r.athlete_id === ATHLETE_ID)
const draftKeys = page => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('entropi2:checkin:v1:')))

async function until(fn, timeout = 10000) {
  const end = Date.now() + timeout
  for (;;) {
    const value = await fn()
    if (value) return value
    if (Date.now() > end) throw new Error('tiden løb ud')
    await new Promise(r => setTimeout(r, 200))
  }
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
async function fyld(card) {
  await card.getByLabel('Søvn (timer pr. nat)').fill('7')
  await card.getByLabel('Energi').selectOption('4')
  await card.getByLabel('Kommentar').fill(KOMMENTAR)
}
async function tomFormular(card) {
  assert.equal(await card.getByLabel('Søvn (timer pr. nat)').inputValue(), '', 'søvn er tom')
  assert.equal(await card.getByLabel('Energi').inputValue(), '', 'energi er tom')
  assert.equal(await card.getByLabel('Kommentar').inputValue(), '', 'kommentar er tom')
}

async function koer(browser, vite, scheme, fejl) {
  const mock = createMockSupabase(buildSeed()); await mock.listen(MOCK_PORT)
  try {
    const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: scheme })
    await ctx.addInitScript(({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    }, { id: ATHLETE_ID })
    const page = await ctx.newPage(); page.setDefaultTimeout(10000); page.on('pageerror', e => fejl.push(`${scheme}: ${e.message}`))
    await page.goto(APP_URL, { timeout: 120000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()

    // 1. Dobbelttryk på Send: præcis én række.
    let card = await openCheckIn(page)
    await fyld(card)
    await card.getByRole('button', { name: 'Send til coach', exact: true }).dblclick()
    await until(() => rows(mock).length >= 1)
    await page.locator('[data-home-checkin] > summary').filter({ hasText: /Sendt til din coach/ }).waitFor({ state: 'visible' })
    await new Promise(r => setTimeout(r, 1000))
    assert.equal(rows(mock).length, 1, `dobbelttryk giver én række (${scheme})`)
    assert.equal(rows(mock)[0].comment, KOMMENTAR)
    if (scheme === 'dark') await page.screenshot({ path: join(OUT_DIR, 'checkin-kladde-3682-01-dobbelttryk.png'), fullPage: true })
    console.log(`OK dobbelttryk (${scheme})`)

    // 2. Slet kladde fjerner kladden på enheden; genindlæsning viser en tom formular.
    card = await openCheckIn(page)
    await card.getByLabel('Energi').selectOption('2')
    assert.equal((await draftKeys(page)).length, 1, 'kladden ligger på enheden før Slet')
    await card.getByRole('button', { name: 'Slet kladde', exact: true }).click()
    await card.getByText('Kladden er slettet fra denne enhed.').waitFor({ state: 'visible' })
    await tomFormular(card)
    assert.equal((await draftKeys(page)).length, 0, 'kladden er væk fra enheden')
    if (scheme === 'light') await page.screenshot({ path: join(OUT_DIR, 'checkin-kladde-3682-02-slettet.png'), fullPage: true })
    await page.reload()
    card = await openCheckIn(page)
    await tomFormular(card)
    assert.equal((await draftKeys(page)).length, 0, 'ingen kladde efter genindlæsning')
    assert.equal(rows(mock).length, 1, 'Slet rører ikke den sendte række')
    console.log(`OK slet og genindlæsning (${scheme})`)
    await ctx.close()
  } finally { await mock.close() }
}

async function main() {
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []
  try {
    for (const scheme of ['light', 'dark']) await koer(browser, vite, scheme, fejl)
    assert.deepEqual(fejl, [], 'ingen sidefejl')
    console.log('GRØN: dobbelttryk på Send giver én række, Slet kladde fjerner kladden og genindlæsning viser tom formular (lys og mørk).')
    process.exitCode = 0
  } catch (err) {
    console.error('\nFEJL:', err.message)
    process.exitCode = 1
  } finally {
    await browser.close()
    await vite.stop()
  }
}

main()
