// ORDRE 3333: "Film et sæt" på dagens pas i Enkel visning åbner samme videoflow som fuld Hjem (390 px, lys og mørk).
// Egen kørsel: E2E_VITE_PORT=5333 E2E_MOCK_PORT=8333 VITE_SUPABASE_URL=http://127.0.0.1:8333 node e2e/enkel-film-3333.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const FAST = new Date('2026-12-02T09:00:00+01:00')

async function koer(browser, colorScheme) {
  const seed = buildSeed({ now: FAST })
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme })
  await ctx.addInitScript(({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
  }, { id: ATHLETE_ID })
  const page = await ctx.newPage(); page.setDefaultTimeout(10000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  try {
    await page.clock.setFixedTime(FAST)
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-enkel-visning]').waitFor({ state: 'visible', timeout: 25000 })
    await page.waitForTimeout(1500)
    const idag = await page.locator('[data-enkel-idag]').count()
    const film = page.locator('[data-enkel-pas] [data-film-set]')
    const knapper = await film.count()
    await page.screenshot({ path: join(OUT_DIR, `enkel-film-3333-${colorScheme}.png`) })
    await film.first().click()
    const aabnet = await page.locator('iframe').first().waitFor({ state: 'attached', timeout: 15000 }).then(() => true, () => false)
    const optag = await page.frameLocator('iframe').first().locator('#athleteOpenVideoBtn').waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false)
    return { colorScheme, idag, knapper, aabnet, optag, fejl }
  } finally { await ctx.close(); await mock.close?.() }
}

async function main() {
  const vite = await startVite(); const browser = await launchBrowser()
  const alle = []
  try { for (const s of ['light', 'dark']) alle.push(await koer(browser, s)) } finally { await browser.close(); await vite.stop() }
  console.log('RESULTAT ' + JSON.stringify(alle))
  for (const r of alle) {
    // Ordre 4299: på Hjem står dagen kun i topbjælken; mærket "I dag" står kun i Program (hele ugen).
    assert.equal(r.idag, 0, `${r.colorScheme}: intet ekstra mærke "I dag" på Hjem`)
    assert.equal(r.knapper, 1, `${r.colorScheme}: knappen står kun på dagens pas`)
    assert.ok(r.aabnet && r.optag, `${r.colorScheme}: videocoachen åbner med Optag, som fra fuld Hjem`)
    assert.deepEqual(r.fejl, [])
  }
  console.log('enkel-film-3333: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
