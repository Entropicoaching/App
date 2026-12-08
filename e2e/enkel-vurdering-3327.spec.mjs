// ORDRE 3327: efter "Pas lavet" i Enkel visning giver atleten passet 1 til 5 og en note (Hjems egen skriver). 390 px, lys og mørk. Mock.
// Egen kørsel: E2E_VITE_PORT=5327 E2E_MOCK_PORT=8327 VITE_SUPABASE_URL=http://127.0.0.1:8327 node e2e/enkel-vurdering-3327.spec.mjs
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, WEEK_ID, SESSION_ID } from './fixtures.mjs'
import { seed as kostSeed } from './kost-set-paa-main.spec.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const UD = process.env.UD || 'plan3327'
mkdirSync(UD, { recursive: true })
const PAS2 = '33270000-0000-4000-8000-000000000002'
const TEKNISK = /\b(undefined|null|NaN|uuid|athlete_rating|athlete_comment|\[object|Error|TypeError|Failed)\b/i

function seed() {
  const s = kostSeed(); const t = s.tables
  const squat = t.exercises[0]; squat.sets = 2; squat.reps = '5'; squat.intensity = 'RPE 7'; squat.recommended_weight = 100
  t.sessions[0].title = 'Dag 1 · Squat'; t.sessions[0].weekday = 0; t.sessions[0].athlete_rating = null; t.sessions[0].athlete_comment = null
  t.sessions.push({ id: PAS2, week_id: WEEK_ID, title: 'Dag 2 · Bænk', session_order: 2, weekday: 6, athlete_rating: null, athlete_comment: null })
  t.exercises.push({ id: '33271111-0000-4000-8000-000000000002', session_id: PAS2, name: 'Bænkpres', sets: 2, reps: '8', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 60 })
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
    const pas = page.locator(`[data-enkel-pas="${SESSION_ID}"]`)
    await pas.waitFor({ state: 'visible', timeout: 25000 })
    ud.foerTryk = await page.locator('[data-enkel-vurdering]').count()
    await pas.locator('[data-enkel-pas-lavet]').click()
    const ja = pas.locator('[data-enkel-bekraeft-ja]')
    if (await ja.waitFor({ state: 'visible', timeout: 1500 }).then(() => true, () => false)) await ja.click()
    ud.underFortryd = await pas.locator('[data-enkel-vurdering]').count()
    await page.waitForTimeout(10500)
    await pas.locator('[data-enkel-lavet]').waitFor({ state: 'visible', timeout: 15000 })
    const linje = pas.locator('[data-enkel-vurdering]')
    await linje.waitFor({ state: 'visible' })
    ud.andetPas = await page.locator(`[data-enkel-pas="${PAS2}"] [data-enkel-vurdering]`).count()
    // Note først, så tallet (gemmer med noten); bagefter en ændret note, der gemmes, når feltet forlades.
    await linje.locator('[data-enkel-vurdering-note]').fill('Tungt men godt')
    await linje.locator('[data-enkel-vurdering-tal="4"]').click()
    await linje.locator('[data-enkel-vurdering-gemt]').waitFor({ state: 'visible' })
    ud.efterTal = { ...mock.table('sessions').find(r => r.id === SESSION_ID) }
    await linje.locator('[data-enkel-vurdering-note]').fill('Tungt men godt, knæ ok')
    await page.locator('h2').first().click()
    await page.waitForTimeout(1500)
    ud.efterNote = { ...mock.table('sessions').find(r => r.id === SESSION_ID) }
    ud.pas2 = { ...mock.table('sessions').find(r => r.id === PAS2) }
    await linje.scrollIntoViewIfNeeded()
    ud.bredde = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
    await page.screenshot({ path: join(UD, `vurdering-${skema}.png`) })
    ud.tekst = ((await linje.innerText()) || '').trim()
    // Genindlæst vises den gemte vurdering fra sessionen.
    await page.reload({ timeout: 90000 })
    await pas.waitFor({ state: 'visible', timeout: 25000 })
    await pas.locator('[data-enkel-vurdering-gemt]').waitFor({ state: 'visible', timeout: 15000 })
    ud.efterGenindlaes = ((await pas.locator('[data-enkel-vurdering]').innerText()) || '').trim()
    ud.noteEfter = await pas.locator('[data-enkel-vurdering-note]').inputValue()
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
    assert.equal(s.foerTryk, 0, `${s.skema}: vurdering før Pas lavet`)
    assert.equal(s.underFortryd, 0, `${s.skema}: vurdering under fortryd`)
    assert.equal(s.andetPas, 0, `${s.skema}: vurdering på pas der ikke er lavet`)
    assert.equal(s.efterTal.athlete_rating, 4); assert.equal(s.efterTal.athlete_comment, 'Tungt men godt')
    assert.equal(s.efterNote.athlete_rating, 4); assert.equal(s.efterNote.athlete_comment, 'Tungt men godt, knæ ok')
    assert.equal(s.pas2.athlete_rating, null, `${s.skema}: andet pas blev skrevet`)
    assert.match(s.tekst, /Hvordan gik det\?/); assert.match(s.efterGenindlaes, /Gemt: 4 af 5/)
    assert.equal(s.noteEfter, 'Tungt men godt, knæ ok')
    assert.ok(s.bredde[0] <= s.bredde[1], `${s.skema}: vandret scroll`)
    assert.doesNotMatch(s.tekst, TEKNISK)
  }
  console.log('enkel-vurdering-3327: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
