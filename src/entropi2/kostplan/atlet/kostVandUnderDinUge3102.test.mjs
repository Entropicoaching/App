import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { KostLag } from './KostIDag.mjs'

// Ordre 3102: i det åbne lag står vandkortet under Din uge, ellers øverst i laget. Syntetisk atlet.
const lag = kids => renderToStaticMarkup(h(KostLag, { quick: false, athleteId: 'synthetic-3102', date: '2026-12-07', water: { enabled: true, athleteId: 'synthetic-3102', date: '2026-12-07', currentDay: () => '2026-12-07' } }, ...kids))

test('3102: vandkortet står under Din uge og over resten af laget', () => {
  const html = lag([h('p', { key: 'din-uge' }, 'DINUGE'), h('p', { key: 'kostvane' }, 'KOSTVANE')])
  const uge = html.indexOf('DINUGE'), vane = html.indexOf('KOSTVANE'), vand = html.indexOf('Ret dagens vand')
  assert.ok(uge >= 0 && vane >= 0 && vand >= 0, html)
  assert.ok(uge < vand && vand < vane, `rækkefølge ${uge} ${vand} ${vane}`)
})

test('3102: uden Din uge står vandkortet først i laget', () => {
  const html = lag([h('p', { key: 'kostvane' }, 'KOSTVANE')])
  assert.ok(html.indexOf('Ret dagens vand') >= 0 && html.indexOf('Ret dagens vand') < html.indexOf('KOSTVANE'), html)
})
