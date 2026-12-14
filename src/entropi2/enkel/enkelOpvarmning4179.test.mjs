import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import '../session/opvarmning/opvarmningBlok.mjs'
import ProgramEnkel from './ProgramEnkel.mjs'
import { planlagteSaet } from './enkelPas.mjs'

// Ordre 4179 (Marc 13. dec.: "bladre igennem for at komme til top set"): Program i enkel visning viser coachens
// opvarmning som én blok "Opvarmning" øverst i passet, uden "Opvarmning:" foran navnene, og den tæller ikke i "Pas lavet".
const ID = 'synthetic-athlete'
const exercises = [
  { id: 'synthetic-w1', name: 'Opvarmning: Goblet squat', sets: 2, reps: '8' },
  { id: 'synthetic-w2', name: 'Opvarmning: Hoftebøjer stræk', sets: 1, reps: '30 s' },
  { id: 'synthetic-e1', name: 'Knæbøj', sets: 3, reps: '5' },
  { id: 'synthetic-e2', name: 'Bænkpres', sets: 3, reps: '6' },
]
const week = { id: 'synthetic-w', sessions: [{ id: 'synthetic-s', title: 'Syntetisk pas', exercises }] }
const storage = { getItem: k => (k === `entropi_enkel_visning:${ID}` ? '1' : null), setItem() {}, removeItem() {} }
const Fuld = p => h('div', { 'data-fuld': '', 'data-antal': p.currentWeek.sessions[0].exercises.length })
const now = new Date('2026-12-02T09:00:00+01:00')
const render = (extra = {}) => renderToStaticMarkup(h(ProgramEnkel, { Fuld, storage, sessionStorage: storage,
  props: { athlete: { id: ID }, currentWeek: week, allWeeks: [week], exerciseLogs: [], logSet: async () => {}, getNow: () => now, ...extra } }))

test('opvarmningen står som én blok øverst i passet, navne uden "Opvarmning:"', () => {
  const html = render()
  const blok = html.indexOf('data-enkel-opvarmning')
  assert.ok(blok > 0, 'blokken findes')
  assert.equal(html.split('data-enkel-opvarmning=').length - 1, 1, 'kun én blok')
  assert.ok(blok < html.indexOf('Knæbøj'), 'blokken står før første arbejdsøvelse')
  assert.match(html, /Goblet squat/)
  assert.match(html, /Hoftebøjer stræk/)
  assert.doesNotMatch(html, /Opvarmning:/)
})

test('arbejdsøvelserne står i passets liste; opvarmningen står ikke dér', () => {
  const html = render()
  const liste = html.slice(html.indexOf('data-enkel-pas-liste'))
  assert.match(liste, /Knæbøj/)
  assert.match(liste, /Bænkpres/)
  assert.doesNotMatch(liste, /Goblet squat/)
})

test('"Pas lavet" gemmer kun arbejdssæt, ikke opvarmning', () => {
  const opv = globalThis.__entropiOpvarmning4168
  const { currentWeek } = opv.withWarmupBlocks({ enabled: true, allWeeks: [week], currentWeek: week })
  const saet = planlagteSaet(currentWeek.sessions[0], [], () => null)
  assert.equal(saet.length, 6)
  assert.ok(saet.every(s => !String(s.exerciseId ?? s.exercise_id ?? '').startsWith('synthetic-w')))
})

test('uden hjælperen er alt som før', () => {
  const gemt = globalThis.__entropiOpvarmning4168
  delete globalThis.__entropiOpvarmning4168
  try {
    const html = render()
    assert.doesNotMatch(html, /data-enkel-opvarmning/)
    assert.match(html, /Opvarmning: Goblet squat/)
  } finally { globalThis.__entropiOpvarmning4168 = gemt }
})

test('kun opvarmning i passet: vises som i dag', () => {
  const kun = { id: 'synthetic-k', sessions: [{ id: 'synthetic-ks', title: 'Kun opvarmning', exercises: exercises.slice(0, 2) }] }
  const html = render({ currentWeek: kun, allWeeks: [kun] })
  assert.doesNotMatch(html, /data-enkel-opvarmning/)
  assert.match(html, /Opvarmning: Goblet squat/)
})

test('Ret åbner den fulde visning med samme program som før', () => {
  const ret = { getItem: () => null, setItem() {}, removeItem() {} }
  const html = renderToStaticMarkup(h(ProgramEnkel, { Fuld, storage: { ...storage, getItem: k => (k === `entropi_enkel_visning:${ID}` ? '1' : null) },
    sessionStorage: { ...ret, getItem: k => (k === 'entropi-enkel-ret-3190' ? 'synthetic-s' : null) },
    props: { athlete: { id: ID }, currentWeek: week, allWeeks: [week], exerciseLogs: [], logSet: async () => {}, getNow: () => now } }))
  assert.match(html, /data-enkel-ret-visning/)
  assert.match(html, /data-antal="4"/)
})
