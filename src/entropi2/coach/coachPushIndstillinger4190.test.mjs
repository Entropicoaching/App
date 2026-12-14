// Ordre 4190: forsiden har en lukket fold "Indstillinger" nederst med push-kontakten, kun med en klient; indbakken har den ikke.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { CoachView } from './CoachScreen.mjs'
import { productionFixture } from './coachProductionFixture.mjs'

const base = () => ({ ...productionFixture(), tab: 'home' })
const klient = { from: () => ({ select: () => ({ eq: () => ({ limit: async () => ({ data: [], error: null }) }) }) }) }
const setup = valg => ({ status: 'ready', valg: { aktiv: false, video: true, besked: true, checkin_smerte: true, smerte_graense: 6, stille_fra: '22:00', stille_til: '07:00', ...valg }, enheder: [] })

test('4190: Indstillinger står nederst på forsiden som lukket fold med kontakten FRA; uden klient eller i indbakken vises intet', () => {
  const html = render(h(CoachView, { ...base(), notesClient: klient, coachPush: { setup: setup(), setSetup() {} } }))
  const i = html.indexOf('data-coach-fold="indstillinger"')
  assert.ok(i > 0, 'folden findes')
  assert.ok(i > html.indexOf('data-coach-fold="mere"'), 'efter Mere')
  assert.doesNotMatch(html.slice(i, i + 200), /<details[^>]*open/)
  assert.match(html, /data-coach-push="off"/)
  assert.match(html, /data-coach-push-kontakt="fra"/)
  assert.match(html, /aria-checked="false"/)
  assert.doesNotMatch(render(h(CoachView, { ...base() })), /indstillinger|data-coach-push/)
  assert.doesNotMatch(render(h(CoachView, { ...base(), tab: 'inbox', notesClient: klient, coachPush: { setup: setup(), setSetup() {} } })), /indstillinger|data-coach-push=/)
  // Uden tabellen: kontakten kan ikke slås til.
  const mangler = render(h(CoachView, { ...base(), notesClient: klient, coachPush: { setup: { status: 'missing' }, setSetup() {} } }))
  assert.match(mangler, /data-coach-push="missing"/)
  assert.match(mangler, /Push er ikke klar endnu/)
  // Kontakten til: valgene vises.
  const til = render(h(CoachView, { ...base(), notesClient: klient, coachPush: { setup: setup({ aktiv: true }), setSetup() {} } }))
  assert.match(til, /data-coach-push="on"/)
  assert.match(til, /data-coach-push-valg="smerte_graense"/)
})
