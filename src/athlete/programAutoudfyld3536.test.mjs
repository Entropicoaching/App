// Ordre 3536: Auto-udfyld kun i den aktuelle uge, og blokkens logstatus bevares efter et sæt.
// Kun syntetiske data; syntetisk React og ingen backend (prog3Dom).
import test from 'node:test'
import assert from 'node:assert/strict'
import { install } from './prog3Loader.mjs'
import { mount, nodes, text, enableEffects, flushEffects } from './prog3Dom.mjs'
import { programQolFixture } from './programQolFixture.mjs'
install()
const { default: Program } = await import('./ProgramTab.jsx')
enableEffects()

const autoudfyld = tree => nodes(tree, n => n.type === 'button' && text(n).trim() === 'Auto-udfyld')
const naestePas = tree => nodes(tree, n => n.type === 'button' && 'data-program-next' in n.props).map(text)

// Fund 5: sessionActions havde intet isCurrentWeek-tjek, så Auto-udfyld kunne skrive sæt i en kommende uge.
test('Auto-udfyld vises kun i den aktuelle uge, ikke i kommende eller tidligere uger', async () => {
  for (const entropi2 of [true, false]) {
    const aktuel = mount(Program, programQolFixture({ entropi2 }))
    assert.equal(autoudfyld(aktuel.render()).length, 2, 'aktuel uge har Auto-udfyld på begge pas')
    for (const viewingWeekIdx of [2, 0]) {
      const tree = mount(Program, programQolFixture({ entropi2, viewingWeekIdx })).render()
      assert.equal(autoudfyld(tree).length, 0, `uge ${viewingWeekIdx} må ikke have Auto-udfyld`)
    }
  }
})

// Fund 6: effekten satte blokkens logstatus til null efter hvert logget sæt, så "Næste pas" forsvandt kort.
test('Næste pas i næste uge står fast, mens logstatus hentes igen efter et sæt', async () => {
  const uge1Logget = [
    { exercise_id: 'ex-1-0', set_number: 1, weight: 100, reps_completed: 5, skipped: false },
    { exercise_id: 'ex-1-1', set_number: 1, weight: 100, reps_completed: 5, skipped: false },
  ]
  let kald = 0
  const fetchProgramBlockLogs = () => (++kald === 1 ? Promise.resolve([]) : new Promise(() => {}))
  const p = programQolFixture({ exerciseLogs: uge1Logget, fetchProgramBlockLogs })
  const screen = mount(Program, p)
  screen.render(); await flushEffects()
  assert.deepEqual(naestePas(screen.render()), ['Næste pas · Pas 2-0'])
  screen.render({ ...p, exerciseLogs: [...uge1Logget] }); await flushEffects()
  assert.equal(kald, 2, 'status hentes igen efter sættet')
  assert.deepEqual(naestePas(screen.render()), ['Næste pas · Pas 2-0'])
})
