// Ordre 4190: de rene regler bag coachens push. Ingen ur, net eller database.
import test from 'node:test'
import assert from 'node:assert/strict'
import { STANDARD_VALG, STILLE_TIDER, SMERTE_GRAENSER, coachPushBesked, danskTid, iStilleTimer, logRaekker, nytTilCoach, valgFraRaekke } from './coachPushRegler.mjs'

test('4190 regler: standarden er kontakten FRA, alle hændelser til, smerte 6, stille 22 til 07; databasens række og ukendte værdier', () => {
  assert.deepEqual(STANDARD_VALG, { aktiv: false, video: true, besked: true, checkin_smerte: true, smerte_graense: 6, stille_fra: '22:00', stille_til: '07:00' })
  assert.deepEqual(valgFraRaekke(null), STANDARD_VALG)
  assert.deepEqual(valgFraRaekke({ aktiv: true, video: false, smerte_graense: 7, stille_fra: '21:00:00', stille_til: '08:00:00' }),
    { ...STANDARD_VALG, aktiv: true, video: false, smerte_graense: 7, stille_fra: '21:00', stille_til: '08:00' })
  // Ugyldigt bliver standarden: grænse uden for 5 til 8, tid der ikke er en hel time, tekst i stedet for sand/falsk.
  assert.deepEqual(valgFraRaekke({ aktiv: 'ja', smerte_graense: 3, stille_fra: '21:30', stille_til: 'nej' }), STANDARD_VALG)
  assert.deepEqual(SMERTE_GRAENSER, [5, 6, 7, 8])
  assert.equal(STILLE_TIDER.length, 24)
  assert.equal(danskTid('07:00:00'), '07.00')
})

test('4190 regler: stille timer også over midnat; ens tider betyder ingen stille timer', () => {
  assert.equal(iStilleTimer(22 * 60, '22:00', '07:00'), true)
  assert.equal(iStilleTimer(23 * 60 + 59, '22:00', '07:00'), true)
  assert.equal(iStilleTimer(0, '22:00', '07:00'), true)
  assert.equal(iStilleTimer(6 * 60 + 59, '22:00', '07:00'), true)
  assert.equal(iStilleTimer(7 * 60, '22:00', '07:00'), false)
  assert.equal(iStilleTimer(12 * 60, '22:00', '07:00'), false)
  assert.equal(iStilleTimer(13 * 60, '12:00', '14:00'), true)
  assert.equal(iStilleTimer(14 * 60, '12:00', '14:00'), false)
  assert.equal(iStilleTimer(3 * 60, '08:00', '08:00'), false)
  assert.equal(iStilleTimer(NaN, '22:00', '07:00'), false)
  assert.equal(iStilleTimer(60, 'x', '07:00'), false)
})

const fra = '2026-12-13T08:00:00.000Z'
const beskeder = [{ id: 'm1', athlete_id: 'a1', created_at: '2026-12-13T09:00:00.000Z' }, { id: 'm2', athlete_id: 'a9', created_at: '2026-12-13T09:00:00.000Z' },
  { id: 'm3', athlete_id: 'a1', created_at: '2026-12-13T07:00:00.000Z' }]
const videoer = [{ id: 'v1', athlete_id: 'a2', created_at: '2026-12-13T10:00:00.000Z' }]
const checkins = [{ id: 'c1', athlete_id: 'a1', sent_at: '2026-12-13T09:30:00.000Z', pain: 7 }, { id: 'c2', athlete_id: 'a2', sent_at: '2026-12-13T09:30:00.000Z', pain: 5 },
  { id: 'c3', athlete_id: 'a3', sent_at: '2026-12-13T09:30:00.000Z', pain: 8 }, { id: 'c4', athlete_id: 'a2', sent_at: '2026-12-13T09:40:00.000Z', pain: null }]

test('4190 regler: nyt til coachen er kun egne atleter, efter tilmeldingen, smerte på eller over grænsen og ikke sat som set', () => {
  const nyt = nytTilCoach({ valg: { aktiv: true }, beskeder, videoer, checkins, markoerer: { a3: '2026-12-13T09:35:00.000Z' }, fra, atletIds: ['a1', 'a2', 'a3'] })
  assert.deepEqual(nyt.beskeder.map(r => r.id), ['m1'])
  assert.deepEqual(nyt.videoer.map(r => r.id), ['v1'])
  // c2 er smerte 5 (under 6), c3 er sat som set efter afsendelsen, c4 har ingen smerte.
  assert.deepEqual(nyt.checkins.map(r => r.id), ['c1'])
  // Grænse 5 tager c2 med; markøren ældre end afsendelsen holder ikke c3 tilbage.
  const laveste = nytTilCoach({ valg: { smerte_graense: 5 }, beskeder, videoer, checkins, markoerer: { a3: '2026-12-13T09:00:00.000Z' }, fra, atletIds: new Set(['a1', 'a2', 'a3']) })
  assert.deepEqual(laveste.checkins.map(r => r.id), ['c1', 'c2', 'c3'])
  // Hændelser slået fra giver intet af den slags.
  const kunVideo = nytTilCoach({ valg: { besked: false, checkin_smerte: false }, beskeder, videoer, checkins, fra, atletIds: ['a1', 'a2', 'a3'] })
  assert.deepEqual([kunVideo.beskeder, kunVideo.videoer.map(r => r.id), kunVideo.checkins], [[], ['v1'], []])
  assert.deepEqual(logRaekker('coach-1', nyt), [{ coach_id: 'coach-1', kind: 'besked', ref: 'm1' }, { coach_id: 'coach-1', kind: 'video', ref: 'v1' }, { coach_id: 'coach-1', kind: 'checkin', ref: 'c1' }])
  assert.deepEqual(nytTilCoach({ valg: {}, atletIds: [] }), { beskeder: [], videoer: [], checkins: [] })
})

test('4190 regler: ét samlet push uden atletnavne, med tal til ikonet; intet uden nyt', () => {
  assert.equal(coachPushBesked({}), null)
  assert.deepEqual(coachPushBesked({ beskeder: 1 }), { title: 'Entropi · 1 ny', body: '1 ny besked. Tryk for at åbne.', url: '/', tag: 'coach-nyt', badge: 1 })
  assert.deepEqual(coachPushBesked({ beskeder: 2, videoer: 1, checkins: [{ pain: 7 }, { pain: 6 }], aabne: 9 }),
    { title: 'Entropi · 5 nye', body: '2 nye beskeder, 1 video venter på feedback og 2 check-ins med smerte 7/10. Tryk for at åbne.', url: '/', tag: 'coach-nyt', badge: 9 })
  assert.equal(coachPushBesked({ videoer: 2 }).body, '2 videoer venter på feedback. Tryk for at åbne.')
  assert.equal(coachPushBesked({ checkins: [{ pain: 8 }] }).body, '1 check-in med smerte 8/10. Tryk for at åbne.')
  for (const m of [coachPushBesked({ beskeder: 1 }), coachPushBesked({ checkins: [{ pain: 6, athlete_id: 'a1', navn: 'Hemmelig' }] })]) assert.doesNotMatch(JSON.stringify(m), /Hemmelig|athlete/)
})
