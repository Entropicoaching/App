// Ordre 3391 (fund 4 i 3370): kosthistorik og hyppige fødevarer skal regne fra dansk dato, også kl. 00:30.
// Før gav toISOString dagen før den lokale startdag mellem midnat og kl. 01 (02 om sommeren). Kun syntetiske data.
process.env.TZ = 'Europe/Copenhagen'
import { useTestRelease } from '../trin1TestProfile.mjs'
// eslint-disable-next-line react-hooks/rules-of-hooks
useTestRelease(0)
await import('../udgivelseTrin.mjs')
import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
register('./kostRev8.loader.mjs', import.meta.url)
const { lavKostHandlinger } = await import('./kostHandlinger.js')
const { reset, supabase } = await import('./kostRev8.fake.mjs')

const tilfaelde = [
  ['vintertid', '2026-12-08T23:30:00Z', '2026-11-11', '2026-11-09'],
  ['sommertid', '2026-06-14T22:30:00Z', '2026-05-18', '2026-05-16'],
]

for (const [tid, iso, historik, hyppige] of tilfaelde) {
  test(`kost kl. 00:30 dansk ${tid}: 28 og 30 dage regnes fra dagens dato`, async () => {
    reset()
    const gte = []
    const original = supabase.from
    supabase.from = table => {
      const query = original(table)
      query.gte = (column, value) => { gte.push([table, column, value]); return query }
      return query
    }
    mock.timers.enable({ apis: ['Date'], now: new Date(iso) })
    try {
      const f = lavKostHandlinger({
        athlete: { id: 'syntetisk' }, logs: [], historicalMealLogs: [], weightLogs: [], customFoods: [],
        kostDate: '2026-10-25', onReadError: () => () => {},
        setHistoricalMealLogs() {}, setFrequentFoods() {}, showFlash() {},
      })
      await f.fetchHistoricalMealLogs('syntetisk')
      await f.fetchFrequentFoods('syntetisk')
      assert.deepEqual(gte, [['meal_logs', 'date', historik], ['meal_logs', 'date', hyppige]])
    } finally {
      mock.timers.reset()
      supabase.from = original
    }
  })
}
