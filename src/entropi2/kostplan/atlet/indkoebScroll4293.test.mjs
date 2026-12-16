// 4293 (Marc 15. dec.: "over 10 sek at scrolle"): samme vare står som én linje med samlet mængde i sin afdeling.
import test from 'node:test'
import assert from 'node:assert/strict'
import { lineBought, rowTekst, shoppingLines } from './shoppingGroups.mjs'

const vare = (key, name, grams, preparation = 'unspecified') => ({ key, names: [name], grams, preparation })

test('samme vare fra flere måltider og dage er én linje; kogt ris lægges sammen i tørvægt', () => {
  const items = [vare('a', 'Havregryn', '90'), vare('b', 'Mælk', '250'), vare('c', 'Havregryn', '90.5'), vare('d', 'Ris kogt', '300'),
    vare('e', 'Ris kogt', '260'), vare('f', 'Mælk', '200'), vare('g', 'Mælk', '100', 'kogt')]
  const grupper = shoppingLines(items), linjer = grupper.flatMap(g => g.lines)
  assert.deepEqual(grupper.map(g => g.afdeling), ['Mejeri', 'Kolonial'])
  assert.deepEqual(linjer.map(rowTekst), ['Mælk: 450 g.', 'Mælk: 100 g. Tilberedning: kogt.', 'Havregryn: 180,5 g.', 'Ris (tør): 200 g.'])
  assert.deepEqual(linjer.map(l => l.indexes), [[1, 5], [6], [0, 2], [3, 4]])
})

test('en linje er købt, først når alle varer bag den er købt', () => {
  const [linje] = shoppingLines([vare('a', 'Havregryn', '90'), vare('b', 'Havregryn', '90')]).flatMap(g => g.lines)
  assert.equal(lineBought(linje, [0]), false)
  assert.equal(lineBought(linje, [0, 1]), true)
})
