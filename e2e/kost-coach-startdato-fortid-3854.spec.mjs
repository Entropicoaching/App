// ORDRE 3854 punkt 1: coachens Aktivér afviser startdato i fortiden med dansk fejl i stedet for "Planen er aktiveret". 390 px. Bygget på 3603.
// Kør: E2E_VITE_PORT=5854 E2E_MOCK_PORT=8854 VITE_SUPABASE_URL=http://127.0.0.1:8854 node e2e/kost-coach-startdato-fortid-3854.spec.mjs
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, APP_URL, OUT_DIR as OUT } from './harness.mjs'
import { seed as grundSeed } from './kost-set-paa-main.spec.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'

// Som 2490: ugens versioner får fødevarer fra kataloget, så editoren kan udfylde dagen.
const food = f => ({ id: f.id, name: f.name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 }, source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
const snap = () => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Morgenmad', portions: [{ grams: 200, food: food(FOODS[0]) }, { grams: 50, food: food(FOODS[1]) }] },
  { name: 'Frokost', portions: [{ grams: 300, food: food(FOODS[2]) }] },
  { name: 'Aftensmad', portions: [{ grams: 400, food: food(FOODS[3]) }] }] })
function ugeSeed() {
  const s = grundSeed()
  for (const v of s.tables.kostplan_v1_versions) { const { id, plan_id, version_no, effective_from, portion_guidance, basis_as_of, rationale } = v; for (const k of Object.keys(v)) delete v[k]; Object.assign(v, { id, plan_id, version_no, effective_from, portion_guidance, basis_as_of, rationale }, structuredClone(snap())) }
  return s
}
const MOBILE = { width: 390, height: 844 }
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const tema = (p, n) => p.evaluate(v => (v === 'lys' ? document.documentElement.setAttribute('data-tema', 'lys') : document.documentElement.removeAttribute('data-tema')), n)
async function login(p, user) {
  await p.goto(APP_URL); await p.evaluate(() => { try { localStorage.clear() } catch { /* ignoreret */ } }); await p.goto(APP_URL)
  await p.locator('#athlete-auth-email').fill(user.email); await p.locator('#athlete-auth-password').fill(user.password)
  await p.getByRole('button', { name: 'Log ind' }).click()
}
const versionerFor = (mock, dato) => { const ids = mock.table('kostplan_v1_plans').filter(x => x.valid_from === dato).map(x => x.id); return mock.table('kostplan_v1_versions').filter(v => ids.includes(v.plan_id)) }

const vite = await startVite(), browser = await launchBrowser(), errors = []
let fejl = null
const plus = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
try {
  const s = ugeSeed(); Object.assign(s.tables.athletes[0], { age: 30, bodyweight: 80, goal: 'maintain' })
  const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
  try {
    const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' }), c = await ctx.newPage(); c.setDefaultTimeout(240000)
    c.on('pageerror', e => errors.push(`coach: ${e.message}`))
    await login(c, COACH_USER); await c.locator('[data-coach-idag]').waitFor({ timeout: 240000 })
    await c.getByRole('button', { name: 'Åbn programmet for Atlet W' }).click(); await c.getByRole('button', { name: /Kost & mål/ }).first().click()
    const li = c.locator(`li[data-day="${s.today}"]`)
    await li.locator('summary').click(); await li.getByRole('button', { name: 'Ret denne dag' }).click()
    // 4198: Ret denne dag retter gram under dagen; den udfyldte editor ligger bag Flere rettelser.
    await li.getByRole('button', { name: 'Flere rettelser i kostplan-editoren' }).click()
    await c.getByText('Plandato', { exact: true }).waitFor({ timeout: 15000 }); await c.waitForTimeout(1500)
    // Startdato to dage tilbage i tiden.
    await c.locator('input[name="plan-date"]').fill(plus(s.today, -2)); await c.waitForTimeout(1500)
    await c.getByRole('button', { name: 'Generér forslag' }).click()
    await c.getByText('Dagsplan til gennemgang').first().waitFor()
    await c.getByRole('button', { name: 'Gem som kladde' }).and(c.locator(':enabled')).waitFor()
    await c.getByRole('button', { name: 'Gem som kladde' }).click(); await c.getByText(/[Kk]ladde gemt/).first().waitFor()
    const godkendelserFoer = mock.table('kostplan_v1_approvals').length
    await c.getByRole('button', { name: 'Aktivér for atleten' }).click()
    await c.getByText(/Startdatoen ligger i fortiden/).first().waitFor({ timeout: 20000 })
    const tekst = (await c.locator('section[aria-label="Coachens kostplan"]').innerText()).replace(/\s+/g, ' ')
    krav(!/Planen er aktiveret/.test(tekst), `fortid: må ikke sige aktiveret: ${tekst.slice(0, 300)}`)
    krav(mock.table('kostplan_v1_approvals').length === godkendelserFoer, 'fortid: ingen godkendelse må skrives')
    krav(await c.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px')
    await c.screenshot({ path: `${OUT}/3854-fortid-afvist.png` })
    console.log(JSON.stringify({ afvist: true }))
    await ctx.close()
  } finally { await mock.close?.() }
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
} catch (e) { fejl = e } finally { await browser.close(); await vite.stop() }
if (fejl) { console.error(fejl); process.exitCode = 1 }
