// 4251 (Marc 15. dec.: "det skal være iniativt"): protein står som "72 af 160 g protein" uden løse tal, og Næste måltid nævner retten.
import test from 'node:test'
import assert from 'node:assert/strict'
import { statusLinje, naesteKnapTekst } from './kostIDagModel.mjs'

const snap = (protein, plan, profil) => ({ loaded: true, totals: { kcal: 0, protein },
  targets: { kcal: 2600, protein: plan }, profileTargets: { kcal: 2600, protein: profil } })

test('4251: protein er "spist af mål" i én form, også når planens tal afviger fra coachens mål', () => {
  assert.equal(statusLinje(snap(72, 156, 160)), 'I dag 0 af 2.600 kcal · 72 af 160 g protein')
  assert.doesNotMatch(statusLinje(snap(0, 72, 160)), /mål|\(/)
})
test('4251: uden coachmål bruges planens protein som mål', () => {
  assert.equal(statusLinje(snap(10, 150, null)), 'I dag 0 af 2.600 kcal · 10 af 150 g protein')
})
test('4251: Næste-knappen nævner retten; en ren typebetegnelse uden varer giver ingen knap', () => {
  assert.equal(naesteKnapTekst({ name: 'Kylling med ris', foods: [] }), 'Næste: Kylling med ris')
  assert.equal(naesteKnapTekst({ name: 'Aftensmad', foods: [{ name: 'Kylling' }, { name: 'Ris' }] }), 'Næste: Kylling og Ris')
  assert.equal(naesteKnapTekst({ name: 'Aftensmad', foods: [] }), null)
  assert.equal(naesteKnapTekst(null), null)
})
