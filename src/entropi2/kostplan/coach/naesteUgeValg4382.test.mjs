// 4382: "Generér næste uge" vælger mandagen efter i dag, og kun når den viste uge er sendt og slutter før den mandag.
import test from 'node:test'
import assert from 'node:assert/strict'
import { naesteUgeValg, NAESTE_UGE } from './naesteUgeModel.mjs'
import { foersteUgeInput, FOERSTE_UGE } from './foersteUgeModel.mjs'

const sendt = { state: 'ready', status: 'sendt', start: '2026-12-14', end: '2026-12-20' }

test('torsdag efter en sendt uge: næste uge er mandag 21. til søndag 27. dec.', () => {
  assert.deepEqual(naesteUgeValg(sendt, '2026-12-17'), { start: '2026-12-21', end: '2026-12-27' })
  assert.deepEqual(naesteUgeValg(sendt, '2026-12-20'), { start: '2026-12-21', end: '2026-12-27' })
})

test('mandag i den sendte uge: næste mandag er stadig 21. dec. (aldrig i dag)', () => {
  assert.deepEqual(naesteUgeValg(sendt, '2026-12-14'), { start: '2026-12-21', end: '2026-12-27' })
})

test('ingen knap for udkast, ændret uge, tom uge eller en sendt uge, der dækker næste mandag', () => {
  assert.equal(naesteUgeValg({ ...sendt, status: 'udkast' }, '2026-12-17'), null)
  assert.equal(naesteUgeValg({ ...sendt, status: 'aendret' }, '2026-12-17'), null)
  assert.equal(naesteUgeValg({ state: 'empty' }, '2026-12-17'), null)
  assert.equal(naesteUgeValg({ ...sendt, start: '2026-12-21', end: '2026-12-27' }, '2026-12-17'), null)
  assert.equal(naesteUgeValg(null, '2026-12-17'), null)
  assert.equal(naesteUgeValg(sendt, 'ikke en dato'), null)
})

test('regnemodellens input: start næste mandag, samme mål som atleten, egen begrundelse', () => {
  const athlete = { id: '00000000-0000-4000-8000-000000000001', kcal_target: 990, protein_target: 72, goal: 'vedligehold' }
  const praefRow = { kan_lide: [], ikke_lide: [], allergier: [], allergi_ord: [], budget_uge: 800, tid_pr_dag: 45, maaltider: 4 }
  const { ind, dates } = foersteUgeInput({ athlete, praefRow, today: '2026-12-17', start: '2026-12-21', begrundelse: NAESTE_UGE })
  assert.equal(dates[0], '2026-12-21'); assert.equal(dates[6], '2026-12-27')
  assert.deepEqual(ind.targets, { kcal: 990, protein: 72, as_of: '2026-12-17' })
  assert.ok(ind.rationale.startsWith(NAESTE_UGE))
  // Første uge er uændret uden begrundelse.
  assert.ok(foersteUgeInput({ athlete, praefRow, today: '2026-12-17' }).ind.rationale.startsWith(FOERSTE_UGE))
})
