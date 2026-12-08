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

// Ordre 3354: med pas og gemt/gammelt program står teksten og knappen over passene; uden fejl intet.
test('med pas og gemt program står linjen og knappen over passene', () => {
  const tekst = 'Opdatér programmet, når du har net, før du registrerer et pas.'
  const html = render(week, { tomTekst: tekst, hentIgen: () => {} })
  assert.match(html, /data-enkel-gammelt[^>]*>Opdatér programmet/)
  assert.match(html, /data-enkel-hent-igen[^>]*>Hent igen</)
  assert.ok(html.indexOf('data-enkel-hent-igen') < html.indexOf('data-enkel-pas='))
})

test('med pas uden fejl er der hverken linje eller knap', () => {
  const html = render(week, { tomTekst: undefined, hentIgen: undefined })
  assert.doesNotMatch(html, /data-enkel-gammelt|Hent igen/)
})
