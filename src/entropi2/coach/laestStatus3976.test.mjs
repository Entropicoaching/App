// Ordre 3976: appen siger kun "Læst" og "Ikke læst endnu"; coachens seneste svar i Beskeder-listen viser status. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { LAEST, IKKE_LAEST, laestLabel, checkinSetTekst, kostSetTekst, laestNote } from './laestStatus.mjs'
import { seenText } from '../kostplan/coach/ClaudeWeek.mjs'

const ALLE = [
  checkinSetTekst({ checkin: { readAt: '2026-12-13T19:05:00Z' } }), checkinSetTekst({ checkin: { readAt: null } }),
  kostSetTekst({ kost: { seen: 'set', seenOn: '2026-12-14' } }), kostSetTekst({ kost: { seen: 'delvist', seenDays: 3 } }), kostSetTekst({ kost: { seen: 'ikke' } }),
  seenText({ seen: 'set', seenOn: '2026-12-14' }), seenText({ seen: 'delvist', seenDays: 3 }), seenText({ seen: 'ikke' }),
]

test('to formuleringer: Læst og Ikke læst endnu', () => {
  assert.equal(LAEST, 'Læst'); assert.equal(IKKE_LAEST, 'Ikke læst endnu')
  assert.equal(laestLabel('2026-12-14T08:00:00Z'), 'Læst')
  assert.equal(laestLabel(null), 'Ikke læst endnu')
  assert.equal(laestLabel(undefined), 'Ikke læst endnu')
  for (const t of ALLE) { assert.ok(t); assert.match(t, /Læst|Ikke læst endnu/); assert.doesNotMatch(t, /af atleten|Delvist|ikke læst|\bSet\b/) }
})

test('forsidens linje og kostugen bruger samme ord', () => {
  assert.equal(kostSetTekst({ kost: { seen: 'ikke' } }), 'Kostuge: Ikke læst endnu')
  assert.equal(laestNote({ checkin: { readAt: '2026-12-13T19:05:00Z' }, kost: { seen: 'ikke' } }), 'Kostuge: Ikke læst endnu')
  assert.equal(seenText({ seen: 'delvist', seenDays: 3 }), 'Ikke læst endnu (3 af 7 dage læst)')
})

test('Beskeder-listen og videomodalen bruger laestStatus og ingen tredje formulering', () => {
  const liste = readFileSync(new URL('../../dashboard/BeskederTab.jsx', import.meta.url), 'utf8')
  assert.match(liste, /laestLabel\(msg\.read_at\)/)
  assert.match(liste, /readAt \? 'Læst' : 'Ikke læst endnu'/, 'samme ord som LAEST og IKKE_LAEST')
  assert.match(liste, /data-laest-status/)
  assert.doesNotMatch(liste, /' · Læst'/)
  const modal = readFileSync(new URL('../../dashboard/VideoReviewModal.jsx', import.meta.url), 'utf8')
  assert.doesNotMatch(modal, /Læst af atleten/)
  assert.match(modal, />Læst<\/span>/)
})
