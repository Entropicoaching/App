import test from 'node:test'
import assert from 'node:assert/strict'
import { dagTilRaekker } from './PortalPlan.mjs'
import { openPortalPlan } from './portalModel.mjs'
import { memoryStorage } from './portal.fixture.mjs'
import { selection } from '../generator/days.fixture.mjs'

const date = '2026-11-05'
const athlete = { id: 'synthetic-adult', age: 30, bodyweight: 80, goal: 'maintain', kcal_target: 9999, protein_target: 999 }
const del = (name, grams) => ({ name, grams, foodId: selection(name).foodId })

// 3605: "Ret denne dag" paa en sendt dag med gram uden for 5 g-trin maa ikke give generatorens generelle fejl.
test('3605: sendt dag med gram uden for 5 g-trin kan genereres i gramgeneratoren', () => {
  const raekker = dagTilRaekker({ meals: [
    { name: 'A', portions: [del('Ris kogt', 87), del('Kyllingebryst', 2)] },
    { name: 'B', portions: [del('Ris kogt', 1003)] }] })
  assert.ok(raekker)
  assert.deepEqual(raekker[0].map(i => [i.grams, i.minGrams, i.maxGrams]), [['87', '85', '90'], ['2', '5', '5']])
  assert.deepEqual(raekker[1].map(i => [i.minGrams, i.maxGrams]), [['1000', '1000']])
  const { controller } = openPortalPlan({ enabled: true, coachId: 'synthetic-coach', athlete, date, storage: () => memoryStorage() })
  assert.equal(controller.snapshot().gramGenerator, true)
  const template = raekker.slice(0, 2).map((items, i) => ({ id: `meal-${i}`, name: ['Morgenmad', 'Frokost'][i], items }))
  assert.equal(controller.generate(template), true)
  assert.equal(controller.snapshot().error, null)
  const grams = controller.snapshot().meals[0].items.map(item => item.grams)
  assert.ok(grams[0] >= 85 && grams[0] <= 90, String(grams[0]))
})

test('3605: gram i 5 g-trin forbliver laast som foer', () => {
  const raekker = dagTilRaekker({ meals: [{ name: 'A', portions: [del('Ris kogt', 200)] }] })
  assert.deepEqual(raekker[0].map(i => [i.grams, i.minGrams, i.maxGrams]), [['200', '200', '200']])
})
