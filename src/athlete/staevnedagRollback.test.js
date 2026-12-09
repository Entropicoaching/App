import test from 'node:test'
import assert from 'node:assert/strict'
import { install } from './staevneLoader.mjs'
import { mount, nodes, text, supabase } from './staevneDom.mjs'
install()
const { default: Tab } = await import('./StaevnedagTab.jsx')
function setup(rpc) {
  supabase.rpc = rpc
  const state = { attempts: { squat: [{ w: '100', r: null }, { w: '105', r: null }, { w: '110', r: null }], bench: [], deadlift: [] }, flash: [], athlete: { id: 'synthetic' } }
  const props = () => ({ athlete: state.athlete, hasMeetPlan: true, coachAthleteId: null, meetAttempts: state.attempts, meetType: 'sbd',
    meetPlanNotes: '', meetResults: [], setMeetAttempts: f => { state.attempts = typeof f === 'function' ? f(state.attempts) : f },
    setAthlete: f => { state.athlete = typeof f === 'function' ? f(state.athlete) : f }, setMeetType() {}, showFlash: (m, k) => state.flash.push([m, k]) })
  const app = mount(Tab, props())
  const tick = () => nodes(app.render(props()), n => n.type === 'button' && text(n).trim() === '✓')[0]
  return { state, tick }
}
test('serverfejl ruller stævnemarkeringen tilbage og viser en besked', async () => {
  const { state, tick } = setup(async () => ({ error: { message: 'syntetisk fejl' } }))
  await tick().props.onClick()
  assert.equal(state.attempts.squat[0].r, null)
  assert.equal(state.flash.length, 1)
  assert.equal(state.flash[0][1], 'error')
  await tick().props.onClick()
  assert.equal(state.attempts.squat[0].r, null)
  assert.equal(state.flash.length, 2)
})
test('succes beholder markeringen som før', async () => {
  const { state, tick } = setup(async () => ({ error: null }))
  await tick().props.onClick()
  assert.equal(state.attempts.squat[0].r, 'good')
  assert.equal(state.flash.length, 0)
  assert.equal(state.athlete.squat, 100)
})
