// ORDRE 3406: coachen slår enkel visning til for atlet A; atlet A ser enkel visning, atlet B (samme coach) ser fuld visning;
// coachen slår fra igen, og atlet A ser fuld visning. Mock med kolonnen athletes.enkel_visning (3370b). Kun syntetiske data.
// Egen kørsel: E2E_VITE_PORT=5406 E2E_MOCK_PORT=8406 VITE_SUPABASE_URL=http://127.0.0.1:8406 node e2e/enkel-visning-coach-til-atlet-3406.spec.mjs
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, COACH_USER, SESSION_ID, WEEK_ID } from './fixtures.mjs'
import { seed as kostSeed } from './kost-set-paa-main.spec.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const B_USER = { id: '34060000-0000-4000-8000-000000000001', email: 'atlet-b-3406@e2e.test', password: 'e2e-pass-atlet-b', role: 'athlete' }
const B_ID = '34061111-1111-4111-8111-000000000001'
const B_WEEK = '34062222-2222-4222-8222-000000000001'
const B_SESSION = '34063333-3333-4333-8333-000000000001'
const B_EXERCISE = '34064444-4444-4444-8444-000000000001'

export function seed() {
  const s = kostSeed()
  const t = s.tables
  const a = t.athletes.find(r => r.id === ATHLETE_ID)
  t.profiles.push({ id: B_USER.id, role: 'athlete', email: B_USER.email, last_seen: null })
  t.athletes.push({ ...structuredClone(a), id: B_ID, user_id: B_USER.id, name: 'Atlet V', email: B_USER.email, enkel_visning: null })
  const uge = t.weeks.find(r => r.id === WEEK_ID)
  t.weeks.push({ ...structuredClone(uge), id: B_WEEK, athlete_id: B_ID })
  const pas = t.sessions.find(r => r.id === SESSION_ID)
  t.sessions.push({ ...structuredClone(pas), id: B_SESSION, week_id: B_WEEK })
  for (const ov of t.exercises.filter(r => r.session_id === SESSION_ID)) t.exercises.push({ ...structuredClone(ov), id: B_EXERCISE, session_id: B_SESSION })
  return { ...s, users: [...s.users, B_USER] }
}

async function coachVaelger(browser, valg) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const ud = {}
  try {
    const page = await ctx.newPage(); page.setDefaultTimeout(12000)
    const fejl = []; page.on('pageerror', e => fejl.push(e.message))
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-coach-idag]').waitFor({ timeout: 25000 })
    await page.getByRole('button', { name: /Åbn programmet for Atlet W/ }).first().click()
    const gruppe = page.locator('[data-coach-enkel-visning]')
    await gruppe.waitFor({ state: 'visible' })
    ud.foer = await gruppe.getAttribute('data-coach-enkel-visning')
    await gruppe.getByRole('button', { name: valg, exact: true }).click()
    await gruppe.getByRole('status').waitFor({ state: 'visible' })
    ud.efter = await gruppe.getAttribute('data-coach-enkel-visning')
    ud.fejl = fejl
  } finally { await ctx.close() }
  return ud
}

async function atletSer(browser, bruger, athleteId, sessionId, eget = false) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const ud = {}
  try {
    await ctx.addInitScript(({ id, eget }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
      if (eget) localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
    }, { id: athleteId, eget })
    const page = await ctx.newPage(); page.setDefaultTimeout(12000)
    const fejl = []; page.on('pageerror', e => fejl.push(e.message))
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(bruger.email)
    await page.locator('#athlete-auth-password').fill(bruger.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: 'Hjem', exact: true }).first().waitFor({ state: 'attached', timeout: 25000 })
    // Listen hentes lazy; fuld visning giver ingen pasliste inden for 8 s.
    ud.enkel = await page.locator(`[data-enkel-pas="${sessionId}"]`).waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false)
    ud.bredde = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
    ud.fejl = fejl
  } finally { await ctx.close() }
  return ud
}

async function main() {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const kolonne = () => Object.fromEntries(mock.table('athletes').filter(r => r.id === ATHLETE_ID || r.id === B_ID).map(r => [r.id === ATHLETE_ID ? 'A' : 'B', r.enkel_visning]))
  const r = {}, k = {}
  try {
    r.aFoer = await atletSer(browser, ATHLETE_USER, ATHLETE_ID, SESSION_ID)
    r.coachTil = await coachVaelger(browser, 'Til'); k.til = kolonne()
    r.aTil = await atletSer(browser, ATHLETE_USER, ATHLETE_ID, SESSION_ID)
    r.bTil = await atletSer(browser, B_USER, B_ID, B_SESSION)
    r.coachFra = await coachVaelger(browser, 'Fra'); k.fra = kolonne()
    r.aFra = await atletSer(browser, ATHLETE_USER, ATHLETE_ID, SESSION_ID)
    r.bFra = await atletSer(browser, B_USER, B_ID, B_SESSION)
    // Kontrol: atlet B's pas kan vises enkelt (eget valg), så B's fulde visning ovenfor er coachens null, ikke et tomt program.
    r.bEget = await atletSer(browser, B_USER, B_ID, B_SESSION, true)
  } finally { await browser.close(); await vite.stop(); await mock.close?.() }
  console.log(JSON.stringify({ r, k }))
  for (const [navn, v] of Object.entries(r)) {
    assert.deepEqual(v.fejl, [], `${navn}: sidefejl`)
    if (v.bredde) assert.ok(v.bredde[0] <= v.bredde[1], `${navn}: vandret scroll`)
  }
  assert.equal(r.aFoer.enkel, false, 'før coachens valg: atlet A ser fuld visning')
  assert.deepEqual([r.coachTil.foer, r.coachTil.efter], ['atlet', 'til'])
  assert.deepEqual(k.til, { A: true, B: null }, 'kun atlet A får coachens valg')
  assert.equal(r.aTil.enkel, true, 'coachen slog til: atlet A ser enkel visning')
  assert.equal(r.bTil.enkel, false, 'atlet B ser fuld visning')
  assert.deepEqual([r.coachFra.foer, r.coachFra.efter], ['til', 'fra'])
  assert.deepEqual(k.fra, { A: false, B: null })
  assert.equal(r.aFra.enkel, false, 'coachen slog fra: atlet A ser fuld visning igen')
  assert.equal(r.bFra.enkel, false, 'atlet B ser stadig fuld visning')
  assert.equal(r.bEget.enkel, true, 'kontrol: atlet B ser enkel visning med eget valg')
  console.log('enkel-visning-coach-til-atlet-3406: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
