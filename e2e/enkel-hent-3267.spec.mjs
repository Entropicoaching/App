// ORDRE 3267: kan atleten i Enkel visning hente programmet igen ved fejl, som paa Hjem?
// Mock, syntetisk atlet 390 px. (a) programlaesningen svarer 500, (b) offline ved indlaesning. Saa svarer mocken igen, og "Hent igen" trykkes.
// Egen koersel: E2E_VITE_PORT=5267 E2E_MOCK_PORT=8267 VITE_SUPABASE_URL=http://127.0.0.1:8267 node e2e/enkel-hent-3267.spec.mjs
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const FAST = new Date('2026-12-02T09:00:00+01:00')
const flad = t => t.replace(/\s+/g, ' ').trim()
const MOCK = `http://127.0.0.1:${MOCK_PORT}`

async function maal(browser, navn, enkel) {
  const mock = createMockSupabase(buildSeed({ now: FAST })); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await ctx.addInitScript(({ id, enkel }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    if (enkel) localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
  }, { id: ATHLETE_ID, enkel })
  const page = await ctx.newPage(); page.setDefaultTimeout(10000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  try {
    await page.clock.setFixedTime(FAST)
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    // Programmets tabel svarer ikke: (a) 500 fra mocken, (b) forbindelsen afbrydes (offline).
    if (navn === 'fejl500') await fetch(`${MOCK}/__e2e/fault`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pathPrefix: '/rest/v1/weeks', method: 'GET', mode: '500', times: 100 }) })
    else await page.route('**/rest/v1/weeks*', route => route.abort('internetdisconnected'))
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator(enkel ? '[data-enkel-visning]' : '[data-u9-pas]').waitFor({ state: 'visible', timeout: 25000 })
    await page.waitForFunction(() => !/Indlæser dit program/.test(document.body.innerText), null, { timeout: 60000 }).catch(() => {})
    await page.waitForTimeout(1500)
    const foer = flad(await page.locator('body').innerText())
    const knap = page.getByRole('button', { name: 'Hent igen' })
    const harKnap = await knap.count() > 0
    // Mocken svarer igen.
    await fetch(`${MOCK}/__e2e/fault`, { method: 'DELETE' }); await page.unroute('**/rest/v1/weeks*')
    let efter = null
    if (harKnap) { await knap.first().click(); await page.waitForTimeout(3000); efter = flad(await page.locator('body').innerText()) }
    return { navn, enkel, foer, harKnap, efter, fejl }
  } finally { await ctx.close(); await mock.close?.() }
}

async function main() {
  const vite = await startVite(); const browser = await launchBrowser()
  const r = []
  try { for (const navn of ['fejl500', 'offline']) for (const enkel of [false, true]) r.push(await maal(browser, navn, enkel)) }
  finally { await browser.close(); await vite.stop() }
  for (const x of r) console.log(`MAAL ${x.navn} enkel=${x.enkel} knap=${x.harKnap}\n  foer: ${x.foer.slice(0, 300)}\n  efter: ${(x.efter ?? '').slice(0, 300)}`)
  for (const x of r) {
    assert.match(x.foer, /Programmet kunne ikke hentes|Opdatér programmet/, `besked (${x.navn}, enkel=${x.enkel})`)
    assert.ok(x.harKnap, `Hent igen findes (${x.navn}, enkel=${x.enkel})`)
    assert.doesNotMatch(x.efter, /Programmet kunne ikke hentes/, `programmet hentet igen (${x.navn}, enkel=${x.enkel})`)
    assert.deepEqual(x.fejl, [], `ingen browserfejl (${x.navn}, enkel=${x.enkel})`)
  }
  console.log('enkel-hent-3267: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
