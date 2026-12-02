import test from 'node:test'
import assert from 'node:assert/strict'
import { noteSharedVideos, videoFocusForExercise } from './ulaestBesked.mjs'

// Ordre 2781: coachens fokus fra det nyeste videosvar vises ved øvelsen med samme løft, højst 21 dage gammelt.
const id = 'synthetic-a2781', now = Date.parse('2026-12-02T12:00:00Z')
const row = (rid, lift, focus, shared_at, extra) => ({ id: rid, athlete_id: id, lift, shared_at,
  athlete_seen_at: '2026-12-01T10:00:00Z', athlete_feedback: { focus: focus ? [{ text: focus }] : [] }, ...extra })

test('match: nyeste fokus for samme løft, også når videoen er læst', () => {
  noteSharedVideos(id, [row('a', 'bench', 'Gammelt fokus', '2026-11-25T10:00:00Z'), row('b', 'bench', ' Hold brystet oppe ', '2026-12-01T10:00:00Z'),
    row('c', 'squat', 'Knæene ud', '2026-12-01T11:00:00Z')])
  assert.equal(videoFocusForExercise(id, 'Bænkpres top set', now), 'Hold brystet oppe')
  assert.equal(videoFocusForExercise(id, 'Squat', now), 'Knæene ud')
})

test('intet match: andet løft, variant, uden fokus, ukendt atlet', () => {
  noteSharedVideos(id, [row('a', 'bench', 'Hold brystet oppe', '2026-12-01T10:00:00Z'), row('b', 'deadlift', '', '2026-12-01T10:00:00Z'),
    row('c', 'squat', null, '2026-12-01T10:00:00Z', { athlete_feedback: { works: [{ text: 'Fint' }] } })])
  assert.equal(videoFocusForExercise(id, 'Dødløft', now), null)
  assert.equal(videoFocusForExercise(id, 'Squat', now), null)
  assert.equal(videoFocusForExercise(id, 'Front squat', now), null)
  assert.equal(videoFocusForExercise(id, 'Bicep curl', now), null)
  assert.equal(videoFocusForExercise('synthetic-anden', 'Bænkpres', now), null)
  assert.equal(videoFocusForExercise(id, 'Bænkpres', NaN), null)
})

test('for gammelt: over 21 dage vises ikke, præcis 21 dage vises', () => {
  noteSharedVideos(id, [row('a', 'bench', 'Gammelt', '2026-11-10T11:59:00Z')])
  assert.equal(videoFocusForExercise(id, 'Bænkpres', now), null)
  noteSharedVideos(id, [row('a', 'bench', 'Lige med', '2026-11-11T12:00:00Z')])
  assert.equal(videoFocusForExercise(id, 'Bænkpres', now), 'Lige med')
})

test('2792: fokus fra kort video eller tale går foran den automatiske kladde, video foran tale', () => {
  const fb = (extra) => ({ athlete_feedback: { focus: [{ text: 'Automatisk kladde' }], ...extra } })
  noteSharedVideos(id, [row('a', 'squat', 'x', '2026-12-01T10:00:00Z', fb({ talesvar: { id: 't', focus: ' Brystet op ' } }))])
  assert.equal(videoFocusForExercise(id, 'Squat', now), 'Brystet op')
  noteSharedVideos(id, [row('a', 'squat', 'x', '2026-12-01T10:00:00Z', fb({ talesvar: { id: 't', focus: 'Brystet op' }, coachvideo: { id: 'c', focus: 'Knæene ud' } }))])
  assert.equal(videoFocusForExercise(id, 'Squat', now), 'Knæene ud')
  noteSharedVideos(id, [row('a', 'squat', 'x', '2026-12-01T10:00:00Z', fb({ talesvar: { id: 't', focus: '  ' } }))])
  assert.equal(videoFocusForExercise(id, 'Squat', now), 'Automatisk kladde')
})

test('2794: coachens nyeste svar vinder, ved samme tidspunkt coachvideo, så tale, så skrift', async () => {
  const { coachFokus } = await import('./ulaestBesked.mjs')
  const skrift = [{ text: 'Skrift' }]
  const v = (at, focus = 'Video') => ({ focus, at })
  assert.equal(coachFokus({ focus: skrift, talesvar: v('2026-12-01T10:00:00Z', 'Tale'), coachvideo: v('2026-12-01T09:00:00Z') }), 'Tale')
  assert.equal(coachFokus({ focus: skrift, talesvar: v('2026-12-01T10:00:00Z', 'Tale'), coachvideo: v('2026-12-01T11:00:00Z') }), 'Video')
  assert.equal(coachFokus({ focus: skrift, talesvar: v('2026-12-01T10:00:00Z', 'Tale'), coachvideo: v('2026-12-01T10:00:00Z') }), 'Video')
  assert.equal(coachFokus({ focus: skrift, talesvar: { focus: 'Tale' }, coachvideo: { focus: 'Video' } }), 'Video')
  assert.equal(coachFokus({ focus: skrift, talesvar: { focus: 'Tale' } }), 'Tale')
  assert.equal(coachFokus({ focus: skrift, talesvar: { focus: ' ' } }), 'Skrift')
  assert.equal(coachFokus({ next_set: [{ text: 'Næste' }] }), '')
  assert.equal(coachFokus({ next_set: [{ text: 'Næste' }] }, { naesteSaet: true }), 'Næste')
})

// Ordre 2804: ti svar, hvor det ældste (et andet løft end de nyere) er det eneste fokus for bænk; seks vises, resten bruges kun til fokus.
test('ældre svar ud over de seks viste giver stadig fokus, og ulæst-tælleren tæller kun de viste', async () => {
  const { noteFocusVideos, unreadVideoCount } = await import('./ulaestBesked.mjs')
  const aid = 'synthetic-a2804'
  const unseen = (rid, lift, focus, shared_at) => ({ ...row(rid, lift, focus, shared_at), athlete_id: aid, athlete_seen_at: null })
  const rows = [...Array.from({ length: 9 }, (_, i) => unseen(`s${i}`, 'squat', i === 0 ? 'Knæene ud' : null, `2026-12-01T1${i}:00:00Z`)),
    unseen('b-old', 'bench', 'Hold brystet oppe', '2026-11-20T10:00:00Z')]
  noteSharedVideos(aid, rows.slice(0, 6))
  assert.equal(videoFocusForExercise(aid, 'Bænkpres', now), null)
  noteFocusVideos(aid, rows)
  assert.equal(videoFocusForExercise(aid, 'Bænkpres', now), 'Hold brystet oppe')
  assert.equal(videoFocusForExercise(aid, 'Squat', now), 'Knæene ud')
  assert.equal(unreadVideoCount(aid), 6)
})
