import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EnkelUge from './EnkelUge.mjs'

// Ordre 3267: uden pas og med hentIgen viser Enkel visning "Hent igen"; med pas eller uden hentIgen ingen knap.
const week = { id: 'synthetic-w', sessions: [{ id: 'synthetic-s', title: 'Syntetisk pas', exercises: [{ id: 'synthetic-e', name: 'Knæbøj', sets: 2, reps: '5' }] }] }
const render = (w, extra) => renderToStaticMarkup(h(EnkelUge, { week: w, exerciseLogs: [], gem: async () => {}, ...extra }))

test('uden pas og med hentIgen står knappen under beskeden', () => {
  const html = render(null, { tomTekst: 'Programmet kunne ikke hentes. Tjek din forbindelse og prøv igen.', hentIgen: () => {} })
  assert.match(html, /Programmet kunne ikke hentes/)
  assert.match(html, /data-enkel-hent-igen[^>]*>Hent igen</)
})

test('uden hentIgen eller med pas er der ingen knap', () => {
  assert.doesNotMatch(render(null, { tomTekst: 'x' }), /Hent igen/)
  assert.doesNotMatch(render(week, { hentIgen: () => {} }), /Hent igen/)
})
