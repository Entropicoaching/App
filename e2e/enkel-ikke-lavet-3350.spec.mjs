// ORDRE 3350: "Ikke lavet" i Enkel visning markerer et helt pas som sprunget over, så ugen kan blive klaret. 390 px, lys og mørk. Mock.
// Egen kørsel: E2E_VITE_PORT=5350 E2E_MOCK_PORT=8350 VITE_SUPABASE_URL=http://127.0.0.1:8350 node e2e/enkel-ikke-lavet-3350.spec.mjs
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, WEEK_ID, SESSION_ID } from './fixtures.mjs'
import { seed as kostSeed } from './kost-set-paa-main.spec.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const UD = process.env.UD || 'plan3350'
mkdirSync(UD, { recursive: true })
const PAS2 = '33500000-0000-4000-8000-000000000002'
const TEKNISK = /\b(undefined|null|NaN|uuid|athlete_rating|athlete_comment|\[object|Error|TypeError|Failed)\b/i

function seed() {
  const s = kostSeed(); const t = s.tables
  const squat = t.exercises[0]; squat.sets = 2; squat.reps = '5'; squat.intensity = 'RPE 7'; squat.recommended_weight = 100
  t.sessions[0].title = 'Dag 1 · Squat'; t.sessions[0].weekday = 0; t.sessions[0].athlete_rating = null; t.sessions[0].athlete_comment = null
  t.sessions.push({ id: PAS2, week_id: WEEK_ID, title: 'Dag 2 · Bænk', session_order: 2, weekday: 6, athlete_rating: null, athlete_comment: null })
  t.exercises.push({ id: '33501111-0000-4000-8000-000000000002', session_id: PAS2, name: 'Bænkpres', sets: 2, reps: '8', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 60 })
  return s
}

async function koer(skema, browser) {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: skema === 'moerk' ? 'dark' : 'light' })
  const ud = { skema }
  try {
    await ctx.addInitScript(({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
      localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
    }, { id: ATHLETE_ID })
    const page = await ctx.newPage(); page.setDefaultTimeout(12000)
    const fejl = []; page.on('pageerror', e => fejl.push(e.message))
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    const pas = page.locator(`[data-enkel-pas="${SESSION_ID}"]`), pas2 = page.locator(`[data-enkel-pas="${PAS2}"]`)
    await pas.waitFor({ state: 'visible', timeout: 25000 })
    const rakker = () => mock.table('exercise_logs').filter(r => r.skipped === true).length
    // Fortryd: "Ikke lavet" på pas 2 og straks fortryd skriver ingenting.
    await pas2.locator('[data-enkel-ikke-lavet]').click()
    await pas2.locator('[data-enkel-fortryd]').click()
    await page.waitForTimeout(1500)
    ud.efterFortryd = mock.table('exercise_logs').length
    ud.knapIgen = await pas2.locator('[data-enkel-ikke-lavet]').count()
    // Pas 1 "Pas lavet" (ekstra trin, hvis det ligger senere i ugen), pas 2 "Ikke lavet".
    await pas.locator('[data-enkel-pas-lavet]').click()
    const ja = pas.locator('[data-enkel-bekraeft-ja]')
    if (await ja.waitFor({ state: 'visible', timeout: 1500 }).then(() => true, () => false)) await ja.click()
    await pas2.locator('[data-enkel-ikke-lavet]').click()
    await page.waitForTimeout(10800)
    await pas2.locator('[data-enkel-lavet]').waitFor({ state: 'visible', timeout: 15000 })
    ud.pas2Tekst = ((await pas2.locator('[data-enkel-lavet]').innerText()) || '').trim()
    ud.sprungetRaekker = rakker()
    ud.pas2Raekker = mock.table('exercise_logs').filter(r => r.skipped === true && r.exercise_id === '33501111-0000-4000-8000-000000000002').length
    await page.screenshot({ path: join(UD, `ikke-lavet-${skema}.png`) })
    await page.getByRole('button', { name: /^Program/ }).first().click()
    const linje = page.locator('[data-enkel-checkin-linje]')
    ud.klaret = await linje.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false)
    ud.klaretTekst = ud.klaret ? ((await linje.innerText()) || '').trim() : ''
    ud.bredde = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
    ud.fejl = fejl
  } finally { await ctx.close(); await mock.close?.() }
  console.log(`SKAERM ${skema}: ${JSON.stringify(ud)}`)
  return ud
}

async function main() {
  const vite = await startVite(); const browser = await launchBrowser()
  const alt = []
  try { for (const skema of ['lys', 'moerk']) alt.push(await koer(skema, browser)) } finally { await browser.close(); await vite.stop() }
  writeFileSync(join(UD, 'maal.json'), JSON.stringify(alt, null, 1))
  for (const s of alt) {
    assert.deepEqual(s.fejl, [], `${s.skema}: sidefejl`)
    assert.equal(s.efterFortryd, 0, `${s.skema}: fortryd skrev alligevel`)
    assert.equal(s.knapIgen, 1, `${s.skema}: knappen kom ikke tilbage efter fortryd`)
    assert.equal(s.pas2Raekker, 2, `${s.skema}: pas 2 skal have 2 sprungne sæt`)
    assert.match(s.pas2Tekst, /Pas ikke lavet/)
    assert.equal(s.klaret, true, `${s.skema}: ugen blev ikke klaret`)
    assert.match(s.klaretTekst, /Ugen er klaret/)
    assert.ok(s.bredde[0] <= s.bredde[1], `${s.skema}: vandret scroll`)
    assert.doesNotMatch(s.pas2Tekst, TEKNISK)
  }
  console.log('enkel-ikke-lavet-3350: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
