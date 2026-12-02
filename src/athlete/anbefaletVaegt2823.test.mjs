// Ordre 2823 (Marc 2. dec.): atleten ser samme anbefalede vægt i Dagens pas og Program, også uden coachvægt.
import test from 'node:test'
// Ordre 2827: Dagens pas følger ugedagen, så prøven fastlåser dagen til en mandag (Europe/Copenhagen).
import { mock } from 'node:test'
mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-09T10:00:00Z') })
import assert from 'node:assert/strict'
import { install } from './anbefaletVaegtDom2823.mjs'
install()
const { mount, nodes, text, enableEffects, flushEffects } = await import('./prog5Dom.mjs')
const { default: DagensPasCard } = await import('./DagensPasCard.jsx')
const { default: ProgramUtenFlag } = await import('./ProgramTab.jsx')
const Program = p => ProgramUtenFlag({ entropi2: false, hviledageListe: true, ...p })
const helpers = await import('./ugeHjaelp.js')
const { findDagensPas } = await import('../nextSet.js')

// Sidste gang er tungere (110) end appens forslag (102,5), som i et andet og tungere pas samme uge.
const SIDSTE = { weight: 110, reps: 5, rpe: null }
const FORSLAG = { weight: 102.5, fromRpe: 7, baseWeight: 100 }
const historik = { squat: [{ date: '2026-12-01', sets: [{ set: 1, ...SIDSTE }] }] }
const ovelse = coach => ({ id: 'ex1', name: 'Squat', sets: 3, reps: '5', intensity: 'RPE 8', recommended_weight: coach })
function uge(coach) {
  const session = { id: 's1', title: 'Pas A', weekday: 0, exercises: [ovelse(coach)] }
  const week = { id: 'w1', week_number: 1, start_date: '2026-12-01', sessions: [session] }
  return { week, session }
}
const forslag = (_navn, _intensitet, _reps) => FORSLAG

async function dagensPas(coach, log2Enabled = false) {
  enableEffects()
  const { week } = uge(coach)
  let logInputs = {}
  const props = () => ({ pas: findDagensPas([week], week, []), exerciseHistory: historik, exerciseLogs: [], logInputs,
    setLogInputs: next => { logInputs = typeof next === 'function' ? next(logInputs) : next }, onLogSet() {}, skipSet() {},
    suggestNextWeight: forslag, onOpenSession() {}, todayStr: '2026-12-02', lastLoggedSet: null, onUndoLastSet() {},
    onUpdateLoggedSet() {}, pendingSyncCount: 0, log2Enabled })
  const view = mount(DagensPasCard, props())
  view.render()
  await flushEffects()
  const tree = view.render(props())
  const felt = nodes(tree, n => n.type === 'input' && n.props.placeholder === 'kg')[0].props.value
  return { felt, tekst: text(tree) }
}

function program(coach) {
  const { week } = uge(coach)
  const tree = mount(Program, { ...helpers, allWeeks: [week], currentWeek: week, viewingWeekIdx: 0, athlete: { id: 'synthetic' },
    exerciseLogs: [], pastLogs: [], readinessLog: { readiness_score: 90 }, progOpenSession: 's1', sessionRefs: { current: {} },
    dismissedFeedback: new Set(), feedbackInputs: {}, logInputs: {}, setConfirm: {}, lastLogByExerciseName: { squat: SIDSTE },
    exerciseHistory: historik, exWarmupExpanded: new Set(), exWarmupWeightOverride: {}, warmupChecked: {}, suggestNextWeight: forslag,
    calcWarmupSets: () => [], suggestWarmupOverride: () => null }).render()
  return text(tree)
}

test('uden coachvægt viser feltet, Næste og Forslag det samme tal: appens forslag, ikke sidste gang', async () => {
  const kort = await dagensPas(null)
  assert.equal(kort.felt, '102,5')
  assert.match(kort.tekst, /Næste: 5 reps @ 102,5 kg/)
  assert.match(program(null), /Forslag: 102,5 kg/)
})

test('log2-feltet står på samme tal som Program og Næste', async () => {
  assert.equal((await dagensPas(null, true)).felt, '102,5')
})

test('med coachvægt er det coachens tal i felt, Næste og Program', async () => {
  const kort = await dagensPas(100)
  assert.equal(kort.felt, '100')
  assert.match(kort.tekst, /Næste: 5 reps @ 100 kg/)
  assert.match(program(100), /Anbefalet: 100kg/)
})
