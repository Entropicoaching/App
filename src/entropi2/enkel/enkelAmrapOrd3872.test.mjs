// Ordre 3872: den enkle uge siger det på almindeligt dansk, ikke med fagordet AMRAP.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EnkelUge from './EnkelUge.mjs'

const amrap = { id: 'e2', name: 'Squat AMRAP', sets: 1, reps: 'AMRAP', intensity: '', recommended_weight: 70 }
const rpe = () => null

test('3872: linjen om sæt uden fast antal er på almindeligt dansk og uden (AMRAP)', () => {
  const session = { id: 's1', title: 'Pas 1', exercises: [amrap] }
  const html = renderToStaticMarkup(h(EnkelUge, { week: { sessions: [session] }, exerciseLogs: [], parsePlannedRpe: rpe, gem: () => true, onRet: () => {} }))
  const linje = html.match(/data-enkel-skriv-selv[^>]*>([^<]*)</)?.[1] ?? ''
  assert.equal(linje, '1 sæt har ikke et fast antal gentagelser. Tag så mange du kan, og skriv tallet under Ret')
  assert.doesNotMatch(linje, /\(AMRAP\)/)
})
