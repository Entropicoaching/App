// Ordre 2825: delt harness til DOM-prøven (syntetisk uge: topsæt + backoff, interval-reps, RPE-interval, sidste gang med andre reps).
import { install } from './anbefaletVaegtDom2823.mjs'
install()
const { mount, nodes, text, enableEffects, flushEffects } = await import('./prog5Dom.mjs')
const { default: DagensPasCard } = await import('./DagensPasCard.jsx')
const { default: ProgramUtenFlag } = await import('./ProgramTab.jsx')
const Program = p => ProgramUtenFlag({ entropi2: false, hviledageListe: true, ...p })
const helpers = await import('./ugeHjaelp.js')
const { findDagensPas } = await import('../nextSet.js')
const historik = { squat: [{ date: '2026-12-01', sets: [{ set: 1, weight: 100, reps: 9, rpe: null }] }], 'ben press': [{ date: '2026-12-01', sets: [{ set: 1, weight: 50, reps: 12, rpe: 8 }] }] }
const exs = [
  { id: 'a', name: 'Squat (Top)', sets: 1, reps: '3', intensity: '@8' },
  { id: 'b', name: 'Squat (Backoff)', sets: 3, reps: '5', intensity: 'RPE 7' },
  { id: 'c', name: 'Ben press', sets: 3, reps: '8-10', intensity: 'RPE 7-8' },
]
const week = { id: 'w1', week_number: 1, start_date: '2026-12-01', sessions: [{ id: 's1', title: 'Pas A', weekday: 0, exercises: exs }] }
export async function kort(logs = []) {
  enableEffects()
  let logInputs = {}
  const props = () => ({ pas: findDagensPas([week], week, logs), exerciseHistory: historik, exerciseLogs: logs, logInputs,
    setLogInputs: n => { logInputs = typeof n === 'function' ? n(logInputs) : n }, onLogSet() {}, skipSet() {},
    suggestNextWeight: () => null, onOpenSession() {}, todayStr: '2026-12-02', lastLoggedSet: null, onUndoLastSet() {},
    onUpdateLoggedSet() {}, pendingSyncCount: 0, log2Enabled: false })
  const v = mount(DagensPasCard, props()); v.render(); await flushEffects()
  return text(v.render(props()))
}
export function program() {
  return text(mount(Program, { ...helpers, allWeeks: [week], currentWeek: week, viewingWeekIdx: 0, athlete: { id: 'synthetic' },
    exerciseLogs: [], pastLogs: [], readinessLog: { readiness_score: 90 }, progOpenSession: 's1', sessionRefs: { current: {} },
    dismissedFeedback: new Set(), feedbackInputs: {}, logInputs: {}, setConfirm: {}, lastLogByExerciseName: { squat: { weight: 100, reps: 9 } },
    exerciseHistory: historik, exWarmupExpanded: new Set(), exWarmupWeightOverride: {}, warmupChecked: {}, suggestNextWeight: () => null,
    calcWarmupSets: () => [], suggestWarmupOverride: () => null }).render())
}
// Forudfyldt reps-felt for en enkelt Squat-række med den givne reps-ordination (sidste gang: 9 reps).
export async function forudfyldReps(reps) {
  enableEffects()
  const uge = { id: 'w2', week_number: 1, start_date: '2026-12-01', sessions: [{ id: 's2', title: 'Pas B', weekday: 0, exercises: [{ id: 'z', name: 'Squat', sets: 3, reps, intensity: 'RPE 8' }] }] }
  let logInputs = {}
  const props = () => ({ pas: findDagensPas([uge], uge, []), exerciseHistory: historik, exerciseLogs: [], logInputs,
    setLogInputs: n => { logInputs = typeof n === 'function' ? n(logInputs) : n }, onLogSet() {}, skipSet() {},
    suggestNextWeight: () => null, onOpenSession() {}, todayStr: '2026-12-02', lastLoggedSet: null, onUndoLastSet() {},
    onUpdateLoggedSet() {}, pendingSyncCount: 0, log2Enabled: false })
  const v = mount(DagensPasCard, props()); v.render(); await flushEffects()
  const tree = v.render(props()); if (process.env.DBG) console.log(text(tree))
  return nodes(tree, n => n.type === 'input' && n.props['aria-label']?.startsWith('Reps, sæt'))[0]?.props.value
}
