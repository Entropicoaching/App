// Ordre 4099: fælles indkøbsliste. To prøvebrugeres uger lægges sammen og regnes i hele pakninger
// med husstandens bygIndkoeb; samme vare står én gang. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { samletIndkoeb, samletIndkoebTekst } from './faellesIndkoeb.mjs'
import { FOODS } from '../foedevarer/index.mjs'

const skyr = FOODS.find(f => f.name === 'Skyr naturel')
const vare = (food, grams) => ({ key: JSON.stringify([food.id]), foodId: food.id, names: [food.name], grams: String(grams) })
const egen = (navn, grams) => ({ key: navn, foodId: 'egen:' + navn, names: [navn], grams: String(grams) })
const medlem = (navn, items, dates = ['2026-12-14', '2026-12-15']) => ({ athleteId: navn, navn, result: { complete: true, dates, items } })

test('to personer: samme vare lægges sammen før pakningerne regnes', () => {
  assert.ok(skyr, 'kataloget har Skyr naturel')
  // 600 g + 600 g = 1200 g skyr = 2 pakker á 1 kg (hver for sig ville det være 1 + 1, men summen afgør).
  const liste = samletIndkoeb([medlem('Prøvebruger A', [vare(skyr, 600)]), medlem('Prøvebruger B', [vare(skyr, '600.0')])])
  const skyrRaekke = liste.pakninger.filter(r => r.key === 'Skyr naturel')
  assert.equal(skyrRaekke.length, 1)
  assert.equal(skyrRaekke[0].antal, 2)
  assert.equal(skyrRaekke[0].enhed, 'pk')
  assert.equal(skyrRaekke[0].behovGram, 1200)
  assert.deepEqual(skyrRaekke[0].hvem, ['Prøvebruger A', 'Prøvebruger B'])
  assert.equal(skyrRaekke[0].afdeling, 'Mejeri')
  // 300 g + 300 g er én pakke, ikke to.
  const lille = samletIndkoeb([medlem('A', [vare(skyr, 300)]), medlem('B', [vare(skyr, 300)])])
  assert.equal(lille.pakninger[0].antal, 1)
})

test('varer uden kendt pakning står i gram, lagt sammen, under afdelingen', () => {
  const liste = samletIndkoeb([medlem('A', [egen('Syntetisk ret', 250)]), medlem('B', [egen('Syntetisk ret', 125.5)])])
  assert.equal(liste.pakninger.length, 0)
  assert.deepEqual(liste.gram, [{ key: 'Syntetisk ret', tekst: 'Syntetisk ret', gram: 375.5, afdeling: 'Øvrige', hvem: ['A', 'B'] }])
  const tekst = samletIndkoebTekst(liste)
  assert.match(tekst, /Øvrige\n {2}Syntetisk ret: 376 g \(A, B\)/)
})

test('teksten grupperer efter afdeling og nævner dagene pr. person', () => {
  const liste = samletIndkoeb([medlem('A', [vare(skyr, 600), egen('Syntetisk ret', 100)], ['2026-12-14']), medlem('B', [vare(skyr, 600)], ['2026-12-15', '2026-12-16'])])
  const tekst = samletIndkoebTekst(liste)
  assert.match(tekst, /^Fælles indkøbsliste/)
  assert.match(tekst, /A: 14\.12\./)
  assert.match(tekst, /B: 15\.12\. til 16\.12\./)
  assert.match(tekst, /Mejeri\n {2}2 pk Skyr naturel 1 kg \(planen bruger 1200 g\) \(A, B\)/)
  assert.ok(tekst.indexOf('Mejeri') < tekst.indexOf('Øvrige'))
})

test('ingen medlemmer med plan giver tom liste; ugyldigt input afvises', () => {
  assert.deepEqual(samletIndkoeb([]), { personer: [], pakninger: [], gram: [] })
  assert.throws(() => samletIndkoeb([medlem('A', [egen('Syntetisk ret', 'x')])]), TypeError)
  assert.throws(() => samletIndkoeb(null), TypeError)
})
