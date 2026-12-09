// 3474: måling af tidszone og dag. Atletens "i dag" (calendarDay) og godkendelsens dag (approvalTime) er begge
// dansk tid, så en rettelse lige efter midnat gælder samme dag, vinter som sommer. Syntetisk, ingen database.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createPlanAdapter } from './planAdapter.mjs'
import { calendarDay } from '../../calendarDate.js'
import { historyFixture, athleteId, uuid } from './dailyReference.fixture.mjs'

for (const [navn, nu, godkendt] of [
  ['vinter', '2026-11-06T23:10:00Z', '2026-11-06T23:05:00Z'],
  ['sommer', '2026-07-14T22:10:00Z', '2026-07-14T22:05:00Z'],
  ['dag før sommertid', '2026-03-28T23:10:00Z', '2026-03-28T23:05:00Z'],
]) test(`3474: rettelse godkendt efter dansk midnat gælder atletens i dag (${navn})`, async () => {
  const today = calendarDay(new Date(nu))
  assert.notEqual(today, nu.slice(0, 10))
  const f = historyFixture()
  f.plan(1, '2026-01-01'); f.version(10, uuid(1), '2026-01-01'); f.approve(10, uuid(1), '2026-01-01T10:00:00Z')
  f.version(11, uuid(1), today, 2, 137, 0); f.approve(11, uuid(1), godkendt)
  const plan = await createPlanAdapter({ enabled: true, client: f.client, athleteId, date: today }).loadActive()
  assert.equal(plan.revision, uuid(11))
})
