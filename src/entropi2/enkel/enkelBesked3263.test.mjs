import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EnkelUge from './EnkelUge.mjs'

// Ordre 3263: Enkel visning har samme ulæst-linje som Hjem (1669); ingen linje uden ulæst besked.
const week = { id: 'synthetic-w', sessions: [{ id: 'synthetic-s', title: 'Syntetisk pas', exercises: [{ id: 'synthetic-e', name: 'Knæbøj', sets: 2, reps: '5' }] }] }
const render = extra => renderToStaticMarkup(h(EnkelUge, { week, exerciseLogs: [], gem: async () => {}, ...extra }))

test('linjen står øverst og åbner samtalen ved ulæst besked', () => {
  const html = render({ beskedTekst: 'Ny besked fra din coach', onBesked: () => {} })
  assert.match(html, /data-ny-besked[^>]*>Ny besked fra din coach<\/button>/)
  assert.ok(html.indexOf('data-ny-besked') < html.indexOf('data-enkel-pas='))
})

test('ingen linje uden ulæst besked eller uden faneskifter', () => {
  assert.doesNotMatch(render({ beskedTekst: null, onBesked: () => {} }), /data-ny-besked/)
  assert.doesNotMatch(render({ beskedTekst: 'Ny besked fra din coach' }), /data-ny-besked/)
  assert.doesNotMatch(render({}), /data-ny-besked/)
})
