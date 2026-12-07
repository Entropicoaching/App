import { useTestRelease } from '../trin1TestProfile.mjs'
// Ordre 3183 (fund F2 og F3 i 3181): den gamle kostfane (kun når Entropi 2 er slået fra) indsatte måltider uden
// vagt mod dobbelttryk, og egne fødevarer tjekkede ikke fejlen. Kun syntetiske data.
// eslint-disable-next-line react-hooks/rules-of-hooks
useTestRelease(0)
await import('../udgivelseTrin.mjs')
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
register('./kostRev8.loader.mjs', import.meta.url)
const { lavKostHandlinger } = await import('./kostHandlinger.js')
const { reset, state } = await import('./kostRev8.fake.mjs')

const row = (extra = {}) => ({ meal: 'Grød', kcal: 123, protein: 5, carb: 20, fat: 2, ...extra })
function setup(extra = {}) {
  const seen = { flash: [], custom: [], selected: [], fetched: 0 }
  const context = {
    athlete: { id: 'syntetisk', kcal_target: 2000, protein_target: 100 },
    logs: [], historicalMealLogs: [], weightLogs: [], customFoods: [], kostDate: '2026-10-25',
    templateNameInput: '', onReadError: () => () => {},
    setSearchQuery() {}, setSelectedFood: x => seen.selected.push(x), setSearchResults() {},
    setMealTemplates() {}, setShowTemplates() {}, setShowSaveTemplate() {}, setTemplateNameInput() {},
    setLogs() {}, showFlash: (...x) => seen.flash.push(x),
    setCustomFoods: fn => seen.custom.push(typeof fn === 'function' ? fn([]) : fn), setShowCreateFood() {}, setCreateFood() {},
    shareFood: false, createFood: { name: 'Syntetisk havregryn', kcal100: '370', protein100: '13', carb100: '60', fat100: '7', unit_label: '', unit_grams: '' },
    ...extra,
  }
  return { seen, f: lavKostHandlinger(context) }
}

test('F2: to hurtige tryk på samme hyppige måltid giver én insert; et andet måltid går igennem', async () => {
  reset(); const { f } = setup()
  await Promise.all([f.quickLogFood(row()), f.quickLogFood(row())])
  assert.equal(state.inserts.length, 1)
  await Promise.all([f.quickLogFood(row({ meal: 'Æg' })), f.quickLogFood(row({ meal: 'Æg' }))])
  assert.equal(state.inserts.length, 2)
  await f.quickLogFood(row())
  assert.equal(state.inserts.length, 3, 'nøglen frigives, når skrivningen er afgjort')
})

test('F2: skabelon og Kopier i går er også vagtet', async () => {
  reset([row()]); const { f } = setup()
  await Promise.all([f.logTemplate({ id: 7, items: [row()] }), f.logTemplate({ id: 7, items: [row()] })])
  assert.equal(state.inserts.length, 1)
  reset([row()]); const g = setup().f
  await Promise.all([g.copyYesterday(), g.copyYesterday()])
  assert.equal(state.inserts.length, 1)
  assert.deepEqual(state.inserts[0].payload, [{ ...row(), athlete_id: 'syntetisk', date: '2026-10-25' }])
})

test('F3: fejlet oprettelse af egen fødevare viser fejl og ændrer intet', async () => {
  reset([], { code: '42501', message: 'RLS' }); const { f, seen } = setup()
  await f.saveCustomFood()
  assert.equal(state.inserts.length, 1)
  assert.deepEqual(seen.custom, [])
  assert.deepEqual(seen.selected, [])
  assert.match(seen.flash.at(-1)[0], /ikke oprettet/)
  assert.equal(seen.flash.at(-1)[1], 'error')
})

test('F3: tomt svar uden fejl behandles også som ikke oprettet', async () => {
  reset(null); const { f, seen } = setup()
  await f.saveCustomFood()
  assert.deepEqual(seen.custom, [])
  assert.match(seen.flash.at(-1)[0], /ikke oprettet/)
})
