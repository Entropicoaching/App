// Ordre 2825 (Marc 2. dec.): sæt, reps og RPE er de samme i Dagens pas og Program; planen er sandheden.
import test from 'node:test'
import assert from 'node:assert/strict'
import { kort, program } from './satRepsRpeDom2825.mjs'

const log = (id, n) => ({ exercise_id: id, set_number: n, weight: 100, reps_completed: 3, skipped: false })

test('topsæt og backoff: kortet viser hver rækkes egen ordination, Program viser samme rækker', async () => {
  const k = await kort()
  assert.match(k, /Top · Sæt 1\/4/)
  assert.match(k, /Plan: 1x3 @8 \+ 3x5 RPE 7/)
  const p = program()
  assert.match(p, /1 sæt · × 3 · @8/)
  assert.match(p, /3 sæt · × 5 · RPE 7/)
})

test('"@8" giver RPE 8 i begge visninger', async () => {
  assert.match(await kort(), /RPE 8 ▾/)
  assert.match(program(), /Top 1×LogSpring overRPE 8/)
})

test('Næste og forudfyldte reps følger planen, ikke sidste gang (12 reps sidst, plan 8-10)', async () => {
  const k = await kort([log('a', 1), log('b', 1), log('b', 2), log('b', 3)])
  assert.match(k, /Sidste gang50 kg × 12/)
  assert.match(k, /Næste: 8 reps @ 50 kg/)
  assert.match(k, /8-10 reps · RPE 7-8/)
  assert.match(program(), /3 sæt · × 8-10 · RPE 7-8/)
})

test('fri reps (frit) beholder sidste gangs tal som forudfyldning, interval gør ikke', async () => {
  const { forudfyldReps } = await import('./satRepsRpeDom2825.mjs')
  assert.equal(await forudfyldReps('frit'), '9')
  assert.equal(await forudfyldReps('8-10'), '8')
})
