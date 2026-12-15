// ORDRE 4227: Generér bruger samme måltidsloft som lav-uge (maaltidsRegler.mjs): ved 4.000 kcal på seks måltider er intet
// mellemmåltid over loftet, ingen hytteost, kvark eller skyr over 250 g som mellemmåltid, og hovedmåltiderne har ca. en
// femtedel af dagen; ved 1.400 kcal med meget lavt kulhydrat er intet hovedmåltid ca. 130 kcal. 390 px, mock, "Atlet W".
// Koersel: E2E_VITE_PORT=5427 E2E_MOCK_PORT=8427 VITE_SUPABASE_URL=http://127.0.0.1:8427 BILLED_MAPPE=<mappe> node e2e/kost-generer-loft-4227.spec.mjs
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { seed as ugeSeed } from './kost-set-paa-main.spec.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'
import { generateGramPlan } from '../src/entropi2/kostplan/generator/index.mjs'
import { maaltidsLoft, erSnack, erHovedmaaltid, snackMaxGram } from '../src/entropi2/kostplan/maaltidsRegler.mjs'

const BILLEDER = process.env.BILLED_MAPPE
const byId = new Map(FOODS.map(f => [f.id, f]))
const food = f => ({ id: f.id, name: f.name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { ...f.nutrientsPer100g }, source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
const NAVNE = ['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad', 'Mellemmåltid 2', 'Mellemmåltid 3']
// Generér med tomme måltider, som coachens editor.
function generer(kcal, antal, pp, fp) {
  const protein = Math.round(kcal * pp / 4), fat = Math.round(kcal * fp / 9)
  const gen = generateGramPlan({ targets: { kcal, protein, fat, carb: Math.round((kcal - protein * 4 - fat * 9) / 4) }, mealCount: antal,
    meals: NAVNE.slice(0, antal).map((name, i) => ({ id: `m${i}`, name, items: [] })) })
  assert.notEqual(gen.status, 'infeasible', `${kcal} kcal`)
  for (const meal of gen.meals) {
    const mk = meal.items.reduce((s, i) => s + byId.get(i.foodId).nutrientsPer100g.energyKcal * i.grams / 100, 0)
    const g = meal.items.reduce((s, i) => s + i.grams, 0)
    console.log(`4227 ${kcal}: ${meal.name} ${Math.round(mk)} kcal (${Math.round(mk / kcal * 100)} %), ${g} g: ${meal.items.map(i => `${byId.get(i.foodId).name} ${i.grams} g`).join(', ')}`)
    assert.ok(g <= maaltidsLoft(meal.name, kcal, gen.meals.length), `${meal.name} under gramloftet`)
    if (erSnack(meal.name)) {
      assert.ok(mk <= Math.min(600, kcal / 4) + 1, `${meal.name} under mellemmåltidets loft`)
      for (const i of meal.items) assert.ok(!snackMaxGram(byId.get(i.foodId).name) || i.grams <= 250, `${byId.get(i.foodId).name} ${i.grams} g`)
    }
    if (erHovedmaaltid(meal.name)) assert.ok(mk >= 0.175 * kcal, `${meal.name} har ca. en femtedel af dagen`)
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
  for (const [kcal, antal, pp, fp, fil] of [[4000, 6, 0.25, 0.30, 'dag-4000-kcal-6-maaltider-390.png'], [1400, 5, 0.40, 0.35, 'dag-1400-kcal-lavt-kulhydrat-390.png']]) {
    const gen = generer(kcal, antal, pp, fp), s = seed(gen)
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
      console.log(`4227: dagen ved ${kcal} kcal:\n` + dag)
      for (const meal of gen.meals) assert.ok(dag.includes(meal.name), `${meal.name} vises`)
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'intet vandret overloeb')
      if (BILLEDER) { mkdirSync(BILLEDER, { recursive: true }); await li.evaluate(n => n.scrollIntoView({ block: 'start' })); await p.waitForTimeout(300)
        await p.screenshot({ path: `${BILLEDER}/${fil}` }) }
    } finally { await ctx.close(); await mock.close() }
  }
  assert.equal(fejl.length, 0, 'sidefejl: ' + fejl.join(' | '))
  console.log('RESULTAT: PASS')
} catch (e) { console.error(e); console.log('RESULTAT: FAIL'); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}) }
