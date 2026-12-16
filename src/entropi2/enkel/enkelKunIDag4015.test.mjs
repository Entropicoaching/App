import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EnkelUge from './EnkelUge.mjs'

// Ordre 4015 (Marc 7. dec.): Hjem viser kun dagens pas og linket "Se hele ugen"; Program viser hele ugen.
// 2026-12-02 er en onsdag (weekday 2); ugen starter mandag 2026-11-30. Opdigtede data.
const ex = (id, name) => ({ id, name, sets: 2, reps: '5', intensity: 'RPE 8', recommended_weight: 60 })
const week = { id: 'synthetic-w', start_date: '2026-11-30', sessions: [
  { id: 's-man', title: 'Mandag pas', weekday: 0, exercises: [ex('e1', 'Knæbøj')] },
  { id: 's-ons', title: 'Onsdag pas', weekday: 2, exercises: [ex('e2', 'Bænkpres')] },
  { id: 's-fre', title: 'Fredag pas', weekday: 4, exercises: [ex('e3', 'Dødløft')] },
  { id: 's-loer', title: 'Lørdag pas', weekday: 5, exercises: [ex('e4', 'Roning')] } ] }
const render = (nu, extra) => renderToStaticMarkup(h(EnkelUge, { week, allWeeks: [week], now: new Date(nu), exerciseLogs: [],
  gem: async () => {}, skipSet: async () => true, onFilmSet: () => {}, ...extra }))
const antalPas = html => (html.match(/data-enkel-pas="/g) || []).length
const IDAG = '2026-12-02T09:00:00+01:00', HVILE = '2026-12-03T09:00:00+01:00', SLUT = '2026-12-06T20:00:00+01:00'

test('kunIDag: ét pas, Pas lavet, Ikke lavet, Film et sæt og linket Se hele ugen', () => {
  const html = render(IDAG, { kunIDag: true, onSeUgen: () => {} })
  assert.equal(antalPas(html), 1)
  assert.match(html, /data-enkel-pas="s-ons"/)
  // Ordre 4299: dagen står kun i topbjælken; ingen overskrift eller mærke "I dag" og ingen ugedag i passets titel.
  assert.doesNotMatch(html, /I dag|<h2/)
  assert.match(html, /<h3[^>]*>Onsdag pas<\/h3>/)
  assert.match(html, /data-enkel-pas-lavet/)
  assert.match(html, /data-enkel-ikke-lavet/)
  assert.match(html, /data-film-set="s-ons"/)
  assert.match(html, /data-enkel-se-ugen[^>]*>Se hele ugen</)
  assert.doesNotMatch(html, /Næste pas/)
})

test('kunIDag på en hviledag viser næste pas med teksten Næste pas: <dag>', () => {
  const html = render(HVILE, { kunIDag: true, onSeUgen: () => {} })
  assert.equal(antalPas(html), 1)
  assert.match(html, /data-enkel-pas="s-fre"/)
  assert.match(html, /Næste pas: Fredag/)
  assert.doesNotMatch(html, /data-film-set/)
})

test('kunIDag uden flere pas i ugen viser en besked og stadig linket', () => {
  const html = render(SLUT, { kunIDag: true, onSeUgen: () => {} })
  assert.equal(antalPas(html), 0)
  assert.match(html, /Ingen flere pas i denne uge/)
  assert.match(html, /Se hele ugen/)
})

test('uden kunIDag vises alle ugens pas, overskriften Ugens program og intet link', () => {
  const html = render(IDAG, { onSeUgen: () => {} })
  assert.equal(antalPas(html), 4)
  assert.match(html, /<h2[^>]*>Ugens program<\/h2>/)
  assert.doesNotMatch(html, /Se hele ugen/)
})

test('kunIDag uden onSeUgen viser intet link', () => {
  assert.doesNotMatch(render(IDAG, { kunIDag: true }), /Se hele ugen/)
})
