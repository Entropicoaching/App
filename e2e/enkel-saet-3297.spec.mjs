// ORDRE 3297: pas med en øvelse uden sætantal og to sprungne sæt: linje om øvelsen og "Pas lavet, 2 sæt sprunget over". Mock, 390 px.
// Egen kørsel: E2E_VITE_PORT=5297 E2E_MOCK_PORT=8297 VITE_SUPABASE_URL=http://127.0.0.1:8297 node e2e/enkel-saet-3297.spec.mjs
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

async function main() {
  const seed = buildSeed()
  const T = seed.tables || seed; const squat = T.exercises[0]; squat.sets = 2; squat.reps = '5'
  T.exercises.push({ ...squat, id: 'uden-3297', name: 'Uden antal', sets: '3x', reps: '5', exercise_order: 2 })
  for (const n of [1, 2]) T.exercise_logs.push({ id: `sk-3297-${n}`, athlete_id: ATHLETE_ID, exercise_id: squat.id, set_number: n,
    skipped: true, logged_at: new Date().toISOString(), reps_completed: null, weight: null })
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
    const lavet = (await page.locator('[data-enkel-lavet]').first().textContent({ timeout: 20000 }).catch(() => '')) || ''
    const linje = (await page.locator('[data-enkel-skriv-selv]').first().textContent().catch(() => '')) || ''
    await page.screenshot({ path: process.env.SKAERM || 'saet-3297.png' })
    r = { lavet, linje, fejl }
  } finally { await ctx.close(); await browser.close(); await vite.stop(); await mock.close?.() }
  console.log('RESULTAT ' + JSON.stringify(r))
  assert.match(r.lavet, /Pas lavet, 2 sæt sprunget over/); assert.match(r.linje, /1 øvelse uden antal sæt skal du skrive selv under Ret/); assert.deepEqual(r.fejl, [])
  console.log('enkel-saet-3297: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
