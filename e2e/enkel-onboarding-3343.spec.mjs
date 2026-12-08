// ORDRE 3343: ser en ny atlet velkomsten i Enkel visning (samme som på Hjem), og forsvinder den med "Spring over"?
// Mock, syntetisk atlet 390 px, lys og mørk. Ny atlet: onboarding_completed_at tom. Færdig atlet: ingen velkomst.
// Egen kørsel: E2E_VITE_PORT=5343 E2E_MOCK_PORT=8343 VITE_SUPABASE_URL=http://127.0.0.1:8343 node e2e/enkel-onboarding-3343.spec.mjs
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const FAST = new Date('2026-12-02T09:00:00+01:00')
const flad = t => t.replace(/\s+/g, ' ').trim()
const SKAERM = process.env.E2E_SKAERM

async function maal(browser, { ny, scheme }) {
  const seed = buildSeed({ now: FAST })
  seed.tables.athletes.find(x => x.id === ATHLETE_ID).onboarding_completed_at = ny ? null : FAST.toISOString()
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme })
  await ctx.addInitScript(({ id, uid }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi:guide-set:' + encodeURIComponent(uid), '1'); localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
  }, { id: ATHLETE_ID, uid: ATHLETE_USER.id })
  const page = await ctx.newPage(); page.setDefaultTimeout(10000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  try {
    await page.clock.setFixedTime(FAST)
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-enkel-visning]').waitFor({ state: 'visible', timeout: 25000 })
    await page.waitForTimeout(2000)
    const intro = page.locator('[data-home-onboarding]')
    const synlig = await intro.count() > 0
    const r = { ny, scheme, synlig, fejl, bredde: await page.evaluate(() => document.documentElement.scrollWidth) }
    if (synlig) {
      r.trin1 = flad(await intro.innerText())
      if (SKAERM && scheme === 'light') { mkdirSync(SKAERM, { recursive: true }); await page.screenshot({ path: `${SKAERM}/enkel-velkomst.png` }) }
      await intro.getByRole('button', { name: 'Næste' }).click()
      r.trin2 = flad(await intro.innerText())
      await intro.getByRole('button', { name: 'Kom i gang' }).click()
      await page.waitForTimeout(500)
      r.efter = await page.locator('[data-home-onboarding]').count()
    }
    return r
  } finally { await ctx.close(); await mock.close?.() }
}

async function main() {
  const vite = await startVite(); const browser = await launchBrowser()
  const r = []
  try { for (const scheme of ['light', 'dark']) for (const ny of [true, false]) r.push(await maal(browser, { ny, scheme })) }
  finally { await browser.close(); await vite.stop() }
  for (const x of r) console.log(`MAAL ny=${x.ny} ${x.scheme}: synlig=${x.synlig} bredde=${x.bredde} ${x.trin1?.slice(0, 120) ?? ''} | ${x.trin2?.slice(0, 160) ?? ''}`)
  for (const x of r) {
    if (x.ny) {
      assert.equal(x.synlig, true, `ny atlet ser velkomsten (${x.scheme})`)
      assert.match(x.trin1, /Trin 1 af 2.*Velkommen/i, 'første trin')
      assert.match(x.trin2, /Trin 2 af 2/i, 'andet trin')
      assert.doesNotMatch(x.trin1 + x.trin2, /Start dagens pas|Godkendt|Åbn kost/i, 'ingen trin enkel ikke har')
      assert.equal(x.efter, 0, 'Kom i gang lukker velkomsten')
    } else assert.equal(x.synlig, false, `færdig atlet ser ikke velkomsten (${x.scheme})`)
    assert.ok(x.bredde <= 390, `ingen vandret rulning (${x.scheme})`)
    assert.deepEqual(x.fejl, [], 'ingen browserfejl')
  }
  console.log('enkel-onboarding-3343: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
