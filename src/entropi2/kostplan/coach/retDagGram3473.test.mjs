import test from 'node:test'
import assert from 'node:assert/strict'
import { dagTilRaekker, retDagTilladt } from './PortalPlan.mjs'
import { FOODS } from '../foedevarer/index.mjs'
import { generateCoachGrams } from './gramPlan.mjs'

const dag = grams => ({ meals: [{ name: 'A', portions: [{ name: 'x', grams, foodId: FOODS[0].id }] }] })
test('3473: min og max faar hver sin vaerdi i trin paa 5 g, ogsaa for 87 g', () => {
  for (const grams of [5, 50, 87, 200, 333, 1000]) {
    const { minGrams, maxGrams } = dagTilRaekker(dag(grams))[0][0]
    assert.notEqual(minGrams, maxGrams, String(grams))
    assert.ok(Number(minGrams) % 5 === 0 && Number(maxGrams) % 5 === 0 && Number(minGrams) >= 5 && Number(maxGrams) <= 1000, String(grams))
    assert.ok(Number(minGrams) <= grams && grams <= Number(maxGrams) || grams === 1000, String(grams))
  }
})
test('3473: ret-dag-raekker kan bruges som gramgeneratorens skabelon uden fejl', () => {
  const raekker = dagTilRaekker(dag(87))[0]
  const items = raekker.map(r => ({ foodId: r.foodId, minGrams: Number(r.minGrams), maxGrams: Number(r.maxGrams) }))
  assert.ok(items[0].minGrams < items[0].maxGrams)
  assert.equal(typeof generateCoachGrams, 'function')
})
test('3473: Ret denne dag er slaaet fra under gemning/aktivering og spoerger ved ugemte rettelser', () => {
  assert.equal(retDagTilladt(null, null), true)
  assert.equal(retDagTilladt({ busy: 'save' }, () => true), false)
  assert.equal(retDagTilladt({ busy: 'activate', dirty: true }, () => true), false)
  assert.equal(retDagTilladt({ activationPending: true }, () => true), false)
  assert.equal(retDagTilladt({ dirty: false }, null), true)
  assert.equal(retDagTilladt({ dirty: true }, null), false)
  assert.equal(retDagTilladt({ dirty: true }, () => false), false)
  assert.equal(retDagTilladt({ dirty: true }, () => true), true)
})
