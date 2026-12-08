// Ordre 3419: coachens forside læste alle atleters sæt (exercise_logs) og alle uger i ét kald.
// PostgREST giver højst 1000 rækker, så atleter uden for de første 1000 mistede "sidst logget",
// ugens pas og sæt samt "nuværende uge". Læsningen hentes nu side for side.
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

function reader(captured) {
  const noop = () => {}
  return lavLaesninger({
    session: { user: { id: 'syn-coach' } }, coachActions: false, coachMorning: false,
    setAthleteLastLogs: value => { captured.lastLogs = value },
    setWeeklyActivity: value => { captured.week = value },
    setAthleteWeekSummary: value => { captured.weekSummary = value },
    setCoachActionsStatus: noop, setCoachMorningData: noop,
  })
}
function reset(responses) {
  state.calls.length = 0
  state.responses.length = 0
  state.responses.push(...responses)
}
const range = call => call.steps.find(step => step[0] === 'range')?.slice(1)

test('3419: atlet efter de første 1000 sæt får stadig sidst logget', async () => {
  const nu = new Date().toISOString()
  const fuld = Array.from({ length: 1000 }, () => ({ athlete_id: 'syn-a', logged_at: nu }))
  reset([{ data: fuld, error: null }, { data: [{ athlete_id: 'syn-b', logged_at: '2026-11-02T10:00:00Z' }], error: null }])
  const captured = {}
  await reader(captured).fetchAthleteActivityLogs(['syn-a', 'syn-b'])
  assert.equal(captured.lastLogs['syn-b'], '2026-11-02', 'syn-b mangler efter 1000 rækker')
  assert.equal(captured.week['syn-a'].sets, 1000)
  assert.deepEqual(state.calls.map(range), [undefined, [1000, 1999]])
})

test('3419: en sidefejl efterlader ikke et halvt billede som om det var helt', async () => {
  const fuld = Array.from({ length: 1000 }, () => ({ athlete_id: 'syn-a', logged_at: new Date().toISOString() }))
  reset([{ data: fuld, error: null }, { data: null, error: { message: 'syn fejl' } }])
  const captured = {}
  await reader(captured).fetchAthleteActivityLogs(['syn-a', 'syn-b'])
  assert.equal(captured.lastLogs, undefined)
})

test('3419: atlet efter de første 1000 uger får stadig nuværende uge', async () => {
  const fuld = Array.from({ length: 1000 }, (_, i) => ({ athlete_id: 'syn-a', week_number: i + 1, sessions: [] }))
  reset([{ data: fuld, error: null }, { data: [{ athlete_id: 'syn-b', week_number: 4, block_name: 'Syn', start_date: '2026-11-30', sessions: [{ id: 1 }] }], error: null }])
  const captured = {}
  await reader(captured).fetchAthleteWeekSummaries(['syn-a', 'syn-b'])
  assert.equal(captured.weekSummary['syn-b']?.week_number, 4, 'syn-b mangler efter 1000 uger')
})
