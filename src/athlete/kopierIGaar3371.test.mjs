import { useTestRelease } from '../trin1TestProfile.mjs'
// Ordre 3371 (F31): Kopier i går kopierer måltider, ikke dagskvitteringer. Kun syntetiske data.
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
const receipt = () => ({ meal: '[appData2-day-v1]["syntetisk"]', kcal: 0, protein: 0, carb: 0, fat: 0 })
function setup() {
  const flash = []
  const f = lavKostHandlinger({
    athlete: { id: 'syntetisk', kcal_target: 2000, protein_target: 100 },
    logs: [], historicalMealLogs: [], weightLogs: [], customFoods: [], kostDate: '2026-10-25',
    templateNameInput: '', onReadError: () => () => {},
    setLogs() {}, showFlash: (...x) => flash.push(x),
  })
  return { f, flash }
}

test('to måltider og en kvittering i går giver to nye rækker i dag', async () => {
  reset([row(), row({ meal: 'Æg' }), receipt()]); const { f } = setup()
  await f.copyYesterday()
  assert.equal(state.inserts.length, 1)
  assert.deepEqual(state.inserts[0].payload, [
    { ...row(), athlete_id: 'syntetisk', date: '2026-10-25' },
    { ...row({ meal: 'Æg' }), athlete_id: 'syntetisk', date: '2026-10-25' },
  ])
})

test('ingen rækker eller kun en kvittering giver ingen insert og ingen fejl', async () => {
  reset([]); const a = setup()
  await a.f.copyYesterday()
  reset([receipt()]); const b = setup()
  await b.f.copyYesterday()
  assert.equal(state.inserts.length, 0)
  assert.deepEqual([...a.flash, ...b.flash], [])
})
