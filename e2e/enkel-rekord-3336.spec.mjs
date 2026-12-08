// ORDRE 3336: ser atleten "Ny rekord" i Enkel visning som på Hjem? Mock, syntetisk atlet 390 px, lys og mørk.
// (a) rekord i dag: kortet vises i Enkel og på fuld Hjem. (b) ingen rekord: intet kort i Enkel.
// Egen kørsel: E2E_VITE_PORT=5336 E2E_MOCK_PORT=8336 VITE_SUPABASE_URL=http://127.0.0.1:8336 node e2e/enkel-rekord-3336.spec.mjs
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const FAST = new Date('2026-12-02T09:00:00+01:00')
const OUT = process.argv[2] || 'outputs/_seneste/3336'
mkdirSync(OUT, { recursive: true })

function seedMedRekord(rekord) {
  const seed = buildSeed({ now: FAST }); const T = seed.tables || seed
  const squat = T.exercises[0]
  const gammelUge = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1', gammelPas = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2'
  T.weeks.push({ id: gammelUge, athlete_id: ATHLETE_ID, week_number: 0, block_name: 'Base', start_date: '2026-10-26' })
  T.sessions.push({ id: gammelPas, week_id: gammelUge, title: 'Dag 1 - Squat', session_order: 1, weekday: 0, athlete_rating: null, athlete_comment: null })
  T.exercises.push({ ...squat, id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3', session_id: gammelPas, sets: 1, exercise_order: 1 })
  T.exercise_logs.push({ id: 'ee-3336-0', athlete_id: ATHLETE_ID, exercise_id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3', set_number: 1,
    weight: 100, reps_completed: 5, skipped: false, logged_at: '2026-10-27T10:00:00Z' })
  for (let n = 1; n <= squat.sets; n++) T.exercise_logs.push({ id: `ee-3336-${n}`, athlete_id: ATHLETE_ID, exercise_id: squat.id,
    set_number: n, weight: rekord ? 110 : 90, reps_completed: 5, skipped: false, logged_at: '2026-12-02T07:30:00Z' })
  return seed
}

async function maal(browser, tema, rekord, enkel) {
  const mock = createMockSupabase(seedMedRekord(rekord)); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  await ctx.addInitScript(({ id, enkel, tema }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi:tema', tema)
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    if (enkel) localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
  }, { id: ATHLETE_ID, enkel, tema })
  const page = await ctx.newPage(); page.setDefaultTimeout(10000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  try {
    await page.clock.setFixedTime(FAST)
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator(enkel ? '[data-enkel-visning]' : '[data-u9-pas], [data-home-record]').first().waitFor({ state: 'visible', timeout: 25000 })
    await page.waitForTimeout(2500)
    const kort = await page.locator('[data-home-record]').allInnerTexts()
    if (rekord && enkel) await page.screenshot({ path: `${OUT}/enkel-rekord-${tema}.png` })
    return { tema, rekord, enkel, kort: kort.map(t => t.replace(/\s+/g, ' ').trim()), fejl }
  } finally { await ctx.close(); await mock.close?.() }
}

async function main() {
  const vite = await startVite(); const browser = await launchBrowser(); const r = []
  try {
    for (const tema of ['lys', 'moerk'])
      for (const [rekord, enkel] of [[true, false], [true, true], [false, true]]) r.push(await maal(browser, tema, rekord, enkel))
  } finally { await browser.close(); await vite.stop() }
  for (const x of r) console.log(`MAAL ${x.tema} rekord=${x.rekord} enkel=${x.enkel}: ${JSON.stringify(x.kort)}`)
  for (const x of r) {
    assert.deepEqual(x.fejl, [], `ingen browserfejl (${x.tema})`)
    if (x.rekord) { assert.equal(x.kort.length, 1, `ét rekordkort (${x.tema} enkel=${x.enkel})`); assert.match(x.kort[0], /Ny rekord: Squat 110 kg × 5/) }
    else assert.deepEqual(x.kort, [], `intet kort uden rekord (${x.tema})`)
  }
  console.log('enkel-rekord-3336: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
