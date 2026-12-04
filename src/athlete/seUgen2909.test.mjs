// Ordre 2909: "Se ugen" åbner Program på næste uge via et engangssignal; uden signal gælder den nuværende uge.
import test from 'node:test'
import assert from 'node:assert/strict'
import { installProgramReactLoader } from '../entropi2/program/blok/programReactLoader.mjs'
installProgramReactLoader()
const { seUgenIndeks, SE_UGEN_SIGNAL } = await import('./ProgramTab.jsx')

const lager = start => {
  const data = new Map(start ? [[SE_UGEN_SIGNAL, start]] : [])
  return { getItem: k => data.has(k) ? data.get(k) : null, removeItem: k => data.delete(k), has: k => data.has(k) }
}
const uger = [{ id: 'w1' }, { id: 'w2' }]

test('2909: signal sat giver næste uge og slettes', () => {
  const l = lager('w2')
  assert.equal(seUgenIndeks(uger, l), 1)
  assert.equal(l.has(SE_UGEN_SIGNAL), false)
  assert.equal(seUgenIndeks(uger, l), -1)
})

test('2909: intet signal giver nuværende uge (ingen ugeskift)', () => {
  assert.equal(seUgenIndeks(uger, lager(null)), -1)
  assert.equal(seUgenIndeks(uger, null), -1)
})

test('2909: signal for ukendt uge slettes og giver ingen skift', () => {
  const l = lager('findes-ikke')
  assert.equal(seUgenIndeks(uger, l), -1)
  assert.equal(l.has(SE_UGEN_SIGNAL), false)
})
