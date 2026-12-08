import test from 'node:test'
import assert from 'node:assert/strict'
import { withOwnFoods, ownFoodLabel, foodChoices } from './foodSearch.mjs'
import { nutritionContracts } from './contracts.mjs'
import { createNutritionController } from './controller.mjs'

// 3361: kun syntetiske fødevarer og id'er.
const athleteId = 'synthetic-a', date = '2026-12-08'
const catalogue = [{ name: 'Syntetisk havregryn', kcal100: 370, protein100: 13, carb100: 60, fat100: 7 },
  { name: 'Syntetisk skyr', kcal100: 60, protein100: 11, carb100: 4, fat100: 0 }]
const own = { id: 'cf-1', athlete_id: athleteId, name: 'Syntetisk proteinbar', kcal100: 400, protein100: 30,
  carb100: 40, fat100: 12, unit_label: 'bar', unit_grams: 50 }
const shared = { id: 'cf-2', athlete_id: 'synthetic-coach', is_shared: true, name: 'Syntetisk skyrdrik',
  kcal100: 70, protein100: 10, carb100: 6, fat100: 0 }

function fakeClient(tables) {
  const calls = []
  return {
    calls,
    from(table) {
      const call = { table, steps: [] }; calls.push(call)
      const chain = {
        select(value) { call.steps.push(['select', value]); return chain },
        eq(column, value) { call.steps.push(['eq', column, value]); return chain },
        gte() { return chain }, lte() { return chain },
        order(column, options) { call.steps.push(['order', column, options]); return chain },
        insert() { throw new Error('ingen skrivning i 3361') },
        update() { throw new Error('ingen skrivning i 3361') },
        delete() { throw new Error('ingen skrivning i 3361') },
        then(resolve, reject) {
          const value = tables[table]
          return Promise.resolve(typeof value === 'function' ? value() : value).then(resolve, reject)
        },
      }
      return chain
    },
  }
}
const storage = () => { const data = new Map(); return { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) } }

const settle = () => new Promise(resolve => setTimeout(resolve, 0))

test('egne og delte fødevarer kommer før kataloget og mærkes Egen og Delt', () => {
  const foods = withOwnFoods(catalogue, [shared, own], athleteId)
  assert.deepEqual(foods.map(f => f.name), ['Syntetisk skyrdrik', 'Syntetisk proteinbar', 'Syntetisk havregryn', 'Syntetisk skyr'])
  assert.equal(ownFoodLabel(foods[1]), ' · Egen')
  assert.equal(ownFoodLabel(foods[0]), ' · Delt')
  assert.equal(ownFoodLabel(foods[2]), '')
  assert.equal(foods[1].isCustom, true)
  assert.equal(foods[0].isCustom, false)
  assert.equal(foods[0].isShared, true)
  const choices = foodChoices(foods, 'skyr', null)
  assert.deepEqual(choices.matches, [0, 3], 'delt fødevare står før det generelle træf')
})

test('tom tabel og fejl lader kataloget være som i dag', () => {
  assert.deepEqual(withOwnFoods(catalogue, [], athleteId), catalogue)
  assert.equal(withOwnFoods(catalogue, null, athleteId), catalogue)
  assert.equal(withOwnFoods(catalogue, undefined, athleteId), catalogue)
})

test('samme id fra forælderen og en ny læsning giver ingen dubletter', () => {
  const first = withOwnFoods([{ ...own, mine: true }, ...catalogue], [own], athleteId)
  assert.equal(first.filter(f => f.id === 'cf-1').length, 1)
  const again = withOwnFoods(first, [shared], athleteId)
  assert.deepEqual(again.map(f => f.id ?? f.name), ['cf-2', 'Syntetisk havregryn', 'Syntetisk skyr'])
})

test('kontrakten læser custom_foods som den ældre kostvisning og skriver intet', async () => {
  const client = fakeClient({ custom_foods: { data: [own, shared], error: null } })
  const rows = await nutritionContracts({ client }).loadCustomFoods(athleteId)
  assert.deepEqual(client.calls[0], { table: 'custom_foods', steps: [['select', '*'], ['order', 'name', { ascending: true }]] })
  assert.deepEqual(rows.map(r => r.mine), [true, false])
  const failing = fakeClient({ custom_foods: { data: null, error: { message: 'syntetisk fejl' } } })
  assert.equal(await nutritionContracts({ client: failing }).loadCustomFoods(athleteId), null)
  const throwing = fakeClient({ custom_foods: () => { throw new Error('net') } })
  assert.equal(await nutritionContracts({ client: throwing }).loadCustomFoods(athleteId), null)
})

test('controlleren viser egne fødevarer efter indlæsning og tåler fejl', async () => {
  const contracts = { load: async () => [], loadCustomFoods: async () => [own], loadMealTemplates: async () => [] }
  const c = createNutritionController({ enabled: true, athlete: { id: athleteId }, date, contracts, storage: storage(), foods: catalogue })
  assert.equal(await c.load(), true); await settle()
  const foods = c.snapshot().foods
  assert.equal(foods[0].name, 'Syntetisk proteinbar')
  assert.equal(ownFoodLabel(foods[0]), ' · Egen')
  const broken = createNutritionController({ enabled: true, athlete: { id: athleteId }, date, storage: storage(), foods: catalogue,
    contracts: { load: async () => [], loadCustomFoods: async () => { throw new Error('syntetisk') }, loadMealTemplates: async () => null } })
  assert.equal(await broken.load(), true); await settle()
  assert.deepEqual(broken.snapshot().foods.map(f => f.name), catalogue.map(f => f.name))
  assert.deepEqual(broken.snapshot().mealTemplates.templates, [])
})

test('en egen fødevare med egen enhed kan logges i enheden', async () => {
  const saved = []
  const contracts = { load: async () => [], loadCustomFoods: async () => [own],
    saveWithIdentity: async row => { saved.push(row); return { ok: true, id: 'row-1' } } }
  const c = createNutritionController({ enabled: true, athlete: { id: athleteId }, date, contracts, storage: storage(), foods: catalogue, currentDay: () => date })
  await c.load(); await settle()
  assert.equal(await c.logFood(0, 1, 1, 'intent-1'), true)
  assert.equal(saved[0].meal, 'Syntetisk proteinbar · 1 bar (50 g)')
  assert.equal(saved[0].kcal, 200)
})

test('en læsning der aldrig svarer holder ikke kostloggen i henter', async () => {
  const never = () => new Promise(() => {})
  const c = createNutritionController({ enabled: true, athlete: { id: athleteId }, date, storage: storage(), foods: catalogue,
    contracts: { load: async () => [], loadCustomFoods: never, loadMealTemplates: never } })
  assert.equal(await c.load(), true)
  assert.equal(c.snapshot().phase, 'ready')
  assert.deepEqual(c.snapshot().foods.map(f => f.name), catalogue.map(f => f.name))
  c.dispose()
})

test('valget i visningen bevares, når databasens kopi af en egen fødevare lander efter dagbogen', async () => {
  const { mountNutrition } = await import('./view.mjs')
  const { syntheticHost, flush } = await import('./synthetic-dom.mjs')
  let release
  const late = new Promise(resolve => { release = resolve })
  const parent = { ...own, mine: true }
  const c = createNutritionController({ enabled: true, athlete: { id: athleteId }, date, storage: storage(), foods: [parent, ...catalogue],
    contracts: { load: async () => [], loadCustomFoods: () => late } })
  const host = syntheticHost()
  const view = mountNutrition(host, c)
  await c.load(); await flush()
  release([own]); await settle(); await flush()
  assert.doesNotMatch(host.textContent, /Vælg en fødevare igen/)
  assert.match(host.textContent, /Syntetisk proteinbar · Egen/)
  view?.()
  c.dispose()
})
