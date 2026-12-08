// ORDRE 3303: Program-fanen i Enkel visning kender ferie. Mock, syntetisk atlet 390 px, Enkel visning til, ferie med slutdato.
// Egen kørsel: E2E_VITE_PORT=5303 E2E_MOCK_PORT=8303 VITE_SUPABASE_URL=http://127.0.0.1:8303 node e2e/enkel-program-3303.spec.mjs
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const FAST = new Date('2026-12-02T09:00:00+01:00')
const flad = t => t.replace(/\s+/g, ' ').trim()

async function main() {
  const vite = await startVite(); const browser = await launchBrowser()
  const seed = buildSeed({ now: FAST })
  Object.assign(seed.tables.athletes.find(x => x.id === ATHLETE_ID), { status: 'ferie', vacation_until: '2099-12-31' })
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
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
    await page.getByRole('button', { name: /^Program$/ }).first().click({ timeout: 25000 })
    await page.locator('[data-enkel-visning]').waitFor({ state: 'visible', timeout: 25000 })
    await page.waitForTimeout(1500)
    const tekst = flad(await page.locator('body').innerText())
    assert.match(tekst, /Du er på ferie til 31\. dec\./, 'Program på ferie viser Hjems budskab')
    assert.equal(await page.locator('[data-enkel-pas-lavet]').count(), 0, 'ingen Pas lavet på ferie')
    await page.screenshot({ path: 'C:/Users/nugga/Hara/plan/3303/program-ferie.png' })
    assert.deepEqual(fejl, [], 'ingen browserfejl')
  } finally { await ctx.close(); await mock.close?.(); await browser.close(); await vite.stop() }
  console.log('enkel-program-3303: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
