// Ordre 3284: "Pas lavet" springer sæt uden reps-tal (AMRAP, frit) over uden fejl og viser passet som lavet.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EnkelUge from './EnkelUge.mjs'
import { planlagteSaet, pasStatus, lavPasLavet } from './enkelPas.mjs'

const squat = { id: 'e1', name: 'Squat', sets: 3, reps: '5', intensity: 'RPE 8', recommended_weight: 80 }
const amrap = { id: 'e2', name: 'Squat AMRAP', sets: 1, reps: 'AMRAP', intensity: '', recommended_weight: 70 }
const session = { id: 's1', title: 'Pas 1', weekday: 0, exercises: [squat, amrap] }
const rpe = () => null
const log = (exercise_id, set_number) => ({ exercise_id, set_number })

test('planlagteSaet gemmer kun sæt med reps-tal', () => {
  const saet = planlagteSaet(session, [], rpe)
  assert.equal(saet.length, 3)
  assert.ok(saet.every(s => s.exerciseId === 'e1' && s.input.reps === '5'))
})
test('pasStatus: lavet når alle sæt med tal er logget, AMRAP mangler stadig', () => {
  assert.deepEqual(pasStatus(session, []).lavet, false)
  const st = pasStatus(session, [log('e1', 1), log('e1', 2), log('e1', 3)])
  assert.equal(st.lavet, true)
  assert.equal(st.skrivSelv, 1)
  assert.equal(pasStatus(session, [log('e1', 1), log('e1', 2), log('e1', 3), log('e2', 1)]).skrivSelv, 0)
})
test('visning: Pas lavet ✓ og kort linje om AMRAP efter at tallene er gemt', () => {
  const logs = [log('e1', 1), log('e1', 2), log('e1', 3)]
  const html = renderToStaticMarkup(h(EnkelUge, { week: { sessions: [session] }, exerciseLogs: logs, parsePlannedRpe: rpe, gem: () => true, onRet: () => {} }))
  assert.match(html, /Pas lavet ✓/)
  assert.match(html, /1 sæt \(AMRAP\) skal du skrive selv under Ret/)
  assert.match(html, /data-enkel-ret/)
})
test('et pas med kun AMRAP viser linjen og ingen knap', () => {
  const kun = { id: 's2', title: 'Pas 2', exercises: [amrap] }
  const html = renderToStaticMarkup(h(EnkelUge, { week: { sessions: [kun] }, exerciseLogs: [], parsePlannedRpe: rpe, gem: () => true, onRet: () => {} }))
  assert.doesNotMatch(html, /data-enkel-pas-lavet/)
  assert.match(html, /skal du skrive selv under Ret/)
})
test('lavPasLavet gemmer 3 sæt uden fejl', async () => {
  const gemt = []
  // Ordre 3689: falsk ur uden rigtig tid; ventetiden udløses af prøven, som så venter på status.
  const udloes = []
  const timers = { setTimeout: fn => { udloes.push(fn); return udloes.length }, clearTimeout() {} }
  const ctl = lavPasLavet({ gem: s => { gemt.push(s); return true }, timers })
  ctl.tryk('s1', planlagteSaet(session, [], rpe))
  udloes.splice(0).forEach(fn => fn())
  for (let i = 0; i < 1000 && ctl.status('s1') !== 'gemt'; i++) await new Promise(r => setImmediate(r))
  assert.equal(gemt.length, 3); assert.equal(ctl.status('s1'), 'gemt')
})
