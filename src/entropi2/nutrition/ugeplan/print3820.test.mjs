import test from 'node:test'
import assert from 'node:assert/strict'
import { shoppingPrintItems } from './Ugeplan.mjs'
import { indkoebIdag } from '../../Entropi2Kost.mjs'

test('3820: printet skelner raa og kogt af samme vare', () => {
  const shopping = { items: [
    { name: 'Kylling', netPurchase: 200, unit: 'g', preparation: 'raa' },
    { name: 'Kylling', netPurchase: 300, unit: 'g', preparation: 'kogt' },
    { name: 'Ris', netPurchase: 0, unit: 'g', preparation: 'toer' },
    { name: 'Havre', netPurchase: 50, unit: 'g', preparation: null }] }
  assert.deepEqual(shoppingPrintItems(shopping).map(i => i.text), ['Kylling: 200 g, raa', 'Kylling: 300 g, kogt', 'Havre: 50 g'])
})

test('3820: indkoebsvinduet starter i dag, ikke paa den viste kostdato', () => {
  assert.equal(indkoebIdag({ currentDay: () => '2026-12-10', date: '2026-12-01' }), '2026-12-10')
  assert.equal(indkoebIdag({ date: '2026-12-01' }), '2026-12-01')
  assert.equal(indkoebIdag({ currentDay: () => { throw new Error('x') }, date: '2026-12-01' }), '2026-12-01')
})
