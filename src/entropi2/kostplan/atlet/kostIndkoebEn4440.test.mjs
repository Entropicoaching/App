// Ordre 4440 (Marc 18. dec.: kosten skal være til at stole på for atleten). Indkøbstallet står to steder: knappen
// "Indkøb (N varer)" på Kost og den færdige liste efter valget. Begge skal komme fra samme beregning, med og uden valg.
import test from 'node:test'
import assert from 'node:assert/strict'
import { FOODS } from '../foedevarer/index.mjs'
import { supportedFoodSnapshot } from '../sqlSnapshot.mjs'
import { indkoebKnapTekst } from './ApprovedPlanShopping.mjs'
import { sumApprovedShopping, shoppingWindow } from './approvedShoppingModel.mjs'
import { versionMedValg } from '../valg4423.mjs'
import { indkoebAfVaelg } from './vaelgModel4424.mjs'

const today = '2026-12-19'
const snap = name => supportedFoodSnapshot(FOODS.find(f => f.name === name))
const meal = (name, varer) => ({ name, portions: varer.map(([n, g]) => ({ grams: g, food: snap(n) })) })
const morgen = meal('Morgenmad', [['Skyr naturel', 250], ['Havregryn', 60]])
// Samme vare med to tilberedninger (to varegrundlag, ét navn) er to varer i summen, men én linje på skærmen.
const stegt = { grams: 40, food: { ...snap('Havregryn'), preparation: 'stegt' } }
morgen.portions.push(stegt)
const aften = [meal('Aftensmad', [['Laks fersk', 180], ['Ris kogt', 150], ['Brune ris kogte', 100], ['Broccoli', 150]]),
  meal('Aftensmad', [['Kyllingebryst', 180], ['Brune ris kogte', 100], ['Pasta kogt', 150], ['Fuldkornspasta kogt', 100], ['Gulerod', 100]])]
const dage = shoppingWindow(today).map((date, i) => ({ date, versionId: `v${i}`, meals: [morgen, aften[0]] }))
const alternativer = dage.flatMap(d => aften.map((m, k) => ({ version_id: d.versionId, dagtype: 0, maaltid_nr: 1, alternativ_nr: k, meal: m })))

// Knappens tal: Kost-forsiden summerer de samme dage som Indkøb-listen.
function knap(valg) {
  const uge = dage.map(d => versionMedValg({ id: d.versionId, meals: d.meals }, alternativer, valg).meals && ({ ...d, meals: versionMedValg({ id: d.versionId, meals: d.meals }, alternativer, valg).meals }))
  const evidence = uge.map((d, i) => ({ date: d.date, versionId: d.versionId, versionNumber: 1, effectiveFrom: d.date, meals: d.meals }))
  const result = sumApprovedShopping(today, dage.map(d => d.date), evidence)
  return indkoebKnapTekst({ complete: true, result })
}
const faerdig = valg => `Indkøb (${indkoebAfVaelg(dage, alternativer, valg).length} varer)`

test('4440: knappen og den færdige liste viser samme antal varer uden valg (første ret)', () => {
  assert.equal(faerdig([]), knap([]))
})

test('4440: knappen og den færdige liste viser samme antal varer med valg af anden ret', () => {
  const valg = dage.map(d => ({ version_id: d.versionId, maaltid_nr: 1, alternativ_nr: 1 }))
  assert.equal(faerdig(valg), knap(valg))
  assert.notEqual(faerdig(valg), faerdig([]), 'valget ændrer listen')
})
