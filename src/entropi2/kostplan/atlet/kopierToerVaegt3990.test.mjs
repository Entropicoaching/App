import test from 'node:test'
import assert from 'node:assert/strict'
import { formatCompactShopping } from './compactShoppingText.mjs'
import { formatApprovedShopping, freezeShopping } from './approvedShoppingModel.mjs'
import { groupShopping, rowTekst } from './shoppingGroups.mjs'

const source = { citation: 'Opdigtet', verification: 'prøve' }
const item = (foodId, name, grams, preparation) => ({ key: foodId, foodId, names: [name], preparation, source, grams })
const result = freezeShopping({
  complete: true, dates: ['2026-12-14'],
  days: [{ date: '2026-12-14', versionId: 'v1', versionNumber: 1, effectiveFrom: '2026-12-01', mealNames: ['Aftensmad'] }],
  items: [item('f1', 'Ris kogt', 920, 'kogt'), item('f2', 'Pasta kogt', 745, 'kogt'), item('f3', 'Æg', 120, 'rå')],
})

test('Kopiér og kort liste giver samme tørvægt som skærmmodellen', () => {
  const rows = groupShopping(result.items).flatMap(g => g.rows)
  const toer = rows.filter(r => r.visning.toer)
  assert.equal(toer.length, 2)
  const kort = formatCompactShopping(result), fuld = formatApprovedShopping(result)
  for (const row of toer) {
    assert.ok(kort.includes(rowTekst(row)), rowTekst(row))
    assert.ok(fuld.includes(rowTekst(row)), rowTekst(row))
  }
  assert.ok(kort.includes('Ris (tør): 329 g.'))
  for (const text of [kort, fuld]) assert.ok(!/kogt/i.test(text.replace(/Tilberedning[^.]*\./g, '')) && !text.includes('920 g') && !text.includes('745 g'))
  assert.ok(kort.includes('Æg: 120 g.'))
})
