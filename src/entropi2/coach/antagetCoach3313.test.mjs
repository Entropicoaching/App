// Ordre 3313: et sæt gemt med "Pas lavet" (3255/3285) er planens kg, ikke et løft.
// Coachens evaluering, planlægning, ugesammenligning, søvnparring, atletens blokfremgang og
// øvelseshistorikken regner ingen e1RM af det. Passet tæller stadig som gjort og i volumen.
import test from 'node:test'
import assert from 'node:assert/strict'
import { weekEvaluation } from './evaluering/evaluationModel.mjs'
import { syntheticWeek } from './evaluering/syntheticFixture.mjs'
import { planGrundlag } from './planlaegning/planGrundlag.mjs'
import { fixture as planFixture, today as planToday } from './planlaegning/syntheticFixture.mjs'
import { compareWeeks } from './sammenlign/compareWeeks.mjs'
import { fixture as compareFixture, today as compareToday } from './sammenlign/syntheticFixture.mjs'
import { buildSleepOverview } from '../tracking/soevn/sleepModel.mjs'
import { fixture as sleepFixture, readiness, quality, set as sleepSet } from '../tracking/soevn/sleepFixtures.mjs'
import { exerciseHistory } from '../session/historik/exerciseHistory.mjs'
import { exerciseHistoryContent } from '../session/historik/exerciseHistoryContent.mjs'
import { install } from '../../fremgangLoader.mjs'
install()
const { compareBlocks } = await import('../../blokFremgang.mjs')
const { options, log: blokLog } = await import('../../fremgangFixtures.mjs')

const PAS = 'Pas lavet'
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`)
const e1 = (kg, reps) => kg * (1 + reps / 30)

test('evaluering: ugens top-e1RM tager ikke det antagne sæt med, men sættet tæller som gjort', () => {
  const p = syntheticWeek()
  p.training.rows = [
    { ...p.training.rows[0], note: null, weight: 100, reps_completed: 3 },
    { ...p.training.rows[1], skipped: false, weight: 140, reps_completed: 3, note: PAS },
    p.training.rows[2],
  ]
  const t = weekEvaluation(p).training
  close(t.lifts[0].value, e1(100, 3))
  assert.equal(t.sets, 3)
})

test('planlægning: blokkens e1RM pr. uge springer det antagne sæt over, tonnagen beholder det', () => {
  const p = planFixture(4)
  const rows = p.logs.rows
  rows[6] = { ...rows[6], weight: 200, note: PAS } // fjerde uge, sæt 1: antaget
  rows[7] = { ...rows[7], weight: 110 }
  rows[4] = { ...rows[4], weight: 110 }; rows[5] = { ...rows[5], weight: 110 }
  const point = weekIndex => planGrundlag(p, planToday).lifts[0].points[weekIndex]
  close(point(2).e1rm, e1(110, 3))
  close(point(3).e1rm, e1(110, 3))
  assert.equal(point(3).tonnage, (200 + 110) * 3)
  assert.equal(point(3).sets, 2)
})

test('planlægning: en uge med kun antagne sæt har ingen e1RM', () => {
  const p = planFixture(4)
  p.logs.rows = p.logs.rows.map(r => r.exercise_id === 'e1' ? { ...r, weight: 300, note: PAS } : r)
  const point = planGrundlag(p, planToday).lifts[0].points[1]
  assert.equal(point.e1rm, null)
  assert.equal(point.sets, 2)
})

test('ugesammenligning: e1RM og RPE følger kun rigtige sæt', () => {
  const p = compareFixture()
  p.second.training.rows[0] = { ...p.second.training.rows[0], weight: 200, note: PAS }
  const m = compareWeeks(p, compareToday)
  const rpe = m.metrics.find(r => r.key === 'rpe'), sets = m.metrics.find(r => r.key === 'sets')
  assert.equal(sets.second, 2)
  assert.equal(rpe.second, 9)
  assert.ok(m.lifts.every(l => l.second == null || l.second < e1(200, 5)))
})

test('søvn: parret pas viser ikke e1RM af det antagne sæt', () => {
  const data = sleepFixture(); data.readinessRows = [readiness(0)]; data.qualityRows = [quality(0)]
  data.exerciseLogs = [sleepSet(0, { weight: 100 }), sleepSet(0, { id: 'synthetic-pas', set_number: 2, weight: 200, note: PAS })]
  const s = buildSleepOverview(data, { enabled: true, weeks: 6 }).sessions[0]
  assert.equal(s.sets, 2)
  assert.deepEqual(s.performance.map(p => p.e1rm), [e1(100, 3)])
})

test('atletens blokfremgang: antaget sæt er ikke blokkens bedste', () => {
  const antaget = blokLog(4, '2026-10-27', 300, 0, { note: PAS })
  const real = blokLog(4, '2026-10-26', 112, 0)
  const logs = [...options.logs.filter(l => l.weight !== 115), real, antaget]
  const lift = compareBlocks({ ...options, logs }).lifts[0]
  assert.equal(lift.status, 'ready')
  assert.equal(lift.now.weight, 112)
  assert.deepEqual(lift.counts, [2, 2])
})

const historyRows = () => [
  { id: 'a', athlete_id: 'x', exercise_id: 'ex', set_number: 1, logged_at: '2026-10-28T10:00:00Z', weight: 100, reps_completed: 5, rpe_actual: 8 },
  { id: 'b', athlete_id: 'x', exercise_id: 'ex', set_number: 1, logged_at: '2026-10-29T10:00:00Z', weight: 140, reps_completed: 5, note: PAS },
]
const historyInput = () => ({ enabled: true, athleteId: 'x', exerciseId: 'ex', exerciseName: 'Squat', logs: historyRows(), now: Date.parse('2026-11-04T12:00:00Z') })
const text = n => n == null || n === false ? '' : typeof n === 'string' ? n : Array.isArray(n) ? n.map(text).join('') : text(n.children)
const h = (type, props, ...children) => ({ type, props, children })

test('historik: passet vises som antaget uden e1RM og uden for kurven', () => {
  const m = exerciseHistory(historyInput())
  assert.equal(m.status, 'ready')
  assert.equal(m.sets.length, 2)
  const antaget = m.sets.find(s => s.weight === 140), rigtigt = m.sets.find(s => s.weight === 100)
  assert.equal(antaget.antaget, true); assert.equal(antaget.e1rm, null)
  assert.ok(!rigtigt.antaget); close(rigtigt.e1rm, e1(100, 5))
  assert.deepEqual(m.curve.map(c => c.day), ['2026-10-28'])
  assert.match(text(exerciseHistoryContent(h, historyInput())), /140 kg × 5.*gemt med Pas lavet/)
})

test('historik: kun antagne sæt giver ingen kurve og ingen fejl', () => {
  const input = historyInput(); input.logs = [input.logs[1]]
  const m = exerciseHistory(input)
  assert.equal(m.status, 'ready'); assert.deepEqual(m.curve, [])
  assert.doesNotMatch(text(exerciseHistoryContent(h, input)), /Estimeret 1RM \(kg\)/)
})
