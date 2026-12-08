import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EnkelUge from './EnkelUge.mjs'
import { senesteBeskedLinjer } from './senesteBesked.mjs'
import { noteSharedVideos } from '../home/ulaestBesked.mjs'

// Ordre 3331: Enkel visning viser coachens seneste besked og videosvar som tekst, også når de er læst.
const week = { id: 'synthetic-w', sessions: [{ id: 'synthetic-s', title: 'Syntetisk pas', exercises: [{ id: 'synthetic-e', name: 'Knæbøj', sets: 2, reps: '5' }] }] }
const render = extra => renderToStaticMarkup(h(EnkelUge, { week, exerciseLogs: [], gem: async () => {}, onBesked: () => {}, ...extra }))
const msg = (id, extra) => ({ id, athlete_id: 'synthetic-a', sender_role: 'coach', content: 'Hej, husk at hvile knæet', read_at: '2026-12-01T10:00:00Z', created_at: '2026-12-01T09:00:00Z', ...extra })
const video = (id, text, extra) => ({ id, athlete_id: 'synthetic-a', status: 'shared', athlete_seen_at: '2026-12-01T10:00:00Z',
  athlete_feedback: { focus: [{ text }] }, shared_at: '2026-12-01T08:00:00Z', ...extra })

test('læst besked vises som tekst og åbner samtalen', () => {
  noteSharedVideos('synthetic-a', [])
  const linjer = senesteBeskedLinjer([msg('m1')], 'synthetic-a')
  assert.equal(linjer.besked, 'Hej, husk at hvile knæet')
  const html = render({ senesteBesked: linjer })
  assert.match(html, /data-enkel-seneste="besked"[^>]*>.*Hej, husk at hvile knæet/)
  assert.doesNotMatch(html, /data-ny-besked/)
})

test('ulæst besked: tællelinjen bevares og teksten står også', () => {
  const html = render({ beskedTekst: 'Ny besked fra din coach', senesteBesked: senesteBeskedLinjer([msg('m1', { read_at: null })], 'synthetic-a') })
  assert.match(html, /data-ny-besked/)
  assert.match(html, /data-enkel-seneste="besked"/)
})

test('læst videosvar vises som tekst', () => {
  noteSharedVideos('synthetic-a', [video('v1', 'Hold brystet højt')])
  const linjer = senesteBeskedLinjer([], 'synthetic-a')
  assert.equal(linjer.video, 'Hold brystet højt')
  assert.match(render({ senesteBesked: linjer }), /data-enkel-seneste="video"[^>]*>.*Svar på din video.*Hold brystet højt/)
  noteSharedVideos('synthetic-a', [])
})

test('ingen besked: ingen linje; lang tekst forkortes; andre atleters og atletens egne beskeder tæller ikke', () => {
  assert.deepEqual(senesteBeskedLinjer([], 'synthetic-a'), { besked: null, video: null })
  assert.doesNotMatch(render({ senesteBesked: { besked: null, video: null } }), /data-enkel-seneste/)
  assert.doesNotMatch(render({ senesteBesked: { besked: 'x' }, onBesked: undefined }), /data-enkel-seneste/)
  const lang = senesteBeskedLinjer([msg('m1', { content: 'ord '.repeat(60) })], 'synthetic-a').besked
  assert.ok(Array.from(lang).length <= 91 && lang.endsWith('…'))
  const andre = senesteBeskedLinjer([msg('m2', { athlete_id: 'synthetic-b' }), msg('m3', { sender_role: 'athlete' })], 'synthetic-a')
  assert.equal(andre.besked, null)
})
