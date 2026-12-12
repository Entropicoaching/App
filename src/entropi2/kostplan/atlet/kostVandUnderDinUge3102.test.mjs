import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { KostLag } from './KostIDag.mjs'

// Ordre 3102, ændret af 3959 (Marc 12. dec.): vandkortet ligger nederst i laget bag en lukket knap, så kostvane og indkøb står øverst. Syntetisk atlet.
const lag = kids => renderToStaticMarkup(h(KostLag, { quick: false, athleteId: 'synthetic-3102', date: '2026-12-07', water: { enabled: true, athleteId: 'synthetic-3102', date: '2026-12-07', currentDay: () => '2026-12-07' } }, ...kids))

test('3959: vandkortet står sidst i laget, efter Din uge og resten', () => {
  const html = lag([h('p', { key: 'din-uge' }, 'DINUGE'), h('p', { key: 'kostvane' }, 'KOSTVANE')])
  const uge = html.indexOf('DINUGE'), vane = html.indexOf('KOSTVANE'), vand = html.indexOf('Ret dagens vand')
  assert.ok(uge >= 0 && vane >= 0 && vand >= 0, html)
  assert.ok(uge < vane && vane < vand, `rækkefølge ${uge} ${vane} ${vand}`)
  assert.match(html, /<details data-kost-vand=""><summary[^>]*>Vand og væskemål<\/summary>/)
})

test('3959: uden Din uge står vandkortet også sidst i laget', () => {
  const html = lag([h('p', { key: 'kostvane' }, 'KOSTVANE')])
  assert.ok(html.indexOf('Ret dagens vand') >= 0 && html.indexOf('Ret dagens vand') > html.indexOf('KOSTVANE'), html)
})
