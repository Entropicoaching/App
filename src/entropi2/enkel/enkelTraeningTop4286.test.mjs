// Ordre 4286 (Marc 15. dec.: "for meget i toppen så man skal scrolle ned for at trykke godkendt"): ugenote og
// blokbeskrivelse er foldet til én linje, og top set har et kg-felt direkte i enkel visning.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EnkelUge, { kgTal } from './EnkelUge.mjs'

const rpe = v => { const m = /^RPE\s*(\d+)$/i.exec(String(v ?? '').trim()); return m ? Number(m[1]) : null }
const top = { id: 'synthetic-top', name: 'Squat top set', sets: 1, reps: '3', intensity: 'RPE 8', recommended_weight: 140 }
const backoff = { id: 'synthetic-bo', name: 'Squat back-off', sets: 3, reps: '5', intensity: 'RPE 7', recommended_weight: 120 }
const uge = extra => ({ id: 'synthetic-w', coach_note: 'Syntetisk ugenote', block_description: 'Syntetisk blokbeskrivelse',
  sessions: [{ id: 'synthetic-s1', title: 'Dag 1', exercises: [top, backoff] }], ...extra })
const render = (week, extra) => renderToStaticMarkup(h(EnkelUge, { week, allWeeks: [week], exerciseLogs: [], parsePlannedRpe: rpe, gem: async () => true, ...extra }))

test('4286: ugenote og blokbeskrivelse står foldet i én linje med tryk for mere', () => {
  const html = render(uge())
  assert.match(html, /<details data-enkel-coach-tekst=""[^>]*><summary data-enkel-coach-linje=""/)
  assert.doesNotMatch(html, /<details data-enkel-coach-tekst=""[^>]*open/)
  assert.match(html, /data-enkel-ugenote=""[^>]*white-space:nowrap[^>]*>Syntetisk ugenote<\/span><span[^>]*>mere</)
  assert.equal((html.match(/Syntetisk ugenote/g) || []).length, 1, 'ugenoten står én gang')
  const fold = html.slice(html.indexOf('<details data-enkel-coach-tekst'), html.indexOf('</details>', html.indexOf('data-enkel-coach-tekst')))
  assert.match(fold, /Fra din coach/); assert.match(fold, /Syntetisk blokbeskrivelse/)
  assert.ok(html.indexOf('Syntetisk ugenote') < html.indexOf('Fra din coach'), 'beskrivelsen står efter ugenoten')
  assert.match(render(uge({ coach_note: null })), /data-enkel-fra-coach=""[^>]*white-space:nowrap[^>]*>Syntetisk blokbeskrivelse<\/span>/)
  assert.doesNotMatch(render(uge({ coach_note: ' ', block_description: '' })), /data-enkel-coach-tekst/)
})

test('4286: kg-felt kun på top set, med planens kg eller de loggede kg', () => {
  const html = render(uge())
  assert.match(html, /data-enkel-top-kg="synthetic-top"[^>]*value="140"/)
  assert.doesNotMatch(html, /data-enkel-top-kg="synthetic-bo"/)
  const logget = render(uge(), { exerciseLogs: [{ exercise_id: 'synthetic-top', set_number: 1, weight: 142.5, reps_completed: 3 }] })
  assert.match(logget, /data-enkel-top-kg="synthetic-top"[^>]*value="142,5"/)
  assert.doesNotMatch(render(uge(), { readOnly: true }), /data-enkel-top-kg/)
  assert.doesNotMatch(render(uge(), { logsHentes: true }), /data-enkel-top-kg/)
})

test('4286: kg læses med komma eller punktum, kun positive tal', () => {
  assert.equal(kgTal('142,5'), 142.5); assert.equal(kgTal(' 100.25 '), 100.25)
  for (const v of ['', ' ', 'abc', '0', '-5', null, undefined]) assert.equal(kgTal(v), null, String(v))
})
