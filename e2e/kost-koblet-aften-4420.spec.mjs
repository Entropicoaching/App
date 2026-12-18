// ORDRE 4420 (Marc 18. dec.: "backloade en del af kcal til om aftenen ... for mange måltider mellem 7-16"; koblingen fra
// 4394). Forælder A og Forælder B er koblet i én husstand (mockens tabel, kcal_maal tomt, så kcal_target bruges). Coachen
// laver B's dag på 2.000 kcal med Generér (aftensmaden bliver husstandens ret) og derefter A's på 3.100 kcal: samme
// aftensmad, egne gram (A spiser mere af retten), A får mindst ét måltid mere efter aftensmaden, begge har højst 2
// måltider før kl. 16, mindst 55 % efter og ligger inden for 5 % kcal. 390 px, mock, kun syntetiske navne og tal.
// Kør: E2E_VITE_PORT=5420 E2E_MOCK_PORT=8420 VITE_SUPABASE_URL=http://127.0.0.1:8420 BILLED_MAPPE=<mappe> node e2e/kost-koblet-aften-4420.spec.mjs
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_ID, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, OUT_DIR, MOCK_PORT } from './harness.mjs'
import { familieSeed, B_ID } from './familie-start-4191.foer.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'
import { maaltidsTider } from '../src/entropi2/kostplan/maaltidsRegler.mjs'

const OUT = process.env.BILLED_MAPPE || OUT_DIR
const MOBILE = { width: 390, height: 844 }
const MANDAG_FORMIDDAG = '2026-12-21T09:00:00Z'
const uuid = n => `44200000-0000-4000-8000-${String(n).padStart(12, '0')}`
const food = f => ({ id: f.id, name: f.name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 }, source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
const snap = () => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Morgenmad', portions: [{ grams: 200, food: food(FOODS[0]) }] },
  { name: 'Frokost', portions: [{ grams: 300, food: food(FOODS[2]) }] },
  { name: 'Aftensmad', portions: [{ grams: 400, food: food(FOODS[3]) }] }] })

function seed() {
  const s = familieSeed(new Date(MANDAG_FORMIDDAG)), t = s.tables
  for (const a of t.athletes) {
    if (a.id === ATHLETE_ID) Object.assign(a, { age: 30, bodyweight: 90, kcal_target: 3100, protein_target: 180 })
    if (a.id === B_ID) Object.assign(a, { age: 30, bodyweight: 65, kcal_target: 2000, protein_target: 130 })
  }
  let n = 1
  const plus = (day, d) => new Date(Date.parse(day + 'T00:00:00Z') + d * 86400000).toISOString().slice(0, 10)
  for (const id of [ATHLETE_ID, B_ID]) for (let i = 0; i < 7; i++) {
    const plan = { id: uuid(n++), athlete_id: id, valid_from: plus(s.today, i - 3), status: 'godkendt' }, vid = uuid(n++)
    t.kostplan_v1_plans.push(plan)
    t.kostplan_v1_versions.push({ id: vid, plan_id: plan.id, version_no: 1, effective_from: plan.valid_from, portion_guidance: null,
      basis_as_of: plus(s.today, -4), rationale: 'Syntetisk uge til 4420', ...structuredClone(snap()) })
    t.kostplan_v1_approvals.push({ version_id: vid, plan_id: plan.id, athlete_id: id, approved_at: plus(s.today, -2) + 'T10:00:00.000001Z', approval_kind: 'coach' })
  }
  const hus = uuid(900)
  t.kost_husstand_v1.push({ id: hus, oprettet_af: ATHLETE_ID, created_at: MANDAG_FORMIDDAG, budget_kr: null })
  for (const [id, navn] of [[ATHLETE_ID, 'Forælder A'], [B_ID, 'Forælder B']]) t.kost_husstand_medlem_v1.push({ husstand_id: hus, athlete_id: id, navn, status: 'accepteret',
    joined_at: MANDAG_FORMIDDAG, left_at: null, kcal_maal: null, protein_maal: null, allergier: [], ikke_lide: [], kan_lide: [], tid_pr_dag: null, maaltider: null })
  return s
}
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }

const vite = await startVite(), browser = await launchBrowser(), errors = []
let fejl = null
try {
  const s = seed()
  const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); mock.setClock?.(MANDAG_FORMIDDAG); await mock.listen(MOCK_PORT)
  try {
    const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'dark', timezoneId: 'Europe/Copenhagen', locale: 'da-DK' })
    await cctx.clock.install({ time: new Date(MANDAG_FORMIDDAG) })
    const c = await cctx.newPage(); c.setDefaultTimeout(240000)
    c.on('pageerror', e => errors.push(`coach: ${e.message}`))
    await c.goto(APP_URL); await c.evaluate(() => { try { localStorage.clear() } catch { /* ignoreret */ } }); await c.goto(APP_URL)
    await c.locator('#athlete-auth-email').fill(COACH_USER.email); await c.locator('#athlete-auth-password').fill(COACH_USER.password)
    await c.getByRole('button', { name: 'Log ind' }).click()

    const lavDag = async (navn, kcal, id, billede) => {
      await c.locator('[data-coach-idag]').waitFor({ timeout: 240000 })
      await c.getByRole('button', { name: `Åbn programmet for ${navn}` }).click(); await c.getByRole('button', { name: /Kost & mål/ }).first().click()
      const li = c.locator(`li[data-day="${s.today}"]`)
      await li.locator('summary').click(); await li.getByRole('button', { name: 'Ret denne dag' }).click()
      await li.getByRole('button', { name: 'Flere rettelser i kostplan-editoren' }).click()
      await c.getByText('Plandato', { exact: true }).waitFor({ timeout: 15000 }); await c.waitForTimeout(1500)
      await c.locator('input[name="maintenanceKcal"]').fill(String(kcal))
      for (let mi = 0; mi < 3; mi++) {
        await c.locator(`select[name="template-food-${mi}-0"]`).selectOption('')
        await c.locator(`input[name="template-minGrams-${mi}-0"]`).fill('')
        await c.locator(`input[name="template-maxGrams-${mi}-0"]`).fill('')
      }
      const koblet = c.locator('[data-koblet-aften]')
      await koblet.waitFor({ timeout: 20000 })
      const info = { koblet: await koblet.getAttribute('data-koblet-aften'), tekst: await koblet.innerText(), auto: await c.locator('[data-auto-antal]').innerText() }
      if (process.env.BILLED_MAPPE) { mkdirSync(OUT, { recursive: true }); await koblet.scrollIntoViewIfNeeded(); await c.screenshot({ path: `${OUT}/${billede}-390.png` }) }
      await c.locator('form:has(select[name="maaltidstal"])').getByRole('button', { name: 'Generér forslag' }).click()
      await c.getByText('Dagsplan til gennemgang').first().waitFor()
      info.tider = await c.locator('[data-tidsrum]').allInnerTexts()
      krav(await c.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, `${navn}: vandret scroll`)
      if (process.env.BILLED_MAPPE) { mkdirSync(OUT, { recursive: true }); await c.locator('[data-tidsrum]').nth(3).scrollIntoViewIfNeeded(); await c.screenshot({ path: `${OUT}/${billede}-plan-390.png` }) }
      await c.getByRole('button', { name: 'Gem som kladde' }).and(c.locator(':enabled')).waitFor()
      await c.getByRole('button', { name: 'Gem som kladde' }).click(); await c.getByText(/[Kk]ladde gemt/).first().waitFor()
      await c.getByRole('button', { name: 'Aktivér for atleten' }).click()
      await c.getByText('Planen er aktiveret for atleten.').waitFor(); await c.waitForTimeout(1000)
      const ids = mock.table('kostplan_v1_plans').filter(x => x.athlete_id === id && x.valid_from === s.today).map(x => x.id)
      const v = mock.table('kostplan_v1_versions').filter(x => ids.includes(x.plan_id)).at(-1)
      const sum = (m, k) => (m.portions ?? []).reduce((a, x) => a + x.food.nutrientsPer100g[k] * x.grams / 100, 0)
      info.meals = (v?.meals ?? []).map(m => ({ name: m.name, kcal: sum(m, 'energyKcal'), aften: /aften/i.test(m.name) ? m.portions.map(x => [x.food.id, x.grams]) : null }))
      await c.goto(APP_URL)
      return info
    }

    const b = await lavDag('Forælder B', 2000, B_ID, 'coach-b-ny')
    const a = await lavDag('Forælder A', 3100, ATHLETE_ID, 'coach-a-laast')
    const vis = x => ({ ...x, meals: x.meals.map(m => `${m.name} ${Math.round(m.kcal)}${m.aften ? ' [' + m.aften.map(([id, g]) => FOODS.find(f => f.id === id)?.name + ' ' + g).join(', ') + ']' : ''}`) })
    console.log(JSON.stringify({ b: vis(b), a: vis(a) }, null, 1))
    krav(b.koblet === 'ny' && a.koblet === 'laast', `koblet-linjen: B ${b.koblet}, A ${a.koblet}`)
    krav(/4 måltider/.test(b.auto) && /5 måltider/.test(a.auto), `antal: B ${b.auto}, A ${a.auto}`)
    const aftenB = b.meals.find(m => m.aften)?.aften ?? [], aftenA = a.meals.find(m => m.aften)?.aften ?? []
    krav(aftenB.length > 0 && JSON.stringify(aftenA.map(x => x[0])) === JSON.stringify(aftenB.map(x => x[0])), 'samme aftensmad hos begge')
    krav(a.meals.find(m => m.aften).kcal > b.meals.find(m => m.aften).kcal, 'A spiser mere af samme aftensmad end B')
    for (const [navn, x, kcal] of [['B', b, 2000], ['A', a, 3100]]) {
      const tider = maaltidsTider(x.meals.map(m => m.name)), total = x.meals.reduce((t, m) => t + m.kcal, 0)
      const foer = tider.filter(t => t && t.kl < 16).length, efter = x.meals.filter((m, i) => tider[i]?.kl >= 16).reduce((t, m) => t + m.kcal, 0) / total
      krav(foer <= 2 && efter >= 0.55, `${navn}: ${foer} før kl. 16, ${Math.round(efter * 100)} % efter`)
      krav(Math.abs(total - kcal) <= 0.05 * kcal, `${navn}: ${Math.round(total)} kcal mod ${kcal}`)
      krav(tider[x.meals.findIndex(m => m.aften)]?.tekst === 'kl. 18-19.30', `${navn}: aftensmaden kl. 18-19.30`)
    }
    krav(a.meals.length > b.meals.length && /aften/i.test(a.meals[3].name) && a.meals.length === 4 + a.meals.slice(4).length, `A har et ekstra måltid efter aftensmaden: ${a.meals.map(m => m.name).join(', ')}`)
    await cctx.close()
  } finally { await mock.close?.() }
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
  console.log('RESULTAT: PASS')
} catch (e) { fejl = e; console.log('RESULTAT: FAIL'); try { for (const ctx of browser.contexts()) for (const pg of ctx.pages()) { mkdirSync(OUT, { recursive: true }); await pg.screenshot({ path: `${OUT}/fejl-4420.png`, fullPage: true }); console.log((await pg.locator('main').first().innerText()).slice(0, 1500)) } } catch { /* ignoreret */ } } finally { await browser.close(); await vite.stop() }
if (fejl) { console.error(fejl); process.exitCode = 1 }
