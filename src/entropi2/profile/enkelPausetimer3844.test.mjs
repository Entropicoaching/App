// Ordre 3844 (Marc 7. dec.: "ændre om man vil have timer eller ej" og en enkel visning; Marc 10. dec.: noget han kan se).
// Enkel visning har ingen ur, så pausetimer-valget under Mig er deaktiveret og siger det, mens Enkel er til.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ProfilePage } from './ProfilePage.mjs'
import { PausetimerValg } from './PausetimerValg.mjs'
import { EnkelVisningValg } from './EnkelVisningValg.mjs'

const lager = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m } }
const vis = html => html.match(/<input[^>]*data-pausetimer-vis=""[^>]*>/)[0]
const side = enkel_visning => renderToStaticMarkup(h(ProfilePage, { enabled: true, ownerId: 'fixture-user',
  athlete: { id: 'fixture-athlete-3844', user_id: 'fixture-user', name: 'Testatlet', enkel_visning },
  onClose() {}, client: { from() { assert.fail('render must not read') } } }))

test('3844: med Enkel til er pausetimer-valget deaktiveret og siger hvorfor', () => {
  const html = renderToStaticMarkup(h(PausetimerValg, { athleteId: 'a', enkel: true, storage: lager() }))
  assert.match(vis(html), /disabled=""/)
  assert.match(html, /Uret vises ikke i enkel visning\./)
  assert.doesNotMatch(html, /Slå fra, hvis uret stresser dig/)
})

test('3844: uden Enkel er pausetimer-valget uændret og aktivt', () => {
  const html = renderToStaticMarkup(h(PausetimerValg, { athleteId: 'a', storage: lager() }))
  assert.doesNotMatch(vis(html), /disabled/)
  assert.doesNotMatch(html, /enkel visning/)
  assert.match(html, /Slå fra, hvis uret stresser dig/)
})

test('3844: Mig følger coachens Enkel-valg ved første visning', () => {
  const til = side(true)
  assert.match(vis(til), /disabled=""/)
  assert.match(til, /Uret vises ikke i enkel visning\./)
  const fra = side(false)
  assert.doesNotMatch(fra, /Uret vises ikke i enkel visning\./)
  assert.doesNotMatch(vis(fra), /disabled/)
})
