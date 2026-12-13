import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import KostplanAtlet, { KostplanAtletView } from './KostplanAtlet.mjs'
import { manglerLinje } from './kostIDagModel.mjs'
import { setup } from './day.fixture.mjs'

// 3967 (rapport G, fund 2 og 4): hele tal i "mangler" og "Tilbage i dag"; dagens plan foldet som standard.
const snap = (kcal, protein, targets = { kcal: 2623.9 + kcal, protein: 159.6 + protein }) =>
  ({ loaded: true, date: '2026-12-13', logs: [], totals: { kcal, protein }, targets })

test('3967 mangler-linjen viser hele tal, regnet uafrundet', () => {
  assert.equal(manglerLinje(snap(0, 0)), '2.624 kcal og 160 g protein mangler.')
  assert.equal(manglerLinje(snap(0, 0, { kcal: 2000, protein: 176.4 })), '2.000 kcal og 176 g protein mangler.')
  assert.doesNotMatch(manglerLinje(snap(10.04, 3.3)), /,/)
})

test('3967/4001 nået afgøres på de hele tal, statuslinjen viser; en rest under 0,5 er nået', () => {
  assert.match(manglerLinje(snap(2000, 176, { kcal: 2000, protein: 176.4 })), /nået/)
  assert.equal(manglerLinje(snap(2000, 175.4, { kcal: 2000, protein: 176.4 })), '1 g protein mangler.')
  assert.match(manglerLinje(snap(2000, 176.4, { kcal: 2000, protein: 176.4 })), /nået/)
})

test('3967 Tilbage i dag og dagens plan: hele tal, foldet som standard med Vis dagens plan, intet fjernet', async () => {
  const { model } = setup(); await model.load()
  const html = renderToStaticMarkup(h(KostplanAtlet, { enabled: true, controller: model }))
  assert.match(html, /<details aria-label="Dagens plan"><summary[^>]*>Vis dagens plan<\/summary>/)
  assert.doesNotMatch(html, /<details aria-label="Dagens plan" open/)
  assert.match(html, /Tilbage i dag: [\d.]+ kcal · \d+ g protein/)
  for (const udtryk of ['Dagens status', 'Spist som planlagt', 'Frokost &lt;test&gt;', '200 g']) assert.ok(html.includes(udtryk), udtryk)
  assert.match(html, /<h1[^>]*>Dagens kostplan<\/h1>/)
})

test('3967 uafklaret dag åbner folden, så varsler og kontrol ses', async () => {
  const { model } = setup(); await model.load()
  const html = renderToStaticMarkup(h(KostplanAtletView, { enabled: true, snapshot: { ...model.snapshot(), phase: 'uncertain' }, onRetry() {} }))
  assert.match(html, /<details aria-label="Dagens plan" open="">/)
})
