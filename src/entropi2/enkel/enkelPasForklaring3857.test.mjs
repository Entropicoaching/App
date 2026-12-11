// Ordre 3857: "Pas lavet" siger, hvad den gemmer, og fagsprog (AMRAP) er væk fra enkel visning.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EnkelUge from './EnkelUge.mjs'

const squat = { id: 'e1', name: 'Squat', sets: 3, reps: '5', intensity: 'RPE 8', recommended_weight: 80 }
const amrap = { id: 'e2', name: 'Squat AMRAP', sets: 1, reps: 'AMRAP', intensity: '', recommended_weight: 70 }
const session = { id: 's1', title: 'Pas 1', weekday: 0, exercises: [squat, amrap] }
const rpe = () => null
const log = (exercise_id, set_number) => ({ exercise_id, set_number })
const vis = logs => renderToStaticMarkup(h(EnkelUge, { week: { sessions: [session] }, exerciseLogs: logs, parsePlannedRpe: rpe, gem: () => true, onRet: () => {} }))

test('3857: før passet er lavet står der, hvad knappen gemmer', () => {
  const html = vis([])
  assert.match(html, /Tryk Pas lavet, når du har lavet passet som skrevet\. Så gemmer vi sættene, som de står her\./)
})
test('3857: efter Pas lavet står bekræftelsen og vejen til Ret', () => {
  const html = vis([log('e1', 1), log('e1', 2), log('e1', 3)])
  assert.match(html, /Pas lavet ✓ Sættene er gemt, som de stod i programmet\./)
  assert.match(html, /Har du løftet noget andet\? Tryk Ret\./)
  assert.doesNotMatch(html, /Tryk Pas lavet, når/)
})
test('3857: Ret-knappen hedder Ret kg og gentagelser, og AMRAP står ikke i teksten', () => {
  const html = vis([log('e1', 1), log('e1', 2), log('e1', 3)])
  assert.match(html, />Ret kg og gentagelser</)
  assert.match(html, /1 sæt har ikke et fast antal gentagelser\. Tag så mange du kan, og skriv tallet under Ret/)
  assert.doesNotMatch(html, /\(AMRAP\) skal du/)
})
