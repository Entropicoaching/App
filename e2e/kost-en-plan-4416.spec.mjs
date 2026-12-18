// KONTROL 4416: en gaeldende kostplan pr. dag. Mock, syntetisk, 390 x 844.
// Scene A: to godkendte uger for samme dage; atlet, indkoeb og coach skal vise den nyeste (B).
// Scene B: A godkendt, B som usendt forslag; coachen trykker Send uge; A arkiveres, B er eneste godkendte.
// Kør: E2E_VITE_PORT=5416 E2E_MOCK_PORT=8416 VITE_SUPABASE_URL=http://127.0.0.1:8416 node -r C:/Users/nugga/AppData/Local/Temp/lav4416.cjs e2e/kost-en-plan-4416.spec.mjs
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, ATHLETE_USER, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'

const DIR = 'C:/Users/nugga/Hara/plan/4416/kontrol'
mkdirSync(DIR, { recursive: true })
const MOBILE = { width: 390, height: 844 }
const pid = n => `44160000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
const food = (id, name) => ({ id, name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 },
  source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
const navnAB = v => (v === 'a' ? 'Alfa' : 'Bravo')
const snap = v => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Frokost', portions: [{ grams: 300, food: food(`syn:frokost-${v}`, `Syntetisk frokost ${navnAB(v)}`) }] },
  { name: 'Aftensmad', portions: [{ grams: 400, food: food(`syn:aften-${v}`, `Syntetisk aften ${navnAB(v)}`) }] }] })

let fejl = 0
const krav = (ok, t) => { console.log(`${ok ? 'OK  ' : 'FEJL'} ${t}`); if (!ok) fejl++ }

// base: id-grundtal; godkendt: approved_at eller null (forslag)
function laegUge(t, v, base, godkendt) {
  for (let i = 0; i < 7; i++) {
    const date = plus(today, i)
    const plan = { id: pid(base + i), athlete_id: ATHLETE_ID, valid_from: date, status: godkendt ? 'godkendt' : 'forslag' }
    const vid = pid(base + 20 + i)
    t.kostplan_v1_plans.push(plan)
    t.kostplan_v1_versions.push({ id: vid, plan_id: plan.id, version_no: 1, effective_from: date, portion_guidance: null,
      basis_as_of: plus(today, -1), rationale: `Syntetisk uge ${v.toUpperCase()} til 4416`,
      created_at: godkendt ?? `${today}T06:00:00.000000Z`, ...structuredClone(snap(v)) })
    if (godkendt) t.kostplan_v1_approvals.push({ version_id: vid, plan_id: plan.id, athlete_id: ATHLETE_ID, approved_at: godkendt, approval_kind: 'coach' })
  }
}
function seed(scene) {
  const s = buildSeed({ now: new Date() }), t = s.tables
  for (const a of t.athletes ?? []) if (a.id === ATHLETE_ID) Object.assign(a, { name: 'Atlet W', kcal_target: 1050, protein_target: 70 })
  for (const n of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[n] = []
  laegUge(t, 'a', 100, `${plus(today, -3)}T10:00:00.123456Z`)
  laegUge(t, 'b', 200, scene === 'A' ? `${plus(today, -1)}T10:00:00.654321Z` : null)
  return s
}

async function login(page, user) {
  await page.goto(APP_URL)
  await page.evaluate(() => { try { localStorage.clear() } catch { /* */ } })
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}
const bredde = async (page, navn) => krav(await page.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, `${navn}: ingen sidelæns rulning`)
async function ny(browser, sidefejl, navn) {
  const ctx = await browser.newContext({ viewport: MOBILE, hasTouch: true, colorScheme: 'light' })
  await ctx.addInitScript(({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
  }, { id: ATHLETE_ID })
  const page = await ctx.newPage(); page.setDefaultTimeout(20000)
  page.on('pageerror', e => sidefejl.push(`${navn}: ${e.message}`))
  return { ctx, page }
}
async function atletKost(browser, sidefejl, navn) {
  const { ctx, page } = await ny(browser, sidefejl, navn)
  await login(page, ATHLETE_USER)
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 30000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.waitFor({ state: 'visible', timeout: 30000 })
  await page.waitForTimeout(3000)
  return { ctx, page, kost }
}
async function coachKostuge(browser, sidefejl, navn) {
  const { ctx, page } = await ny(browser, sidefejl, navn)
  await login(page, COACH_USER)
  await page.locator('[data-coach-idag]').waitFor({ timeout: 30000 }); await page.getByRole('button', { name: 'Åbn programmet for Atlet W' }).click({ timeout: 30000 })
  const fane = page.getByRole('button', { name: /Kost & mål/ }).first()
  await fane.waitFor({ state: 'visible', timeout: 30000 })
  await fane.click()
  const uge = page.locator('[data-claude-week]').first()
  await uge.waitFor({ state: 'visible', timeout: 30000 })
  await page.waitForTimeout(1500)
  return { ctx, page, uge }
}
const har = tekst => ({ a: /Alfa/.test(tekst), b: /Bravo/.test(tekst) })
const kort = t => t.replace(/\s+/g, ' ').slice(0, 300)

const vite = await startVite(), browser = await launchBrowser()
const sidefejl = []
let mock
try {
  // ---------- Scene A ----------
  const sa = seed('A')
  mock = createMockSupabase({ users: sa.users, tables: structuredClone(sa.tables) }); await mock.listen(MOCK_PORT)
  krav(mock.table('kostplan_v1_plans').filter(p => p.status === 'godkendt' && p.valid_from === today).length === 2, 'A: seed har 2 godkendte planer for i dag')
  {
    const { ctx, page, kost } = await atletKost(browser, sidefejl, 'A atlet')
    const t = await kost.evaluate(e => e.textContent)
    console.log('A atlet Kost:', kort(t))
    await page.screenshot({ path: join(DIR, 'a1-atlet-kost-390.png') })
    const x = har(t)
    krav(x.b && !x.a, `A atlet: Kost viser B og ikke A (Bravo ${x.b}, Alfa ${x.a})`)
    await bredde(page, 'A atlet Kost')
    const knap = page.getByRole('button', { name: /^Indkøb/ }).first()
    await knap.waitFor({ timeout: 20000 })
    await page.waitForTimeout(1000)
    await knap.click()
    const sek = page.locator('section[aria-label="Indkøb fra kostplanen"]')
    await sek.waitFor({ timeout: 20000 })
    await sek.getByRole('checkbox', { name: /^Købt:/ }).first().waitFor({ timeout: 20000 }).catch(() => {})
    await page.waitForTimeout(1500)
    const it = await sek.evaluate(e => e.textContent)
    console.log('A indkøb:', kort(it))
    await sek.scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(DIR, 'a2-indkoeb-390.png') })
    const y = har(it)
    krav(y.b && !y.a, `A indkøb: indeholder B's vare og ikke A's (Bravo ${y.b}, Alfa ${y.a})`)
    await bredde(page, 'A indkøb')
    await ctx.close()
  }
  {
    const { ctx, page, uge } = await coachKostuge(browser, sidefejl, 'A coach')
    const t = await uge.evaluate(e => e.textContent)
    console.log('A coach uge:', kort(t))
    const x = har(t)
    krav(x.b && !x.a, `A coach: kostugen viser B og ikke A (Bravo ${x.b}, Alfa ${x.a})`)
    await uge.locator('li[data-day] summary').first().click().catch(() => {})
    await uge.scrollIntoViewIfNeeded(); await page.waitForTimeout(500)
    await page.screenshot({ path: join(DIR, 'a3-coach-kostuge-390.png') })
    await bredde(page, 'A coach')
    await ctx.close()
  }
  await mock.close(); mock = null

  // ---------- Scene B ----------
  const sb = seed('B')
  mock = createMockSupabase({ users: sb.users, tables: structuredClone(sb.tables) }); await mock.listen(MOCK_PORT)
  const dage = Array.from({ length: 7 }, (_, i) => plus(today, i))
  {
    const { ctx, page, uge } = await coachKostuge(browser, sidefejl, 'B coach')
    const foer = await uge.evaluate(e => e.textContent)
    console.log('B coach før Send:', kort(foer))
    krav(/Bravo/.test(foer) && !/Alfa/.test(foer), 'B coach før Send: kostugen viser forslaget B')
    const send = page.getByRole('button', { name: 'Send uge til atleten' })
    await send.scrollIntoViewIfNeeded()
    krav(await send.isEnabled(), 'B coach: Send uge er aktiv')
    await page.screenshot({ path: join(DIR, 'b0-coach-foer-send-390.png') })
    await send.click()
    await page.getByText(/^Sendt /).first().waitFor({ timeout: 30000 })
    await page.waitForTimeout(1500)
    await page.getByText(/^Sendt /).first().scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(DIR, 'b1-coach-sendt-390.png') })
    const alarm = await page.locator('[role=alert]').allInnerTexts()
    krav(alarm.length === 0, `B coach: ingen fejlbesked efter Send (${alarm.join(' | ')})`)
    await bredde(page, 'B coach')
    await ctx.close()
  }
  const planer = mock.table('kostplan_v1_plans'), versioner = mock.table('kostplan_v1_versions')
  const ugeAf = id => versioner.find(v => v.plan_id === id)?.rationale?.match(/uge ([AB])/)?.[1]
  console.log('B planer pr. dag:', dage.map(d => `${d.slice(5)}[${planer.filter(p => p.valid_from === d).map(p => `${ugeAf(p.id)}:${p.status}`).join(',')}]`).join(' '))
  krav(dage.every(d => planer.filter(p => p.valid_from === d && ugeAf(p.id) === 'A').length === 1 && planer.filter(p => p.valid_from === d && ugeAf(p.id) === 'A').every(p => p.status === 'arkiveret')), "B: A's planer for alle 7 dage har status arkiveret")
  krav(dage.every(d => planer.filter(p => p.valid_from === d && p.status === 'godkendt').length === 1), 'B: præcis én godkendt plan pr. dag')
  krav(dage.every(d => planer.filter(p => p.valid_from === d && p.status === 'godkendt').every(p => ugeAf(p.id) === 'B')), 'B: den godkendte plan er B alle dage')
  {
    const { ctx, page, kost } = await atletKost(browser, sidefejl, 'B atlet')
    const t = await kost.evaluate(e => e.textContent)
    console.log('B atlet Kost:', kort(t))
    await page.screenshot({ path: join(DIR, 'b2-atlet-kost-390.png') })
    const x = har(t)
    krav(x.b && !x.a, `B atlet: Kost viser B og ikke A (Bravo ${x.b}, Alfa ${x.a})`)
    await bredde(page, 'B atlet')
    await ctx.close()
  }
  krav(sidefejl.length === 0, `ingen sidefejl (pageerror): ${sidefejl.join(' | ')}`)
} catch (e) { console.error('UNDTAGELSE', e); krav(false, 'undtagelse: ' + String(e.message || e).split('\n')[0]) }
finally { await browser.close().catch(() => {}); await vite.stop?.(); await mock?.close?.().catch(() => {}) }
console.log(fejl ? `FEJL: ${fejl}` : 'ALT OK')
process.exitCode = fejl ? 1 : 0
