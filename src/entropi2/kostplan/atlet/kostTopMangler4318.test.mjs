// 4318 (Marc 15. dec.: "det skal være iniativt"): det kompakte kort viser øverst, hvad der mangler i dag. Hvert tal ét sted. Kun syntetiske tal.
import test from 'node:test'
import assert from 'node:assert/strict'
import { kompaktMangler, statusLinje } from './kostIDagModel.mjs'

const snap = (kcal, protein, maal = { kcal: 3815, protein: 277 }) => ({ loaded: true, totals: { kcal, protein }, targets: maal, profileTargets: { kcal: 2600, protein: 160 } })

test('4318: efter et måltid står resten mod planens mål', () => {
  assert.equal(kompaktMangler(snap(1843, 140)), 'Mangler 1.972 kcal og 137 g protein')
})

test('4318: intet tal står både i overskriften og i mangler-linjen', () => {
  // Intet spist: resten er målet, som allerede står i overskriften.
  assert.equal(kompaktMangler(snap(0, 0)), null)
  // Resten er lig det spiste (36 af 72): protein gentages ikke; kcal står.
  const s = snap(478, 36, { kcal: 990, protein: 72 })
  assert.equal(kompaktMangler(s), 'Mangler 512 kcal')
  const overskrift = statusLinje(s).match(/\d[\d.]*/g)
  for (const n of kompaktMangler(s).match(/\d[\d.]*/g)) assert.ok(!overskrift.includes(n), n)
})

test('4318: er dagen nået, ingen linje; uden tal ingen linje', () => {
  assert.equal(kompaktMangler(snap(3815, 280)), null)
  assert.equal(kompaktMangler(snap(3900, 200)), 'Mangler 77 g protein')
  assert.equal(kompaktMangler({ loaded: false }), null)
  assert.equal(kompaktMangler({ loaded: true, totals: null }), null)
})

test('4318: ventende måltider tælles med som i overskriften', () => {
  assert.equal(kompaktMangler(snap(1000, 100), [{ values: { kcal: 500, protein: 40 } }]), 'Mangler 2.315 kcal og 137 g protein')
})
