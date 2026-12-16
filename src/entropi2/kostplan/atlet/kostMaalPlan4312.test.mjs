// 4312 (4308 KONTROL småfund): planen har 277 g protein, profilen 160 g. Kost i dag viste "af 160 g protein" og regnede "mangler" mod 277 g.
import test from 'node:test'
import assert from 'node:assert/strict'
import { statusLinje, manglerLinje, dagensMaal } from './kostIDagModel.mjs'

const snap = (protein, plan, profil) => ({ loaded: true, totals: { kcal: 0, protein },
  targets: { kcal: 3815, protein: plan }, profileTargets: { kcal: 2600, protein: profil } })

test('4312: en aktiv plan langt fra profilen er målet i overskriften', () => {
  assert.equal(statusLinje(snap(100, 277, 160)), 'I dag 0 af 3.815 kcal · 100 af 277 g protein')
})
test('4312: mangler-linjen regner mod samme mål som overskriften', () => {
  assert.equal(manglerLinje(snap(100, 277, 160)), '3.815 kcal og 177 g protein mangler.')
  assert.equal(manglerLinje(snap(100, 156, 160)), '3.815 kcal og 60 g protein mangler.')
})
test('4312: inden for 5 % vises coachens mål som før (3854, 4251); uden plan profilens', () => {
  assert.deepEqual(dagensMaal(snap(0, 156, 160)), { kcal: 3815, protein: 160 })
  assert.deepEqual(dagensMaal(snap(0, 168, 160)), { kcal: 3815, protein: 160 })
  assert.deepEqual(dagensMaal(snap(0, 169, 160)), { kcal: 3815, protein: 169 })
  assert.deepEqual(dagensMaal({ targets: { kcal: 0, protein: 0 }, profileTargets: { kcal: 2600, protein: 160 } }), { kcal: 2600, protein: 160 })
})
