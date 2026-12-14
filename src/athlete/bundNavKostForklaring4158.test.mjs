// 4158 (Marc 23. nov.: kost sælges som pakke, "SKJULT for dem der ikke har"; rapport F fund 3: atleten uden pakke
// ved ikke hvorfor): Kost-fanen forbliver skjult, men under Mere står en rolig forklaring med vej til coachen.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadBundNav, fixtureProps, nodes, text, marked } from './bundNavHarness.mjs'
const { BundNav, dispose } = await loadBundNav('react')
test.after(dispose)

const nav = tree => marked(tree, 'data-entropi2-bundnav')
const fold = tree => marked(nav(tree), 'data-kost-ikke-slaaet-til')
const render = extra => BundNav(fixtureProps(extra))

test('4158: uden kostpakke står forklaringen under Mere, lukket, og Kost-fanen er stadig skjult', () => {
  const root = render({ visKost: false, athlete: { id: 'synthetic-athlete', kostPakke: false } })
  const forklaring = fold(root)
  assert.ok(forklaring, 'forklaringen findes')
  assert.equal(forklaring.type, 'details')
  assert.ok(!forklaring.props.open, 'lukket, til atleten trykker')
  assert.equal(text(nodes(forklaring).find(n => n.type === 'summary')), 'Kost er ikke slået til')
  assert.match(text(forklaring), /Kost er et tilkøb, som din coach slår til\./)
  const mere = nodes(nav(root)).find(n => n.type === 'details' && text(nodes(n).find(x => x.type === 'summary')) === 'Mere')
  assert.ok(nodes(mere).includes(forklaring), 'står under Mere')
  assert.equal(nodes(nav(root)).filter(n => n.type === 'button' && text(n) === 'Kost').length, 0, 'ingen Kost-fane')
  assert.equal(nodes(root).filter(n => n.type === 'button' && text(n) === 'Kost').length, 0, 'heller ikke i den gamle menu')
  const html = renderToStaticMarkup(createElement('div', { 'data-entropi2-athlete': '' }, createElement(BundNav, fixtureProps({ visKost: false, athlete: { kostPakke: false } }))))
  assert.match(html, /data-kost-ikke-slaaet-til/)
})

test('4158: Skriv til din coach lukker Mere, sætter fokus på Mere og åbner Beskeder', () => {
  const destinations = []
  const root = render({ visKost: false, athlete: { kostPakke: false }, setTab: key => destinations.push(key) })
  const knap = nodes(fold(root)).find(n => n.type === 'button')
  assert.equal(text(knap), 'Skriv til din coach')
  let fokus = 0
  const mere = { open: true, querySelector: selector => { assert.equal(selector, 'summary'); return { focus() { fokus++ } } } }
  // Knappen står i forklaringens details, som står i Mere; Mere er den nærmeste details over forklaringen.
  const forklaring = { parentElement: { closest: selector => { assert.equal(selector, 'details'); return mere } } }
  knap.props.onClick({ currentTarget: { closest: selector => { assert.equal(selector, 'details'); return forklaring } } })
  assert.deepEqual(destinations, ['beskeder'])
  assert.equal(mere.open, false)
  assert.equal(fokus, 1)
})

test('4158: ingen forklaring med kostpakke, uden udtrykkeligt false (coachens forhåndsvisning, læsefejl) eller når Kost vises', () => {
  for (const [visKost, athlete] of [[true, { kostPakke: true }], [true, { kostPakke: false }], [false, {}], [false, { kostPakke: undefined }],
    [false, null], [false, { kostPakke: null }], [true, {}]]) {
    assert.equal(fold(render({ visKost, athlete })), undefined, JSON.stringify({ visKost, athlete }))
  }
})
