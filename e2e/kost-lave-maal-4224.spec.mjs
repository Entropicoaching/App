// ORDRE 4224: Generér ved lave mål (1.400 kcal på fem måltider) giver en plan, ikke "infeasible", og ved 4.000 kcal står intet
// mellemmåltid over loftet (en fjerdedel af dagen, højst 600 kcal). 390 px, mock, syntetisk "Atlet W".
// Koersel: E2E_VITE_PORT=5424 E2E_MOCK_PORT=8424 VITE_SUPABASE_URL=http://127.0.0.1:8424 BILLED_MAPPE=<mappe> node e2e/kost-lave-maal-4224.spec.mjs
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { seed as ugeSeed } from './kost-set-paa-main.spec.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'
import { generateGramPlan } from '../src/entropi2/kostplan/generator/index.mjs'
import { MAALTID_LOFT_KCAL, mellemmaaltidLoft } from '../src/entropi2/kostplan/generator/hoejeMaal.mjs'

const BILLEDER = process.env.BILLED_MAPPE
const byId = new Map(FOODS.map(f => [f.id, f]))
const food = f => ({ id: f.id, name: f.name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { ...f.nutrientsPer100g }, source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
const NAVNE = ['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad', 'Mellemmåltid 2']
// Generér med fem tomme måltider, som coachens editor.
function generer(kcal) {
  const protein = Math.round(kcal * 0.25 / 4), fat = Math.round(kcal * 0.27 / 9)
  const gen = generateGramPlan({ targets: { kcal, protein, fat, carb: Math.round((kcal - protein * 4 - fat * 9) / 4) }, mealCount: 5,
    meals: NAVNE.map((name, i) => ({ id: `m${i}`, name, items: [] })) })
  assert.equal(gen.status, 'matched', `${kcal} kcal`)
  for (const meal of gen.meals) {
    const mk = meal.items.reduce((s, i) => s + byId.get(i.foodId).nutrientsPer100g.energyKcal * i.grams / 100, 0)
    console.log(`4224 ${kcal}: ${meal.name} ${Math.round(mk)} kcal: ${meal.items.map(i => `${byId.get(i.foodId).name} ${i.grams} g`).join(', ')}`)
    assert.ok(mk <= MAALTID_LOFT_KCAL + 1, `${meal.name} under loftet`)
    if (/^Mellemmåltid/.test(meal.name)) assert.ok(mk <= mellemmaaltidLoft(kcal) + 1, `${meal.name} under mellemmåltidets loft`)
  }
  return gen
}
function seed(gen) {
  const s = ugeSeed(), nyt = createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: gen.meals.map(meal => ({ name: meal.name,
    portions: meal.items.map(item => ({ grams: item.grams, food: food(byId.get(item.foodId)) })) })) })
  for (const v of s.tables.kostplan_v1_versions) {
    const { id, plan_id, version_no, effective_from, portion_guidance, basis_as_of, rationale } = v
    for (const k of Object.keys(v)) delete v[k]
    Object.assign(v, { id, plan_id, version_no, effective_from, portion_guidance, basis_as_of, rationale, ...nyt })
  }
  return s
}
const vite = await startVite(), browser = await launchBrowser(); const fejl = []
try {
  for (const [kcal, fil] of [[1400, 'dag-1400-kcal-5-maaltider-390.png'], [4000, 'dag-4000-kcal-mellemmaaltider-390.png']]) {
    const gen = generer(kcal), s = seed(gen)
    const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' }); const p = await ctx.newPage()
    p.on('pageerror', e => fejl.push(e.message))
    try {
      await p.goto(APP_URL, { timeout: 240000 }); await p.evaluate(() => { try { localStorage.clear() } catch {} }); await p.goto(APP_URL)
      await p.locator('#athlete-auth-email').fill(COACH_USER.email); await p.locator('#athlete-auth-password').fill(COACH_USER.password)
      await p.getByRole('button', { name: 'Log ind' }).click(); await p.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
      await p.getByRole('button', { name: 'Åbn programmet for Atlet W' }).click(); await p.getByRole('button', { name: /Kost & mål/ }).first().click()
      await p.locator('[data-claude-week] li[data-day]').first().waitFor({ timeout: 15000 })
      const dato = await p.locator('[data-claude-week] li[data-day]').nth(4).getAttribute('data-day')
      const li = p.locator(`li[data-day="${dato}"]`)
      await li.locator('summary').click(); await p.waitForTimeout(500)
      const dag = await li.innerText()
      console.log(`4224: dagen ved ${kcal} kcal:\n` + dag)
      for (const meal of gen.meals) assert.ok(dag.includes(meal.name), `${meal.name} vises`)
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'intet vandret overloeb')
      if (BILLEDER) { mkdirSync(BILLEDER, { recursive: true }); await li.evaluate(n => n.scrollIntoView({ block: 'start' })); await p.waitForTimeout(300)
        await p.screenshot({ path: `${BILLEDER}/${fil}` }) }
    } finally { await ctx.close(); await mock.close() }
  }
  assert.equal(fejl.length, 0, 'sidefejl: ' + fejl.join(' | '))
  console.log('RESULTAT: PASS')
} catch (e) { console.error(e); console.log('RESULTAT: FAIL'); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}) }
