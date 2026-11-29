import test from 'node:test'
import assert from 'node:assert/strict'
import { install } from './staevneLoader.mjs'
import { mount, text } from './staevneDom.mjs'
install()
const { default: Tab } = await import('./StaevnedagTab.jsx')
const props = meetResults => ({ athlete: { id: 'synthetic', name: 'Testatlet' }, hasMeetPlan: false, coachAthleteId: null,
  meetAttempts: {}, meetType: 'sbd', meetPlanNotes: '', meetResults, setMeetAttempts() {}, setAthlete() {}, setMeetType() {}, showFlash() {} })
const count = (s, re) => (s.match(re) || []).length
test('tidligere stævner viser kropsvægt og trimmet note under stævnet', () => {
  const t = text(mount(Tab, props([
    { id: 'a', meet_date: '2026-03-14', meet_name: 'Syntetisk A', squat: 180, bench: 120, deadlift: 220, total: 520, bodyweight: 82.4, notes: '  God dag, rolig opvarmning  ' },
    { id: 'b', meet_date: '2026-09-20', meet_name: 'Syntetisk B', total: 400, bodyweight: 0, notes: '   ' },
    { id: 'c', meet_date: '2026-10-01', meet_name: 'Syntetisk C', total: 410, bodyweight: null, notes: null },
  ])).render())
  assert.equal(count(t, /Kropsvægt 82,4 kg/g), 1)
  assert.equal(count(t, /Kropsvægt/g), 1)
  assert.equal(count(t, /God dag, rolig opvarmning/g), 1)
  assert.doesNotMatch(t, /\s{2}God dag|opvarmning\s{2}/)
})
