// Ordre 3738: en fejlet kost- eller traeningslaesning skjuler ikke vaegt og dagsform i ugeevalueringen.
// Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readAnalyseWeek, analyseWeekSnapshot } from './analyseUgeData.mjs'
import { evaluateCoachWeek } from '../entropi2/tracking/coachuge/evaluate.mjs'
import { AnalyseWeekContent } from './AnalyseUgeevaluering.mjs'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement as h } from 'react'

const scope = { coachId: 'synthetic-coach', athleteId: 'synthetic-athlete', asOf: '2026-11-14' }
const weights = Array.from({ length: 14 }, (_, i) => ({ id: `w${i}`, athlete_id: scope.athleteId,
  logged_at: `2026-11-${String(i + 1).padStart(2, '0')}`, weight: i < 7 ? 80 : 82 }))
const client = failing => ({ from(table) {
  const query = Object.fromEntries(['select', 'eq', 'gte', 'lte', 'lt', 'order', 'limit'].map(m => [m, () => query]))
  query.then = (yes, no) => Promise.resolve(failing.includes(table) ? { error: { message: 'x' }, data: null }
    : { data: table === 'weight_logs' ? weights : [] }).then(yes, no)
  return query
} })

test('fejl i nutrition: vaegt vises stadig og kost faar dansk fejllinje', async () => {
  const batch = await readAnalyseWeek(client(['meal_logs']), scope)
  const snapshot = analyseWeekSnapshot(batch)
  assert.equal(snapshot.state, 'ready')
  assert.deepEqual(snapshot.failedDomains, ['nutrition'])
  assert.ok(evaluateCoachWeek({ enabled: true, data: snapshot }).flags.some(f => f.id === 'weight'))
  const html = renderToStaticMarkup(h(AnalyseWeekContent, { enabled: true, athleteId: scope.athleteId, asOf: scope.asOf, batch }))
  assert.match(html, /Kost kunne ikke læses denne uge\./)
})
test('fejl i traening: samme', async () => {
  const snapshot = analyseWeekSnapshot(await readAnalyseWeek(client(['exercise_logs']), scope))
  assert.equal(snapshot.state, 'ready')
  assert.deepEqual(snapshot.failedDomains, ['training'])
})
test('fejl i vaegt eller dagsform giver stadig fejl', async () => {
  for (const t of ['weight_logs', 'readiness_logs'])
    assert.equal(analyseWeekSnapshot(await readAnalyseWeek(client([t]), scope)).state, 'error')
})
