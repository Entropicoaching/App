// ORDRE 3962: coachens profilfane Kost samler maal, ugens plan (status, Set) og Kostlog mod planen. Mock, syntetisk data, 390 og 1280 px.
// Egen koersel: E2E_VITE_PORT=5962 E2E_MOCK_PORT=8962 VITE_SUPABASE_URL=http://127.0.0.1:8962 node e2e/coach-kostfane-samlet-3962.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'

const NAVN = 'Testklient 3962'
const uuid = n => `39620000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const food = (id, name) => ({ id, name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 }, source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
const snapshot = createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Frokost', portions: [{ grams: 300, food: food('syn:frokost', 'Syntetisk frokostret') }] },
  { name: 'Aftensmad', portions: [{ grams: 400, food: food('syn:aften', 'Syntetisk aftensret') }] }] })

const seed = buildSeed(); const t = seed.tables
t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
for (const n of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[n] = []
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const fejl = []
try {
  mock.table('athletes').push({ id: uuid(900), coach_id: COACH_USER.id, name: NAVN, email: 'klient3962@e2e.test', kcal_target: 1050, protein_target: 70, goal: 'maintain' })
  const klient = mock.table('athletes').find(a => a.name === NAVN)
  for (let i = 0; i < 7; i++) {
    const plan = { id: uuid(100 + i), athlete_id: klient.id, valid_from: plus(today, i), status: 'godkendt' }
    mock.table('kostplan_v1_plans').push(plan)
    const version = { id: uuid(120 + i), plan_id: plan.id, version_no: 1, effective_from: plan.valid_from, portion_guidance: null,
      basis_as_of: plus(today, -1), rationale: 'Syntetisk uge til 3962', ...structuredClone(snapshot) }
    mock.table('kostplan_v1_versions').push(version)
    mock.table('kostplan_v1_approvals').push({ id: uuid(140 + i), version_id: version.id, plan_id: plan.id, athlete_id: klient.id, approved_at: new Date().toISOString(), approval_kind: 'coach' })
  }
  mock.table('meal_logs').push(
    { id: uuid(200), athlete_id: klient.id, date: today, meal: 'Frokost', kcal: 450, protein: 30, created_at: `${today}T12:00:00Z` },
    { id: uuid(201), athlete_id: klient.id, date: today, meal: 'Syntetisk kage', kcal: 300, protein: 4, created_at: `${today}T15:00:00Z` })
  for (const [bredde, hoejde] of [[390, 844], [1280, 900]]) {
    const ctx = await browser.newContext({ viewport: { width: bredde, height: hoejde }, colorScheme: 'light' }), page = await ctx.newPage()
    page.setDefaultTimeout(15000); page.on('pageerror', e => fejl.push(e.message))
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(COACH_USER.email); await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click(); await page.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
    await page.getByRole('button', { name: `Åbn programmet for ${NAVN}` }).click()
    await page.getByRole('button', { name: /Kost & mål/ }).first().click()
    await page.locator('[data-claude-week="sendt"]').first().waitFor({ timeout: 20000 })
    await page.locator('[data-kostlog-mod-plan]').first().waitFor({ timeout: 20000 }).catch(() => {})
    const kost = await page.locator('main, body').first().innerText()
    krav(/Kostmål|Mål/.test(kost), `maal mangler ved ${bredde}`)
    krav(/Sendt|Udkast/.test(kost), `ugens status mangler ved ${bredde}: ${kost.replace(/s+/g, ' ').slice(0, 900)}`)
    krav(/Kostlog mod planen/.test(kost), `Kostlog mod planen mangler ved ${bredde}`)
    const scroll = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
    krav(scroll[0] <= scroll[1], `Vandret scroll ved ${bredde}: ${scroll}`)
    await page.screenshot({ path: join(OUT_DIR, `coach-kostfane-samlet-3962-${bredde}.png`), fullPage: true })
    console.log(`GRØN ${bredde}`)
    await ctx.close()
  }
  krav(!fejl.length, `Browserfejl: ${fejl.join(' | ')}`)
} catch (err) { console.error('FEJL:', err.message); process.exitCode = 1 }
finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close?.() }
