import test from 'node:test'
import assert from 'node:assert/strict'
import { sessionComparisons } from './sessionComparison.mjs'
import { sessionComparisonContent } from './sessionComparisonContent.mjs'
import { historyElement } from './historik/exerciseHistoryDom.mjs'
import { historyTestDom } from './historik/historyTestDom.mjs'

const now = Date.parse('2026-11-05T12:00:00Z')
const session = { id: 'session', exercises: [{ id: 'lift', name: 'Løft A', sets: 3, reps: 3 }] }
const p = { enabled: true, athleteId: 'synthetic' }
const row = (extra = {}) => ({ athlete_id: 'synthetic', exercise_id: 'lift', set_number: 1,
  weight: 100, reps_completed: 3, logged_at: '2026-11-04T10:00:00Z', ...extra })
const today = (extra = {}) => row({ logged_at: '2026-11-05T10:00:00Z', ...extra })
const antaget = { note: 'Pas lavet' }
const read = logs => sessionComparisons(session, logs, p, now)

test('antaget saet er ikke tungeste saet, men tæller i volumen', () => {
  const [item] = read([row(), today({ weight: 135 }), today({ set_number: 2, weight: 140, ...antaget })])
  assert.deepEqual(item.current.heaviest, { weight: 135, reps: 3 })
  assert.equal(item.current.count, 2)
  assert.equal(item.current.volume, 135 * 3 + 140 * 3)
})

test('kun antagne saet giver ingen tungeste-linje og ingen fejl', () => {
  const [item] = read([row(), today({ weight: 140, ...antaget })])
  assert.equal(item.current.heaviest, null)
  assert.equal(item.current.volume, 420)
  const doc = historyTestDom().ownerDocument
  const content = sessionComparisonContent((...args) => historyElement(doc, ...args), [item])
  const summary = content.querySelector('summary')
  assert.equal(summary.textContent, 'Løft A')
  assert.doesNotMatch(content.textContent, /Tungeste/)
})

test('antaget saet foer og nu: ingen tungeste-linje fra antaget side', () => {
  const [item] = read([row({ weight: 150, ...antaget }), today()])
  assert.equal(item.before.heaviest, null)
  assert.deepEqual(item.current.heaviest, { weight: 100, reps: 3 })
})
