// 3959 (fund 10): ingredienserne står ét sted (Se opskrift); væskemålet ligger bag en lukket knap nederst i Uge og indkøb.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import KostIDag, { KostLag } from './KostIDag.mjs'
import { KostplanAtletView } from './KostplanAtlet.mjs'
import { harOpskrift, kcalProteinLinje } from './maaltidOpskrift.mjs'
import { athleteId, date, source, setup } from './day.fixture.mjs'

const tracker = { snapshot: () => ({ loaded: true, phase: 'ready', athleteId, date, logs: [], foods: [] }), subscribe: () => () => {} }
const medOpskrift = id => { const value = source(); if (id) value.plan.meals[0].opskrift_id = id; return value }
const antal = (html, tekst) => (html.match(new RegExp(tekst, 'g')) ?? []).length
const dag = async id => { const { model } = setup({ value: medOpskrift(id) }); await model.load(); return model }
const kostIDag = async id => renderToStaticMarkup(h(KostIDag, { tracker, controller: await dag(id), athleteId, date }))
const planVisning = async id => renderToStaticMarkup(h(KostplanAtletView, { enabled: true, snapshot: (await dag(id)).snapshot() }))

test('model: harOpskrift kun for kendt id, kcal og protein som hele tal', async () => {
  const model = await dag('hh-wrap-kylling-hummus'), meal = model.snapshot().meals[0]
  assert.equal(harOpskrift(meal), true)
  assert.equal(harOpskrift({ opskriftId: 'findes-ikke' }), false)
  assert.equal(harOpskrift({}), false)
  assert.match(kcalProteinLinje(meal), /^[\d.]+ kcal · [\d,]+ g protein$/)
  assert.equal(kcalProteinLinje({ values: null }), null)
})

test('med opskrift står ingredienserne kun i Se opskrift (Ris, Kylling, Grøntsager én gang pr. visning)', async () => {
  const i = await kostIDag('hh-wrap-kylling-hummus'), p = await planVisning('hh-wrap-kylling-hummus')
  for (const html of [i, p]) {
    assert.equal(antal(html, '>Se opskrift<'), 1)
    assert.equal(antal(html, 'Ris · 200 g'), 1) // kun i opskriften
  }
  assert.doesNotMatch(i, /Ris 200 g/) // varelinjen er erstattet af kcal og protein
  assert.match(i, /kcal · [\d,]+ g protein/)
})

test('uden opskrift_id eller med ukendt id vises gram som før', async () => {
  for (const id of [null, 'findes-ikke']) {
    const i = await kostIDag(id), p = await planVisning(id)
    assert.match(i, /Ris 200 g/)
    assert.match(p, /Ris · 200 g/)
    assert.doesNotMatch(i + p, /Se opskrift/)
  }
})

test('Uge og indkøb: vandet ligger sidst bag en lukket knap, kostvane og indkøb står før', () => {
  const html = renderToStaticMarkup(h(KostLag, { quick: false, preview: false, athleteId, date, water: { enabled: false } },
    h('p', { key: 'din-uge' }, 'DIN-UGE'), h('p', { key: 'kostvane' }, 'KOSTVANE'), h('p', { key: 'indkoeb' }, 'INDKOEB')))
  const pos = tekst => html.indexOf(tekst)
  assert.ok(pos('DIN-UGE') < pos('KOSTVANE') && pos('KOSTVANE') < pos('INDKOEB') && pos('INDKOEB') < pos('Vand og væskemål'))
  assert.match(html, /<details data-kost-vand=""><summary[^>]*>Vand og væskemål<\/summary>/)
  assert.doesNotMatch(html, /<details[^>]*data-kost-vand=""[^>]* open/)
})
