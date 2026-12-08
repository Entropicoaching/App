// ORDRE 3300: planke på "30 sek" skal skrives selv, og en øvelse med "RPE 7-8" viser hele intensiteten. Mock, 390 px.
// Egen kørsel: E2E_VITE_PORT=5300 E2E_MOCK_PORT=8300 VITE_SUPABASE_URL=http://127.0.0.1:8300 node e2e/enkel-tekst-3300.spec.mjs
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

async function main() {
  const seed = buildSeed()
  const T = seed.tables || seed; const squat = T.exercises[0]; squat.sets = 2; squat.reps = '5'
  squat.intensity = 'RPE 7-8'
  T.exercises.push({ ...squat, id: 'planke-3300', name: 'Planke', sets: 2, reps: '30 sek', intensity: '', recommended_weight: 0, exercise_order: 2 })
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
    await page.locator('[data-enkel-pas]').first().waitFor({ state: 'visible', timeout: 20000 })
    const kort = (await page.locator('[data-enkel-pas]').first().textContent()) || ''
    await page.screenshot({ path: process.env.SKAERM || 'tekst-3300.png' })
    await page.locator('[data-enkel-pas-lavet]').first().click()
    const linje = (await page.locator('[data-enkel-skriv-selv]').first().textContent({ timeout: 25000 }).catch(() => '')) || ''
    r = { kort, linje, fejl }
  } finally { await ctx.close(); await browser.close(); await vite.stop(); await mock.close?.() }
  console.log('RESULTAT ' + JSON.stringify(r))
  assert.match(r.kort, /RPE 7-8/); assert.match(r.kort, /30 sek/); assert.match(r.linje, /2 sæt \(AMRAP\) skal du skrive selv under Ret/); assert.deepEqual(r.fejl, [])
  console.log('enkel-tekst-3300: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
