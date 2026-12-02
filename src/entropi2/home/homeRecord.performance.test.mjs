import test from 'node:test'
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { homeRecord } from './homeRecord.mjs'

function yearFixture(record) {
  const athlete = { id: 'synthetic-performance' }, allWeeks = [], rows = []
  for (let w = 0; w < 52; w++) {
    const start = Date.parse('2026-11-02T00:00:00Z') - (51 - w) * 7 * 86400000
    const week = { id: `week-${w}`, athlete_id: athlete.id, start_date: new Date(start).toISOString().slice(0, 10),
      block_name: 'Styrke', sessions: [] }
    for (let s = 0; s < 3; s++) {
      const session = { id: `session-${w}-${s}`, exercises: [] }
      for (let e = 0; e < 4; e++) {
        const exercise = { id: `exercise-${w}-${s}-${e}`, name: ['Squat', 'Bænkpres', 'Dødløft', 'Roning'][e], sets: 5 }
        session.exercises.push(exercise)
        for (let n = 1; n <= 5; n++) rows.push({ athlete_id: athlete.id, exercise_id: exercise.id, set_number: n,
          weight: record && w === 51 && s === 2 && e === 0 ? 200 : 100, reps_completed: 3, skipped: false,
          logged_at: new Date(start + s * 86400000 + 12 * 3600000 + (e * 5 + n) * 60000).toISOString(),
          exercises: { name: exercise.name, sessions: { weeks: { block_name: 'Styrke' } } } })
      }
      week.sessions.push(session)
    }
    allWeeks.push(week)
  }
  const currentWeek = allWeeks.at(-1), localIds = new Set(currentWeek.sessions.flatMap(s => s.exercises.map(e => e.id)))
  return { props: { enabled: true, athlete, currentWeek, allWeeks, exerciseLogs: rows.filter(r => localIds.has(r.exercise_id)) },
    history: { status: 'ready', complete: true, athleteId: athlete.id, rows }, now: new Date('2026-11-05T12:00:00Z') }
}

// Fixed reference load measured in the same process, interleaved with homeRecord, so machine load hits both alike.
// Quiet machine: homeRecord is about 2 times the reference; code 3 times slower lands near 6.5, above the limit.
const referenceRows = Array.from({ length: 3120 }, (_, i) => ({ key: `k${i % 240}`, at: new Date(1e12 + i * 60000).toISOString(), weight: 100 + i % 7 }))
function referenceLoad() {
  let sum = 0
  for (let pass = 0; pass < 24; pass++) {
    const groups = new Map()
    for (const r of referenceRows) { const list = groups.get(r.key) ?? []; list.push(Date.parse(r.at) + r.weight); groups.set(r.key, list) }
    for (const list of groups.values()) { list.sort((a, b) => a - b); sum += list[0] }
  }
  return sum
}
const median = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]
const MAX_RATIO = 5, ATTEMPTS = 3

for (const record of [false, true]) test(`52 weeks / 3,120 rows, ${record ? 'with' : 'without'} a record: median within ${MAX_RATIO} times a fixed reference load`, t => {
  const f = yearFixture(record)
  assert.equal(f.history.rows.length, 3120)
  let best = Infinity
  for (let attempt = 1; attempt <= ATTEMPTS && best >= MAX_RATIO; attempt++) {
    const samples = [], references = []
    for (let i = 0; i < 9; i++) {
      let start = performance.now()
      referenceLoad()
      references.push(performance.now() - start)
      start = performance.now()
      const result = homeRecord(f.props, f.history, f.now)
      samples.push(performance.now() - start)
      assert.equal(result?.weight ?? null, record ? 200 : null)
    }
    const ratio = median(samples) / median(references)
    t.diagnostic(`attempt ${attempt}: homeRecord median=${median(samples).toFixed(2)} ms, reference median=${median(references).toFixed(2)} ms, ratio=${ratio.toFixed(2)}`)
    best = Math.min(best, ratio)
  }
  assert.ok(best < MAX_RATIO, `best ratio ${best.toFixed(2)} (limit ${MAX_RATIO})`)
})
