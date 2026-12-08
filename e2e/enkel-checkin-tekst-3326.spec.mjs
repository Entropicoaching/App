// ORDRE 3326: pas med AMRAP og "30 sek" markeret Pas lavet åbner ugens check-in selv. 390 px, mock, kun syntetiske data.
// Egen kørsel: E2E_VITE_PORT=5326 E2E_MOCK_PORT=8326 VITE_SUPABASE_URL=http://127.0.0.1:8326 node e2e/enkel-checkin-tekst-3326.spec.mjs
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, WEEK_ID, SESSION_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const PAS = [SESSION_ID, '33260000-0000-4000-8000-000000000002', '33260000-0000-4000-8000-000000000003']

function seed() {
  const s = buildSeed(); const t = s.tables
  t.exercises[0].sets = 2; t.exercises[0].reps = '5'
  const ekstra = [
    ['Dødløft', 2, '5', 'Dødløft AMRAP', 1, 'AMRAP'],
    ['Bænk', 2, '8', 'Planke', 2, '30 sek'],
  ]
  ekstra.forEach(([navn, sets, reps, navn2, sets2, reps2], i) => {
    t.sessions.push({ id: PAS[i + 1], week_id: WEEK_ID, title: `Dag ${i + 2}`, session_order: i + 2, weekday: i + 1, athlete_rating: null, athlete_comment: null })
    t.exercises.push({ id: `33261111-0000-4000-8000-00000000000${i * 2 + 2}`, session_id: PAS[i + 1], name: navn, sets, reps, intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 60 })
    t.exercises.push({ id: `33261111-0000-4000-8000-00000000000${i * 2 + 3}`, session_id: PAS[i + 1], name: navn2, sets: sets2, reps: reps2, intensity: '', note: null, exercise_order: 2, recommended_weight: 0 })
  })
  return s
}

async function main() {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
  const fejl = []
  try {
    await ctx.addInitScript(({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
      localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
    }, { id: ATHLETE_ID })
    const page = await ctx.newPage(); page.setDefaultTimeout(12000)
    page.on('pageerror', e => fejl.push(e.message))
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-enkel-visning]').first().waitFor({ state: 'visible', timeout: 25000 })
    for (const id of PAS) {
      await page.locator(`[data-enkel-pas="${id}"] [data-enkel-pas-lavet]`).click()
      const ja = page.locator(`[data-enkel-pas="${id}"] [data-enkel-bekraeft-ja]`)
      if (await ja.waitFor({ state: 'visible', timeout: 1500 }).then(() => true, () => false)) await ja.click()
      await page.waitForTimeout(10500)
      await page.locator(`[data-enkel-pas="${id}"] [data-enkel-lavet]`).waitFor({ state: 'visible', timeout: 15000 })
    }
    const aaben = await page.locator('[data-checkin-aabner-selv]').waitFor({ state: 'visible', timeout: 30000 }).then(() => true, () => false)
    const bredde = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
    await page.screenshot({ path: 'plan3326-checkin.png' })
    assert.equal(aaben, true, 'check-in åbnede ikke efter Pas lavet på pas med AMRAP og tekst-reps')
    assert.ok(bredde[0] <= bredde[1], 'vandret scroll')
    assert.deepEqual(fejl, [], 'sidefejl')
    console.log('enkel-checkin-tekst-3326: PASS')
  } finally { await ctx.close(); await browser.close(); await vite.stop(); await mock.close?.() }
}
main().catch(e => { console.error(e); process.exitCode = 1 })
