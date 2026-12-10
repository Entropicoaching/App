// Ordre 3790 (3775 KONTROL FAIL): én regel "ugen er hel" for coachens Oversigt, Programs statuslinje og atletens Hjem.
// Syntetiske uger: uge 1 med 2 pas, uge 2 som kopi med kun 1 af 2 pas (copyProgramWeeks stoppede halvvejs). Søndag 13. dec.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ugenErHel, halvKopi } from './ugenErHel.mjs'
import { halvKopi as halvKopiOversigt, naesteUgeStatus } from './checkin/NaesteUgeLinje.mjs'
import CoachAtletUgeStatus, { ugeStatusLinje } from './coach/CoachAtletUgeStatus2626.mjs'
import { naesteUgeKlar } from './home/naesteUgeLinje.mjs'
import AthleteHome from './home/AthleteHome.mjs'

const SOENDAG = '2026-12-13'
const now = new Date('2026-12-13T12:00:00Z')
const athlete = Object.freeze({ id: 'synthetic-athlete', name: 'Testfornavn Testefternavn' })
const uge = (id, week_number, start_date, pas = 2, oevelser = 2) => ({ id, athlete_id: athlete.id, week_number, start_date, block_name: 'Blok A', coach_note: 'Note', block_description: null,
  sessions: Array.from({ length: pas }, (_, i) => ({ id: `${id}-s${i}`, title: `Pas ${i + 1}`, session_order: i + 1, weekday: i * 2,
    exercises: Array.from({ length: oevelser }, (_, j) => ({ id: `${id}-s${i}-e${j}`, name: `Øvelse ${j + 1}`, sets: 3, reps: '5', intensity: null, note: null, exercise_order: j + 1 })) })) })
const hel = () => [uge('w1', 1, '2026-12-07'), uge('w2', 2, '2026-12-14')]
const halv = () => [uge('w1', 1, '2026-12-07'), uge('w2', 2, '2026-12-14', 1)]
const hjem = weeks => renderToStaticMarkup(createElement(AthleteHome, { enabled: true, athlete, now, allWeeks: weeks, currentWeek: weeks[0], exerciseLogs: [], setTab: () => {} }))
const program = weeks => renderToStaticMarkup(createElement(CoachAtletUgeStatus, { weeks, day: SOENDAG }))

test('3790: én regel, og Oversigten bruger den samme', () => {
  assert.equal(halvKopiOversigt, halvKopi)
  assert.equal(ugenErHel(halv()[1], halv()), false)
  assert.equal(ugenErHel(hel()[1], hel()), true)
  assert.equal(naesteUgeStatus(halv(), SOENDAG).delvis, true)
  assert.equal(naesteUgeStatus(hel(), SOENDAG).delvis, false)
})

test('3790: Program siger ikke "Ny uge sendt" over en halv uge', () => {
  const linje = ugeStatusLinje(halv(), SOENDAG)
  assert.equal(linje.tone, 'warn')
  assert.doesNotMatch(linje.text, /sendt: programmet dækker/)
  assert.match(linje.text, /Ugen fra 14\. dec\. er kun delvist sendt/)
  assert.match(program(halv()), /data-atletside-ugestatus="warn"/)
})

test('3790: Program siger stadig "Ny uge sendt" over en hel uge', () => {
  assert.deepEqual(ugeStatusLinje(hel(), SOENDAG), { tone: 'ok', text: 'Ny uge sendt: programmet dækker til og med 20. dec.' })
})

test('3790: Hjem lover ikke en halv uge, men en hel', () => {
  assert.equal(naesteUgeKlar({ allWeeks: halv(), currentWeek: halv()[0], now }), null)
  assert.doesNotMatch(hjem(halv()), /Næste uges program er klar/)
  assert.equal(naesteUgeKlar({ allWeeks: hel(), currentWeek: hel()[0], now })?.id, 'w2')
  assert.match(hjem(hel()), /Næste uges program er klar/)
})

test('3790: en halv uge, der er forbi, rører ikke statuslinjen; coachens egen kortere uge med ny blok er hel', () => {
  const gamle = [uge('w1', 1, '2026-11-23'), uge('w2', 2, '2026-11-30', 1), uge('w3', 3, '2026-12-07'), uge('w4', 4, '2026-12-14')]
  assert.equal(ugeStatusLinje(gamle, SOENDAG).tone, 'ok')
  const nyBlok = hel(); nyBlok[1] = { ...uge('w2', 2, '2026-12-14', 1), block_name: 'Blok B' }
  assert.equal(ugenErHel(nyBlok[1], nyBlok), true)
  assert.equal(ugeStatusLinje(nyBlok, SOENDAG).tone, 'ok')
})
