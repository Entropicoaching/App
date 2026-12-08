// ORDRE 3293: afvist sæt 2 giver "Passet blev ikke gemt. Prøv igen", nyt tryk gemmer kun det manglende. Mock, 390 px.
// Egen kørsel: E2E_VITE_PORT=5293 E2E_MOCK_PORT=8293 VITE_SUPABASE_URL=http://127.0.0.1:8293 node e2e/enkel-fejl-3293.spec.mjs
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
  T.exercises.push({ ...squat, id: 'afvist-3293', name: 'Squat afvist', sets: 1, reps: '1000000000000000000000', exercise_order: 2, recommended_weight: 70 })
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
    // Fejlen kan kun opstå på Program, hvor sættene skrives med logSet; Hjems skriver parkerer i den lokale kø.
    await page.getByRole('button', { name: /^Program/ }).first().click()
    await page.locator('[data-enkel-visning] [data-enkel-pas-lavet]').first().click()
    const fejlVist = await page.locator('[data-enkel-fejl]').first().waitFor({ state: 'visible', timeout: 30000 }).then(() => true, () => false)
    const tekst = fejlVist ? await page.locator('[data-enkel-fejl]').first().innerText() : ''
    const knap = fejlVist ? await page.locator('[data-enkel-fejl] [data-enkel-pas-lavet]').count() : 0
    const foerRetry = logs(mock).length
    await page.screenshot({ path: process.env.SKAERM || 'fejl-3293.png' })
    await page.locator('[data-enkel-fejl] [data-enkel-pas-lavet]').first().click()
    const fejlIgen = await page.locator('[data-enkel-fejl]').first().waitFor({ state: 'visible', timeout: 30000 }).then(() => true, () => false)
    await until(() => false, 1500)
    const lavet = await page.locator('[data-enkel-lavet]').count() > 0
    const noegler = logs(mock).map(l => `${l.exercise_id}:${l.set_number}`)
    r = { fejlIgen, fejlVist, tekst, knap, foerRetry, raekker: logs(mock).length, unikke: new Set(noegler).size, lavet, fejl }
  } finally { await ctx.close(); await browser.close(); await vite.stop(); await mock.close?.() }
  console.log('RESULTAT ' + JSON.stringify(r))
  assert.ok(r.fejlVist, 'fejlbesked vises'); assert.match(r.tekst, /Passet blev ikke gemt\. Prøv igen/)
  assert.equal(r.knap, 1); assert.ok(r.fejlIgen); assert.equal(r.raekker, 3); assert.equal(r.unikke, 3, 'ingen dubletter efter nyt tryk'); assert.ok(!r.lavet, 'ikke Pas lavet ✓ ved fejl')
  console.log('enkel-fejl-3293: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
