import test from 'node:test'
import assert from 'node:assert/strict'
import { mountExistingTracker } from './trackerAdapter.mjs'
import { syntheticHost, flush } from '../../nutrition/synthetic-dom.mjs'
import { athleteId, date } from './day.fixture.mjs'

// 3817 (KONTROL FAIL): Kost i dag og kostvanekortet viser "Hent igen", hvis trackeren har load().
// Den rigtige tracker (cleanup.checkin) skal have den, ellers mangler knappen uden net. Kun syntetiske data.
test('3817: den rigtige tracker kan hente kostloggen igen efter en læsefejl', async t => {
  let fail = true, loads = 0
  const cleanup = mountExistingTracker(syntheticHost(), { enabled: true, athlete: { id: athleteId, kcal_target: 2000, protein_target: 140 }, date,
    clock: () => new Date(date + 'T12:00:00+01:00'),
    contracts: { async load() { loads++; if (fail) throw new TypeError('Failed to fetch'); return [] }, async save() { return true } },
    storage: { getItem() { return null }, setItem() {} } })
  t.after(cleanup)
  await flush()
  const tracker = cleanup.checkin
  assert.equal(tracker.snapshot().phase, 'load-error')
  assert.equal(typeof tracker.load, 'function', 'Hent igen har noget at kalde')
  fail = false
  await tracker.load(); await flush()
  assert.equal(loads, 2)
  assert.equal(tracker.snapshot().phase, 'ready')
  assert.equal(tracker.snapshot().loaded, true)
})
