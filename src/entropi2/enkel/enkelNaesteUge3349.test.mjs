import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ProgramEnkel from './ProgramEnkel.mjs'
import { SE_UGEN_SIGNAL, naesteUgeFraSignal, brugSignal, ugeDatoer } from './naesteUge3349.mjs'

// Ordre 3349: "Se ugen" fra Hjem viser næste uge i enkel Program; signalet fjernes, når det er brugt.
const ID = 'synthetic-athlete'
const pas = (id, titel) => ({ id, title: titel, exercises: [{ id: `${id}-e`, name: 'Syntetisk øvelse', sets: 2, reps: '5' }] })
const denne = { id: 'synthetic-w1', start_date: '2026-11-30', sessions: [pas('s1', 'Denne ugens pas')] }
const naeste = { id: 'synthetic-w2', start_date: '2026-12-07', sessions: [pas('s2', 'Næste ugens pas')] }
const lager = (signal) => {
  const data = { [`entropi_enkel_visning:${ID}`]: '1', ...(signal ? { [SE_UGEN_SIGNAL]: signal } : {}) }
  return { data, getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = String(v) }, removeItem: k => { delete data[k] } }
}
const Fuld = () => h('div', { 'data-fuld': '' })
const render = (storage, extra = {}) => renderToStaticMarkup(h(ProgramEnkel, { Fuld, storage, sessionStorage: storage,
  props: { athlete: { id: ID }, currentWeek: denne, allWeeks: [denne, naeste], exerciseLogs: [], logSet: async () => {},
    getNow: () => new Date('2026-12-03T09:00:00+01:00'), ...extra } }))

test('signal giver næste uge med datoer og vej tilbage', () => {
  const html = render(lager(naeste.id))
  assert.match(html, /Næste ugens pas/)
  assert.doesNotMatch(html, /Denne ugens pas/)
  assert.match(html, /Næste uge: 7\. dec 2026 til 13\. dec 2026/)
  assert.match(html, /data-enkel-tilbage-uge[^>]*>Tilbage til denne uge</)
})

test('signal fjernes, når det er brugt', () => {
  const l = lager(naeste.id)
  assert.equal(naesteUgeFraSignal([denne, naeste], denne, l)?.id, naeste.id)
  brugSignal(l)
  assert.equal(l.getItem(SE_UGEN_SIGNAL), null)
  assert.equal(naesteUgeFraSignal([denne, naeste], denne, l), null)
})

test('uden signal vises denne uge', () => {
  const html = render(lager(null))
  assert.match(html, /Denne ugens pas/)
  assert.doesNotMatch(html, /data-enkel-naeste-uge|Næste ugens pas/)
})

test('signal uden næste uge, eller til den aktive uge, giver denne uge uden fejl', () => {
  assert.match(render(lager('findes-ikke')), /Denne ugens pas/)
  assert.match(render(lager(denne.id)), /Denne ugens pas/)
  assert.match(render(lager(naeste.id), { allWeeks: null }), /Denne ugens pas/)
  assert.match(render(lager(naeste.id), { allWeeks: [denne] }), /Denne ugens pas/)
  assert.equal(ugeDatoer({}), '')
})

test('ødelagt sessionlager giver denne uge', () => {
  const l = lager(naeste.id)
  const dod = { getItem: () => { throw new Error('x') }, setItem() {}, removeItem() {} }
  const html = renderToStaticMarkup(h(ProgramEnkel, { Fuld, storage: l, sessionStorage: dod,
    props: { athlete: { id: ID }, currentWeek: denne, allWeeks: [denne, naeste], exerciseLogs: [], logSet: async () => {}, getNow: () => new Date('2026-12-03T09:00:00+01:00') } }))
  assert.match(html, /Denne ugens pas/)
})
