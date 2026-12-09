// Ordre 3622: coachens profilhoved (ProfilHoved.jsx:227) viser "Aktiv i dag" ud fra danske kalenderdage,
// ikke ud fra hele 24-timers perioder. Syntetiske tidsstempler, december (UTC+1).
// node --test src/dashboard/sidstSet3622.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatLastSeen } from '../dashboardShared.js'

function vedTid(iso, fn) {
  const gammel = Date.now
  Date.now = () => new Date(iso).getTime()
  try { return fn(new Date(iso)) } finally { Date.now = gammel }
}

test('set i går kl. 23 og vist i dag kl. 8 er ikke "Aktiv i dag"', () => {
  const ls = vedTid('2026-12-09T07:00:00Z', nu => formatLastSeen('2026-12-08T22:00:00Z', nu))
  assert.equal(ls.text, 'Aktiv denne uge')
})

test('set i dag kl. 00:30 og vist kl. 23 er "Aktiv i dag"', () => {
  const ls = vedTid('2026-12-09T22:00:00Z', nu => formatLastSeen('2026-12-08T23:30:00Z', nu))
  assert.equal(ls.text, 'Aktiv i dag')
})

test('antal dage tælles i kalenderdage', () => {
  const ls = vedTid('2026-12-09T07:00:00Z', nu => formatLastSeen('2026-11-30T22:30:00Z', nu))
  assert.equal(ls.text, 'Sidst aktiv: 9 dage siden')
  assert.equal(ls.dotColor, '#4a4844')
})

test('to kalenderdage siden er stadig grøn, tre er gul', () => {
  const to = vedTid('2026-12-09T07:00:00Z', nu => formatLastSeen('2026-12-07T08:00:00Z', nu))
  const tre = vedTid('2026-12-09T07:00:00Z', nu => formatLastSeen('2026-12-06T22:30:00Z', nu))
  assert.equal(to.dotColor, '#6cba6c')
  assert.equal(tre.dotColor, '#c8923a')
})

test('intet eller ugyldigt tidsstempel viser intet', () => {
  assert.equal(formatLastSeen(null), null)
  assert.equal(formatLastSeen('ikke en dato'), null)
})
