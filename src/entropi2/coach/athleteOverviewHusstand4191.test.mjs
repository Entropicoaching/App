// Ordre 4191: coachens forside viser en familie samlet: medlemmer af samme husstand står efter hinanden, hver med
// mærket Familie og linjen "Husstand med ..." under ⋯. Uden husstande er listen som før. Kun syntetiske navne.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import AthleteOverview, { samlHusstande } from './AthleteOverview.mjs'
import { husstandOpslag } from '../kostplan/praeferencer/praefKlient.mjs'

const atlet = (id, name) => ({ id, name, status: 'active' })
const rows = [atlet('a', 'Anna Prøve'), atlet('b', 'Bo Prøve'), atlet('m', 'Mette Prøve'), atlet('z', 'Zara Prøve')].map(athlete => ({ athlete }))
const husstande = husstandOpslag([
  { husstand_id: 'h1', athlete_id: 'a', navn: 'Anna Prøve', antal_medlemmer: 2, antal_boern: 2, budget_kr: 1500 },
  { husstand_id: 'h1', athlete_id: 'z', navn: 'Zara Prøve', antal_medlemmer: 2, antal_boern: 2, budget_kr: 1500 }])

test('samlHusstande sætter husstandens medlemmer efter hinanden og rører ellers intet', () => {
  assert.deepEqual(samlHusstande(rows, null).map(r => r.athlete.id), ['a', 'b', 'm', 'z'])
  assert.deepEqual(samlHusstande(rows, new Map()).map(r => r.athlete.id), ['a', 'b', 'm', 'z'])
  assert.deepEqual(samlHusstande(rows, husstande).map(r => r.athlete.id), ['a', 'z', 'b', 'm'])
})

test('forsiden viser Familie-mærket og husstandslinjen for begge, ikke for de andre', () => {
  const context = { day: '2026-12-14', athletes: rows.map(r => r.athlete), plans: {}, calendarReady: false, logs: null, actions: [] }
  const html = renderToStaticMarkup(h(AthleteOverview, { context, openProfile: () => {}, husstande }))
  assert.equal((html.match(/data-u11-familie="/g) || []).length, 2)
  assert.match(html, /data-u11-familie="a"/); assert.match(html, /data-u11-familie="z"/); assert.doesNotMatch(html, /data-u11-familie="b"/)
  assert.match(html, /Husstand med Zara Prøve · 2 børn · budget 1500 kr\/uge/)
  assert.match(html, /Husstand med Anna Prøve · 2 børn · budget 1500 kr\/uge/)
  const uden = renderToStaticMarkup(h(AthleteOverview, { context, openProfile: () => {} }))
  assert.doesNotMatch(uden, /data-u11-familie|Husstand med/)
  // Rækkefølgen i html: Anna, Zara, Bo, Mette.
  const pos = navn => html.indexOf(`Åbn programmet for ${navn}`)
  assert.ok(pos('Anna Prøve') < pos('Zara Prøve') && pos('Zara Prøve') < pos('Bo Prøve') && pos('Bo Prøve') < pos('Mette Prøve'))
})
