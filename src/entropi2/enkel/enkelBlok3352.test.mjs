import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EnkelUge from './EnkelUge.mjs'

// Ordre 3352: Enkel visning viser blokkens navn og "Fra din coach" (blokbeskrivelsen); ikke ved tomt budskab.
const ex = { id: 'e1', name: 'Knæbøj', sets: 2, reps: '5', intensity: 'RPE 8', recommended_weight: 60 }
const uge = extra => ({ id: 'synthetic-w', start_date: '2026-11-30', coach_note: 'Syntetisk ugenote',
  sessions: [{ id: 's1', title: 'Mandag pas', weekday: 0, exercises: [ex] }], ...extra })
const render = (week, extra) => renderToStaticMarkup(h(EnkelUge, { week, allWeeks: [week], exerciseLogs: [], gem: async () => {}, ...extra }))

test('blokkens navn og beskrivelse vises under ugenoten', () => {
  const html = render(uge({ block_name: 'Syntetisk opbygning', block_description: 'Syntetisk blokbeskrivelse' }))
  assert.match(html, /data-enkel-blok[^>]*>Syntetisk opbygning</)
  assert.match(html, /Fra din coach/)
  assert.match(html, /Syntetisk blokbeskrivelse/)
  assert.ok(html.indexOf('Syntetisk ugenote') < html.indexOf('Fra din coach'), 'beskrivelsen står efter ugenoten')
  assert.ok(html.indexOf('Ugens program</h2>') < html.indexOf('data-enkel-blok'), 'navnet står under overskriften')
})

test('tom eller manglende tekst viser intet', () => {
  for (const extra of [{}, { block_name: '', block_description: '' }, { block_name: '   ', block_description: '  ' }, { block_name: null, block_description: 5 }]) {
    const html = render(uge(extra))
    assert.doesNotMatch(html, /data-enkel-blok|data-enkel-fra-coach|Fra din coach/)
  }
})

test('ferie eller tomt budskab viser intet af det', () => {
  const html = render(uge({ block_name: 'Syntetisk opbygning', block_description: 'Syntetisk blokbeskrivelse' }),
    { tomBudskab: { titel: 'Du har ferie', tekst: 'Syntetisk ferietekst' } })
  assert.match(html, /Du har ferie/)
  assert.doesNotMatch(html, /Syntetisk opbygning|Syntetisk blokbeskrivelse|Fra din coach/)
})
