// 4283 (Marc 15. dec.: "for meget fylde på kost siden ... over 10 sek at scrolle"): Indkøb står lige under Kost i dag og over Ugen,
// så Indkøb, Næste og log ses i første skærm ved 390 px. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { KostLag } from './KostIDag.mjs'

test('4283: Indkøb står før Ugen i Kost, ikke under ugens måltider', () => {
  const html = renderToStaticMarkup(h(KostLag, { quick: false, athleteId: 'syntetisk-4283', date: '2026-12-15', water: { enabled: false },
    ugeOverblik: h('section', { 'data-syntetisk-uge': '' }), indkoeb: h('button', { 'data-syntetisk-indkoeb': '' }, 'Indkøb (5 varer)') }))
  const indkoeb = html.indexOf('data-syntetisk-indkoeb'), uge = html.indexOf('data-syntetisk-uge')
  assert.ok(indkoeb >= 0 && uge >= 0, html.slice(0, 300))
  assert.ok(indkoeb < uge, 'Indkøb skal stå før Ugen')
})
