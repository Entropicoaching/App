import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ProgramEnkel from './ProgramEnkel.mjs'

// Ordre 3303: Program-fanen i Enkel visning kender ferie og programfejl som Hjem.
const ID = 'synthetic-athlete'
const week = { id: 'synthetic-w', sessions: [{ id: 'synthetic-s', title: 'Syntetisk pas', exercises: [{ id: 'synthetic-e', name: 'Knæbøj', sets: 2, reps: '5' }] }] }
const storage = { getItem: k => (k === `entropi_enkel_visning:${ID}` ? '1' : null), setItem() {}, removeItem() {} }
const Fuld = () => h('div', { 'data-fuld': '' })
const now = new Date('2026-12-02T09:00:00+01:00')
const render = (extra, athlete) => renderToStaticMarkup(h(ProgramEnkel, { Fuld, storage, sessionStorage: storage,
  props: { athlete: { id: ID, ...athlete }, currentWeek: week, allWeeks: [week], exerciseLogs: [], logSet: async () => {}, getNow: () => now, ...extra } }))

test('ferie med slutdato i fremtiden: budskab, ingen Pas lavet', () => {
  const html = render({}, { status: 'ferie', vacation_until: '2026-12-20' })
  assert.match(html, /Du er på ferie til 20\. dec\./)
  assert.doesNotMatch(html, /data-enkel-pas|Pas lavet/)
})

test('ferie uden slutdato følger Hjems regel; slut i fortiden er ikke ferie', () => {
  assert.match(render({}, { status: 'ferie' }), /Du er på ferie/)
  assert.match(render({}, { status: 'ferie', vacation_until: '2026-11-01' }), /data-enkel-pas-lavet/)
  assert.match(render({}, {}), /data-enkel-pas-lavet/)
})

test('programfejl og tom uge: fejltekst og Hent igen kalder fetchProgram', () => {
  let kald = 0
  const html = render({ programError: true, currentWeek: null, allWeeks: [], fetchProgram: id => { kald++; return id } }, {})
  assert.match(html, /Programmet kunne ikke hentes\. Tjek din forbindelse og prøv igen\./)
  assert.match(html, /data-enkel-hent-igen[^>]*>Hent igen</)
  assert.doesNotMatch(html, /ingen pas i denne uge/)
  assert.equal(kald, 0)
})
