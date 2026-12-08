// Ordre 3333 (Marc 7. dec.: enkel visning til forvirrede atleter): "Film et sæt" på dagens pas, samme onFilmSet som fuld Hjem.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import React, { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EnkelUge from './EnkelUge.mjs'

const uge = { id: 'w1', athlete_id: 'synthetic-a', start_date: '2026-11-30', sessions: [
  { id: 's1', title: 'Pas 1', weekday: 0, exercises: [{ id: 'e1', name: 'Squat', sets: 2, reps: '5' }] },
  { id: 's2', title: 'Pas 2', weekday: 3, exercises: [{ id: 'e2', name: 'Bænkpres', sets: 3, reps: '6-8' }] },
] }
const mandag = new Date('2026-11-30T10:00:00Z')
const props = extra => ({ week: uge, exerciseLogs: [], parsePlannedRpe: () => null, gem: async () => true, now: mandag, ...extra })
const antal = html => (html.match(/data-film-set=/g) || []).length

test('knappen vises kun på dagens pas, ikke på de kommende', () => {
  const html = renderToStaticMarkup(h(EnkelUge, props({ onFilmSet() {} })))
  assert.equal(antal(html), 1)
  assert.match(html, /data-film-set="s1"[^>]*>Film et sæt<\/button>/)
  assert.doesNotMatch(html, /data-film-set="s2"/)
})

test('knappen vises ikke uden onFilmSet eller uden et pas i dag', () => {
  assert.equal(antal(renderToStaticMarkup(h(EnkelUge, props()))), 0)
  assert.equal(antal(renderToStaticMarkup(h(EnkelUge, props({ onFilmSet() {}, now: new Date('2026-12-02T10:00:00Z') })))), 0)
  assert.equal(antal(renderToStaticMarkup(h(EnkelUge, props({ onFilmSet() {}, week: { ...uge, sessions: [] } })))), 0)
})

test('tryk kalder onFilmSet med dagens pas', () => {
  const kald = []
  const internals = React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE
  const foer = internals.H
  internals.H = { useRef: v => ({ current: v }), useState: v => [v, () => {}], useEffect() {} }
  let traae
  try { traae = EnkelUge(props({ onFilmSet: pas => kald.push(pas) })) } finally { internals.H = foer }
  const find = n => {
    if (!n || typeof n !== 'object') return null
    if (n.props?.['data-film-set']) return n
    for (const b of [].concat(n.props?.children ?? [])) { const r = Array.isArray(b) ? b.map(find).find(Boolean) : find(b); if (r) return r }
    return null
  }
  const knap = find(traae)
  assert.ok(knap, 'knappen findes')
  knap.props.onClick()
  assert.deepEqual(kald, ['s1'])
})

test('HomeSession sender Hjems onFilmSet videre til enkel visning, og ikke i skrivebeskyttet visning', () => {
  const kilde = readFileSync(new URL('../home/HomeSession.mjs', import.meta.url), 'utf8')
  assert.match(kilde, /onFilmSet: typeof props\.onFilmSet === 'function' && \(typeof props\.onLogSet === 'function' \|\| typeof props\.setLogInputs === 'function'\) \? \(\) => latest\.current\.onFilmSet\(\) : undefined/)
})
