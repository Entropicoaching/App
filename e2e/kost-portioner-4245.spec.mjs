// ORDRE 4245 (Marc 15. dec.: "30g havregryn og 250ml mælk" og "250g skyr go 200g havgryn"): Generér ved 3.000 og 4.000
// kcal, også med coachens grød (havregryn 30 til 100 g, mælk 250 g) og coachens skyr med havregryn: ingen havregryn under
// 50 g ved mælk eller skyr, mælk 2 til 3 gange grynene, skyr og havregryn højst 1,5 portion, olie højst 15 g, hytteost
// højst 250 g. Ugen vises ved 390 px i mock for "Atlet W".
// Koersel: E2E_VITE_PORT=5445 E2E_MOCK_PORT=8445 VITE_SUPABASE_URL=http://127.0.0.1:8445 BILLED_MAPPE=<mappe> node e2e/kost-portioner-4245.spec.mjs
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { seed as ugeSeed } from './kost-set-paa-main.spec.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'
import { generateGramPlan } from '../src/entropi2/kostplan/generator/index.mjs'
import { FYLDE_MAX } from '../src/entropi2/kostplan/maaltidsRegler.mjs'

const BILLEDER = process.env.BILLED_MAPPE
const byId = new Map(FOODS.map(f => [f.id, f]))
const food = f => ({ id: f.id, name: f.name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { ...f.nutrientsPer100g }, source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
const NAVNE = ['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad', 'Mellemmåltid 2', 'Mellemmåltid 3']
const id = name => FOODS.find(f => f.name === name).id
const MORGEN = {
  groed: [{ foodId: id('Havregryn'), minGrams: 30, maxGrams: 100 }, { foodId: id('Mælk letmælk'), minGrams: 250, maxGrams: 250 }],
  skyr: [{ foodId: id('Skyr naturel'), minGrams: 150, maxGrams: 300 }, { foodId: id('Havregryn'), minGrams: 30, maxGrams: 200 }],
}
// Generér som coachens editor: tomme måltider, eventuelt med coachens egen morgenmad.
function generer(kcal, antal, pp, cp, morgen) {
  const protein = Math.round(kcal * pp / 4), carb = Math.round(kcal * cp / 4)
  const gen = generateGramPlan({ targets: { kcal, protein, carb, fat: Math.round((kcal - protein * 4 - carb * 4) / 9) }, mealCount: antal,
    meals: NAVNE.slice(0, antal).map((name, i) => ({ id: `m${i}`, name, items: name === 'Morgenmad' && morgen ? MORGEN[morgen] : [] })) })
  assert.equal(gen.status, 'matched', `${kcal} kcal`)
  for (const meal of gen.meals) {
    const mk = meal.items.reduce((s, i) => s + byId.get(i.foodId).nutrientsPer100g.energyKcal * i.grams / 100, 0)
    const g = name => meal.items.find(i => byId.get(i.foodId).name === name)?.grams ?? 0
    console.log(`4245 ${kcal}: ${meal.name} ${Math.round(mk)} kcal (${Math.round(mk / kcal * 100)} %): ${meal.items.map(i => `${byId.get(i.foodId).name} ${i.grams} g`).join(', ')}`)
    const gryn = g('Havregryn'), maelk = g('Mælk letmælk'), skyr = g('Skyr naturel')
    if (gryn && (maelk || skyr)) assert.ok(gryn >= 50, `${meal.name}: havregryn ${gryn} g`)
    if (gryn && maelk) assert.ok(maelk <= 3 * gryn + 5 && maelk >= 2 * gryn - 5, `${meal.name}: mælk ${maelk} g til havregryn ${gryn} g`)
    if (gryn && skyr) assert.ok(skyr / 300 + gryn / 100 <= FYLDE_MAX + 1e-9, `${meal.name}: skyr ${skyr} g med havregryn ${gryn} g`)
    assert.ok(g('Olivenolie') <= 15 && g('Hytteost') <= 250, `${meal.name}: olie ${g('Olivenolie')} g, hytteost ${g('Hytteost')} g`)
    if (/^Mellemmåltid/.test(meal.name)) assert.ok(mk <= 700, `${meal.name} ${Math.round(mk)} kcal`)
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
  for (const [kcal, antal, pp, cp, morgen, fil] of [[3000, 5, 0.30, 0.45, 'groed', 'dag-3000-kcal-groed-390.png'],
    [4000, 4, 0.30, 0.45, 'skyr', 'dag-4000-kcal-skyr-havregryn-390.png']]) {
    const gen = generer(kcal, antal, pp, cp, morgen), s = seed(gen)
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
      console.log(`4245: dagen ved ${kcal} kcal:\n` + dag)
      for (const meal of gen.meals) assert.ok(dag.includes(meal.name), `${meal.name} vises`)
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'intet vandret overloeb')
      if (BILLEDER) { mkdirSync(BILLEDER, { recursive: true }); await li.evaluate(n => n.scrollIntoView({ block: 'start' })); await p.waitForTimeout(300)
        await p.screenshot({ path: `${BILLEDER}/${fil}` }) }
    } finally { await ctx.close(); await mock.close() }
  }
  assert.equal(fejl.length, 0, 'sidefejl: ' + fejl.join(' | '))
  console.log('RESULTAT: PASS')
} catch (e) { console.error(e); console.log('RESULTAT: FAIL'); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}) }
