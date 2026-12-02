// ORDRE 2764: model for coachens talesvar (tale og tegning som data oven på atletens video).
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  anslaaBytes, fokusTilLoeft, lavOptager, lydEndelse, normaliserTalesvar, talesvarSti, tilstandVed, vaelgLydtype,
  TALESVAR_MAX_EVENTS, TALESVAR_MAX_MS,
} from './videoTalesvar.mjs'

test('ordre 2764: lydtype vælges mp4 før webm (2797)', () => {
  assert.equal(vaelgLydtype(() => true), 'audio/mp4;codecs=mp4a.40.2')
  assert.equal(vaelgLydtype(t => t === 'audio/mp4'), 'audio/mp4')
  assert.equal(vaelgLydtype(t => t.startsWith('audio/webm')), 'audio/webm;codecs=opus')
  assert.equal(vaelgLydtype(t => t.startsWith('audio/mp4')), 'audio/mp4;codecs=mp4a.40.2')
  assert.equal(vaelgLydtype(() => false), '')
  assert.equal(vaelgLydtype(null), '')
  assert.equal(lydEndelse('audio/mp4;codecs=mp4a.40.2'), 'm4a')
  assert.equal(lydEndelse('video/mp4'), '')
})

test('ordre 2764: stien ligger i atletens mappe og analysen, kun lydendelser', () => {
  const a = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', v = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
  assert.equal(talesvarSti({ athleteId: a, analysisId: v, id, mime: 'audio/webm;codecs=opus' }), `${a}/${v}/${id}.webm`)
  assert.equal(talesvarSti({ athleteId: a, analysisId: v, id, mime: 'video/webm' }), '')
})

test('ordre 2764: 32 kbps giver ca. 1 MB pr. 4 min', () => {
  assert.equal(anslaaBytes(60000), 240000)
  const fireMin = anslaaBytes(4 * 60000)
  assert.ok(fireMin > 900000 && fireMin < 1000000)
})

test('ordre 2764: normalisering klemmer punkter, sorterer tid, lofter længde og fjerner ukendt', () => {
  const n = normaliserTalesvar({ durationMs: TALESVAR_MAX_MS + 5000, fokus: '  Brystet op  ', events: [
    { t: 100, k: 'spil', v: 0 }, { t: 50, k: 'pause', v: 1.23456 }, { t: 200, k: 'hack' },
    { t: 300, k: 'pil', p: [[-1, 0.5], [0.33333, 2], [0.9, 0.9]] }, { t: 400, k: 'pen', p: [[0.1, 0.1]] },
  ] })
  assert.equal(n.durationMs, TALESVAR_MAX_MS)
  assert.equal(n.fokus, 'Brystet op')
  assert.deepEqual(n.events.map(e => e.k), ['spil', 'pause', 'pil'])
  assert.equal(n.events[1].t, 100)
  assert.equal(n.events[1].v, 1.235)
  assert.deepEqual(n.events[2].p, [[0, 0.5], [0.333, 1]])
  const mange = normaliserTalesvar({ durationMs: 1000, events: Array.from({ length: TALESVAR_MAX_EVENTS + 10 }, () => ({ t: 1, k: 'ryd' })) })
  assert.equal(mange.events.length, TALESVAR_MAX_EVENTS)
})

test('ordre 2764: afspilning følger coachens spil, frys, tegning og spol', () => {
  const sv = { durationMs: 10000, events: [
    { t: 0, k: 'spil', v: 1 }, { t: 2000, k: 'frys', v: 3 }, { t: 2500, k: 'pil', p: [[0.1, 0.1], [0.5, 0.5]] },
    { t: 5000, k: 'spol', v: 0.5 }, { t: 6000, k: 'linje', p: [[0, 0], [1, 1]] }, { t: 7000, k: 'spil', v: 0.5 },
  ] }
  assert.deepEqual(tilstandVed(sv, 1000), { videoTid: 2, spiller: true, former: [] })
  const frys = tilstandVed(sv, 3000)
  assert.equal(frys.spiller, false); assert.equal(frys.videoTid, 3); assert.equal(frys.former.length, 1)
  assert.equal(tilstandVed(sv, 5500).former.length, 0)
  assert.equal(tilstandVed(sv, 5500).videoTid, 0.5)
  assert.equal(tilstandVed(sv, 6500).former[0].k, 'linje')
  const igen = tilstandVed(sv, 8000)
  assert.equal(igen.spiller, true); assert.equal(igen.videoTid, 1.5); assert.equal(igen.former.length, 0)
})

test('ordre 2764: optageren stempler tid fra start og stopper ved 5 min', () => {
  let nu = 1000
  const o = lavOptager(() => nu)
  o.log('spil', { v: 0 })
  o.start(); o.log('spil', { v: 0 }); nu = 3000; o.log('frys', { v: 2 }); nu = 1000 + TALESVAR_MAX_MS + 9000
  const r = o.stop('Hofterne under')
  assert.equal(r.durationMs, TALESVAR_MAX_MS)
  assert.deepEqual(r.events, [{ t: 0, k: 'spil', v: 0 }, { t: 2000, k: 'frys', v: 2 }])
  assert.equal(r.fokus, 'Hofterne under')
  assert.equal(o.optager, false)
})

test('ordre 2764: fokus til næste pas med samme løft er det nyeste', () => {
  const liste = [
    { lift: 'squat', focus: 'Gammel', created_at: '2026-11-01' }, { lift: 'squat', focus: 'Ny', created_at: '2026-12-01' },
    { lift: 'bench', focus: 'Bænk', created_at: '2026-12-02' },
  ]
  assert.equal(fokusTilLoeft(liste, 'Squat'), 'Ny')
  assert.equal(fokusTilLoeft(liste, 'deadlift'), null)
})
