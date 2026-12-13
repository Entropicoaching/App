// Ordre 3970: coachens indkoeb vises i afdelinger med toervaegt som atletens. Kun syntetiske raekker.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ugeOpskrifterView } from './UgeOpskrifter.mjs'

const item = (key, names, grams, preparation = 'unspecified') => ({ key, names, grams, preparation })
const model = { days: [], praeferencer: null, shopping: { items: [
  item('a', ['Ris kogt'], 2800, 'kogte'), item('b', ['Skyr'], 700), item('c', ['Banan'], 600), item('d', ['Kyllingefilet'], 1400), item('e', ['Mystisk vare'], 50)] } }

test('coachens indkoeb har afdelinger i butikkens raekkefoelge og toervaegt', () => {
  const html = renderToStaticMarkup(ugeOpskrifterView(model))
  for (const a of ['Frugt og grønt', 'Mejeri', 'Kød og fisk', 'Kolonial', 'Øvrige']) assert.ok(html.includes(`>${a}</h4>`), a)
  assert.ok(html.indexOf('>Frugt og grønt</h4>') < html.indexOf('>Mejeri</h4>') && html.indexOf('>Mejeri</h4>') < html.indexOf('>Kød og fisk</h4>') && html.indexOf('>Kød og fisk</h4>') < html.indexOf('>Kolonial</h4>'))
  assert.match(html, /Ris \(tør\): 1000 g\./)
  assert.doesNotMatch(html, /Ris kogt/)
  assert.match(html, /Skyr: 700 g\./)
})

test('indkoebet er stadig foldet sammen som standard', () => {
  const html = renderToStaticMarkup(ugeOpskrifterView(model))
  assert.match(html, /<details data-indkoeb="true"(?![^>]*\sopen)/)
})
