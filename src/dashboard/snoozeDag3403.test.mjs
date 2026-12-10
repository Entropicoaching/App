// ORDRE 3403: "Udsæt 3d/7d" i kalenderens opmærksomhedsliste regnede datoen i
// UTC. Lige efter dansk midnat blev 3 dage til 2 og 7 til 6.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as kalender from './calendarWeekDate.mjs'

test('udsæt tæller danske kalenderdage, også lige efter midnat', () => {
  assert.equal(typeof kalender.snoozeUntilDay, 'function')
  const efterMidnat = new Date('2026-12-08T23:30:00Z') // 9. dec kl. 00:30 dansk tid
  assert.equal(kalender.snoozeUntilDay(3, efterMidnat), '2026-12-12')
  assert.equal(kalender.snoozeUntilDay(7, efterMidnat), '2026-12-16')
  const sommer = new Date('2026-06-30T22:30:00Z') // 1. jul kl. 00:30 dansk tid
  assert.equal(kalender.snoozeUntilDay(3, sommer), '2026-07-04')
  assert.equal(kalender.snoozeUntilDay(3, new Date('2026-12-08T12:00:00Z')), '2026-12-11')
})

test('KalenderView bruger den danske dag til udsæt', () => {
  const kilde = readFileSync(new URL('./KalenderView.jsx', import.meta.url), 'utf8')
  const linje = kilde.split('\n').find(l => l.includes('const snooze ='))
  assert.ok(linje, 'snooze findes')
  assert.match(linje, /snoozeUntilDay\(days\)/)
  assert.doesNotMatch(linje, /toISOString/)
})
