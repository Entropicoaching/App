// Ordre 3420: i Entropi 2 læste blokkens logstatus kun uger fra den aktive uge og frem,
// så en fuldt logget tidligere uge i samme blok stod som "Ugen er ikke fuldt logget".
import test from 'node:test'
import assert from 'node:assert/strict'
import { install } from './prog3Loader.mjs'
import { mount, nodes, text, enableEffects, flushEffects } from './prog3Dom.mjs'
install()
const { default: Program } = await import('./ProgramTab.jsx')
const helpers = await import('./ugeHjaelp.js')
const session = (id, weekday = 0) => ({ id, weekday, exercises: [{ id: id + '-ex', sets: 2, name: 'Squat', reps: '5' }] })
const week = (id, start, sessions) => ({ id, week_number: Number(id), start_date: start, block_name: 'Styrke', sessions })

test('3420: tidligere uge i blokken får sin logstatus i Entropi 2', async () => {
  enableEffects()
  const allWeeks = [week('1', '2026-03-23', [session('s1')]), week('2', '2026-03-30', [session('s2', 2)]), week('3', '2026-04-06', [session('s3', 1)])]
  // Syntetisk logtabel: uge 1 er fuldt logget. Læseren svarer kun for de uger, den får.
  const table = [1, 2].map(set_number => ({ exercise_id: 's1-ex', set_number, skipped: false }))
  const asked = []
  const p = { ...helpers, allWeeks, currentWeek: allWeeks[1], viewingWeekIdx: 1, athlete: { id: 'synthetic' },
    exerciseLogs: [], pastLogs: [], readinessLog: { readiness_score: 90 }, progOpenSession: null,
    sessionRefs: { current: {} }, dismissedFeedback: new Set(), feedbackInputs: {}, logInputs: {},
    setViewingWeekIdx() {}, setProgOpenSession() {}, fetchPastLogs() {}, setPastLogs() {},
    fetchProgramBlockLogs: async (id, weeks) => {
      asked.push(weeks.map(w => w.id))
      const ids = new Set(weeks.flatMap(w => w.sessions.flatMap(s => s.exercises.map(e => e.id))))
      return table.filter(l => ids.has(l.exercise_id))
    } }
  const view = mount(Program, p)
  view.render(); await flushEffects()
  assert.deepEqual(asked.at(-1), ['1', '2', '3'])
  const weekOne = nodes(view.render(), n => n.type === 'button' && n.props?.['aria-pressed'] !== undefined && nodes(n, c => c.type === 'strong' && text(c) === 'Uge 1').length > 0)
  assert.equal(weekOne.length, 1)
  assert.match(text(weekOne[0]), /Ugen er logget/)
  assert.doesNotMatch(text(weekOne[0]), /ikke fuldt logget/)
})
