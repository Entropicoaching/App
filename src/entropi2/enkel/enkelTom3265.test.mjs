import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EnkelUge from './EnkelUge.mjs'
import { tomBudskab } from '../home/AthleteHome.mjs'

// Ordre 3265: Enkel visning siger det samme som Hjem uden program og på ferie; ingen "Pas lavet" under ferie.
const week = { id: 'synthetic-w', sessions: [{ id: 'synthetic-s', title: 'Syntetisk pas', exercises: [{ id: 'synthetic-e', name: 'Knæbøj', sets: 2, reps: '5' }] }] }
const render = extra => renderToStaticMarkup(h(EnkelUge, { week, exerciseLogs: [], gem: async () => {}, ...extra }))

test('tomBudskab: ferie med og uden slutdato, uden program, ellers intet', () => {
  assert.deepEqual(tomBudskab('holiday', { vacation_until: '2026-12-08' }), { titel: 'Du er på ferie til 8. dec.', tekst: 'Din træning venter fra 9. dec.' })
  assert.deepEqual(tomBudskab('holiday', {}), { titel: 'Du er på ferie', tekst: 'Din træning venter, når du er tilbage.' })
  assert.deepEqual(tomBudskab('no-program', {}), { titel: 'Din coach er ved at lægge dit program', tekst: null })
  for (const kind of ['today', 'done', 'no-next', 'missing', 'loading']) assert.equal(tomBudskab(kind, {}), null)
})

test('budskabet erstatter passene på ferie, og uden budskab er passene som før', () => {
  const html = render({ tomBudskab: tomBudskab('holiday', { vacation_until: '2026-12-08' }) })
  assert.match(html, /Du er på ferie til 8\. dec\./)
  assert.match(html, /Din træning venter fra 9\. dec\./)
  assert.doesNotMatch(html, /data-enkel-pas|Pas lavet/)
  assert.match(render({}), /data-enkel-pas-lavet/)
})

test('uden program står Hjems budskab, ikke den tomme tekst', () => {
  const html = render({ week: null, tomBudskab: tomBudskab('no-program', {}) })
  assert.match(html, /Din coach er ved at lægge dit program/)
  assert.doesNotMatch(html, /ingen pas i denne uge/)
})
