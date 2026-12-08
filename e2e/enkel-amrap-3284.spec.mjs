// ORDRE 3284: Pas lavet med 3 x 5 og 1 AMRAP gemmer de tre sæt, viser "Pas lavet ✓" og en linje om AMRAP-sættet. Mock, 390 px.
// Egen kørsel: E2E_VITE_PORT=5284 E2E_MOCK_PORT=8284 VITE_SUPABASE_URL=http://127.0.0.1:8284 node e2e/enkel-amrap-3284.spec.mjs
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const logs = mock => mock.table('exercise_logs').filter(r => r.athlete_id === ATHLETE_ID)
async function until(fn, timeout = 20000) {
  const end = Date.now() + timeout
  for (;;) {
    const v = await fn(); if (v) return v
    if (Date.now() > end) return null
    await new Promise(r => setTimeout(r, 200))
  }
}

async function main() {
  const seed = buildSeed()
  const T = seed.tables || seed; const squat = T.exercises[0]; squat.sets = 3; squat.reps = '5'
  T.exercises.push({ ...squat, id: 'amrap-3284', name: 'Squat AMRAP', sets: 1, reps: 'AMRAP', exercise_order: 2, recommended_weight: 70 })
  const vite = await startVite(); const browser = await launchBrowser()
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  let r
  try {
    await ctx.addInitScript(({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
      localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
    }, { id: ATHLETE_ID })
    const page = await ctx.newPage(); page.setDefaultTimeout(10000)
    const fejl = []; page.on('pageerror', e => fejl.push(e.message))
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-enkel-visning]').waitFor({ state: 'visible', timeout: 25000 })
    await page.locator('[data-enkel-pas-lavet]').first().click()
    await until(() => logs(mock).length >= 3, 30000)
    const lavet = await page.locator('[data-enkel-lavet]').first().waitFor({ state: 'visible', timeout: 20000 }).then(() => true, () => false)
    const linje = await page.locator('[data-enkel-skriv-selv]').count()
    const rodFejl = await page.getByText(/reps/i).filter({ hasText: /fejl|skal|mangler/i }).count()
    await page.screenshot({ path: process.env.SKAERM || 'amrap-3284.png' })
    r = { raekker: logs(mock).length, lavet, linje, rodFejl, fejl }
  } finally { await ctx.close(); await browser.close(); await vite.stop(); await mock.close?.() }
  console.log('RESULTAT ' + JSON.stringify(r))
  assert.equal(r.raekker, 3); assert.ok(r.lavet, 'Pas lavet ✓ vises'); assert.equal(r.linje, 1); assert.equal(r.rodFejl, 0); assert.deepEqual(r.fejl, [])
  console.log('enkel-amrap-3284: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
