// Ordre 3495: Entropi 2 (coachActions tændt) mærkede aktivitetslæsningen 'partial' ved 1000 rækker,
// også efter at 3419 havde hentet resten side for side. Så blev logs.complete falsk, og
// ugerapportens træningslinje forsvandt for hele rosteren. En læsning, der er hentet helt, er komplet.
import './testLoader.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { state } from './synthetic.mjs'
registerHooks({ resolve(specifier, context, next) {
  if (specifier === '../danskDato.js' && context.parentURL?.endsWith('/laesninger.js'))
    return { url: new URL('../danskDato.js', import.meta.url).href, shortCircuit: true }
  return next(specifier, context)
} })
const { lavLaesninger } = await import('./laesninger.js')
const { activityDay } = await import('./coachInactive.mjs')
const { adaptCoachState } = await import('../entropi2/coach/coachModel.mjs')

function reader(captured) {
  let status = {}
  captured.status = () => status
  return lavLaesninger({
    session: { user: { id: 'syn-coach' } }, coachActions: true, coachMorning: false,
    setAthleteLastLogs: value => { captured.lastLogs = value },
    setWeeklyActivity: () => {}, setCoachMorningData: () => {},
    setCoachActionsStatus: update => { status = typeof update === 'function' ? update(status) : update },
  })
}
function reset(responses) {
  state.calls.length = 0
  state.responses.length = 0
  state.responses.push(...responses)
}
const row = (athlete_id, logged_at) => ({ athlete_id, logged_at, skipped: false, exercises: { sessions: { id: athlete_id + '-s1' } } })
const logsFor = (activity, ids) => adaptCoachState({
  session: { user: { id: 'syn-coach' } },
  readContext: { coachId: 'syn-coach', day: activityDay(), athleteIds: ids },
  athletes: ids.map(id => ({ id, name: 'Syn ' + id })),
  coachActionsStatus: { activity },
}).logs

test('3495: over 1000 sæt hentet helt er komplet, så træningslinjen bliver', async () => {
  const nu = new Date().toISOString()
  reset([{ data: Array.from({ length: 1000 }, () => row('syn-a', nu)), error: null }, { data: [row('syn-b', nu)], error: null }])
  const captured = {}
  await reader(captured).fetchAthleteActivityLogs(['syn-a', 'syn-b'])
  const activity = captured.status().activity
  assert.equal(activity.state, 'ready', 'fuldt hentet læsning blev mærket ' + activity.state)
  assert.equal(activity.rows.length, 1001)
  const logs = logsFor(activity, ['syn-a', 'syn-b'])
  assert.equal(logs.complete, true, 'ugerapporten får ikke en komplet træningskilde')
})

test('3495: lille roster er uændret ready og komplet', async () => {
  const nu = new Date().toISOString()
  reset([{ data: [row('syn-a', nu), row('syn-b', nu)], error: null }])
  const captured = {}
  await reader(captured).fetchAthleteActivityLogs(['syn-a', 'syn-b'])
  const activity = captured.status().activity
  assert.equal(activity.state, 'ready')
  assert.equal(state.calls.length, 1)
  assert.equal(logsFor(activity, ['syn-a', 'syn-b']).complete, true)
})

test('3495: læsning over loftet er stadig partial og ikke komplet', async () => {
  const nu = new Date().toISOString()
  const side = Array.from({ length: 1000 }, () => row('syn-a', nu))
  reset(Array.from({ length: 20 }, () => ({ data: side, error: null })))
  const captured = {}
  await reader(captured).fetchAthleteActivityLogs(['syn-a'])
  const activity = captured.status().activity
  assert.equal(activity.state, 'partial')
  assert.equal(logsFor(activity, ['syn-a']).complete, false)
})

test('3495: en sidefejl er en fejl, ikke en komplet kilde', async () => {
  const nu = new Date().toISOString()
  reset([{ data: Array.from({ length: 1000 }, () => row('syn-a', nu)), error: null }, { data: null, error: { message: 'syn fejl' } }])
  const captured = {}
  await reader(captured).fetchAthleteActivityLogs(['syn-a'])
  assert.equal(captured.status().activity.state, 'error')
})
