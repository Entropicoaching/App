import test from 'node:test'
import assert from 'node:assert/strict'
import { AFDELINGER, afdelingFor, groupShopping, rowTekst, toerVisning } from './shoppingGroups.mjs'
import { danskDato } from './approvedShoppingModel.mjs'

// Opdigtede varer. Omregningen er skillens: kogt gram divideret med 2,8 (ris), 2,4 (pasta), 2,7 (bulgur), 2,3 (couscous).
const vare = (name, grams, preparation = 'unspecified') => ({ key: name + grams, foodId: 'synthetic:' + name, names: [name], preparation, source: { citation: 'Syntetisk', verification: 'Syntetisk' }, grams: String(grams) })

test('kogte varer vises som tørvægt efter skillens faktorer', () => {
  assert.deepEqual(toerVisning(vare('Ris kogt', 920)), { navn: 'Ris (tør)', gram: 329, toer: true })
  assert.equal(toerVisning(vare('Pasta kogt', 240)).gram, 100)
  assert.equal(toerVisning(vare('Bulgur kogt', 270)).gram, 100)
  assert.equal(toerVisning(vare('Couscous kogt', 230)).gram, 100)
  assert.equal(toerVisning(vare('Brune ris kogte', 280)).gram, 100)
  assert.equal(rowTekst({ item: vare('Ris kogt', 920), visning: toerVisning(vare('Ris kogt', 920)) }), 'Ris (tør): 329 g.')
})

test('varer uden omregning vises uændret, også kartofler og tørre varer', () => {
  for (const v of [vare('Kartofler kogte', 600), vare('Ris tør', 200), vare('Linser kogte', 300), vare('Kyllingebryst', 450)]) {
    const visning = toerVisning(v)
    assert.equal(visning.toer, false); assert.equal(visning.gram, Number(v.grams))
  }
  assert.equal(rowTekst({ item: vare('Kyllingebryst', 450), visning: toerVisning(vare('Kyllingebryst', 450)) }), 'Kyllingebryst: 450 g.')
})

test('afdelinger følger skillens rækkefølge og hver vare får én afdeling', () => {
  assert.deepEqual(AFDELINGER.slice(0, 3), ['Frugt og grønt', 'Brød', 'Mejeri'])
  const kendte = { 'Banan': 'Frugt og grønt', 'Rugbrød': 'Brød', 'Skyr naturel': 'Mejeri', 'Kyllingebryst': 'Kød og fisk', 'Hummus': 'Køl',
    'Spinat frost': 'Frost', 'Ris kogt': 'Kolonial', 'Kokosmælk': 'Kolonial', 'Æg helt': 'Mejeri', 'Hakket spinat frost 450 g': 'Frost', 'Ukendt ting': 'Øvrige' }
  for (const [navn, afdeling] of Object.entries(kendte)) assert.equal(afdelingFor(navn), afdeling, navn)
})

test('gruppering bevarer varens plads i listen og taber ingen varer', () => {
  const items = [vare('Ris kogt', 920), vare('Banan', 360), vare('Skyr naturel', 500), vare('Kyllingebryst', 450), vare('Æble', 300)]
  const grupper = groupShopping(items)
  assert.deepEqual(grupper.map(g => g.afdeling), ['Frugt og grønt', 'Mejeri', 'Kød og fisk', 'Kolonial'])
  const pladser = grupper.flatMap(g => g.rows.map(r => r.index)).sort()
  assert.deepEqual(pladser, [0, 1, 2, 3, 4])
  for (const g of grupper) for (const r of g.rows) assert.equal(r.item, items[r.index])
})

test('datoliste uden dobbelt punktum', () => {
  const tekst = ['2026-12-14', '2026-12-15'].map(danskDato).join(', ').replace(/[.]$/, '')
  assert.equal(`Valgte dage: ${tekst}.`, 'Valgte dage: mandag 14. dec., tirsdag 15. dec.')
})
