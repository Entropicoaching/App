// Ordre 3297: øvelser uden læseligt sætantal tælles som "skriv selv", og sprungne sæt siges højt i stedet for et rent flueben.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EnkelUge from './EnkelUge.mjs'
import { pasStatus } from './enkelPas.mjs'

const squat = { id: 'e1', name: 'Squat', sets: 2, reps: '5', intensity: 'RPE 8', recommended_weight: 80 }
const uden = (id, sets) => ({ id, name: 'Uden antal ' + id, sets, reps: '5', intensity: '', recommended_weight: 60 })
const rpe = () => null
const log = (exercise_id, set_number, skipped = false) => ({ exercise_id, set_number, skipped })
const vis = (session, logs) => renderToStaticMarkup(h(EnkelUge, { week: { sessions: [session] }, exerciseLogs: logs, parsePlannedRpe: rpe, gem: () => true, onRet: () => {} }))

test('pasStatus tæller øvelser med tomt, 0 eller ulæseligt sætantal', () => {
  const ex = ['', null, 0, '3-4', '3x'].map((s, i) => uden('u' + i, s))
  assert.equal(pasStatus({ exercises: ex }, []).udenAntal, 5)
  assert.equal(pasStatus({ exercises: [squat, ...ex] }, []).udenAntal, 5)
  assert.equal(pasStatus({ exercises: [squat] }, []).udenAntal, 0)
})
test('et pas med kun øvelser uden antal viser linjen og ingen knap', () => {
  const html = vis({ id: 's1', title: 'Pas 1', exercises: [uden('u1', ''), uden('u2', '3-4')] }, [])
  assert.doesNotMatch(html, /data-enkel-pas-lavet/)
  assert.match(html, /2 øvelser mangler antal sæt. Dem skriver du selv. Tryk Ret./)
})
test('blandet pas: Pas lavet ✓ og linje om øvelsen uden antal', () => {
  const session = { id: 's2', title: 'Pas 2', exercises: [squat, uden('u1', '3x')] }
  const html = vis(session, [log('e1', 1), log('e1', 2)])
  assert.match(html, /Pas lavet ✓/)
  assert.match(html, /1 øvelse mangler antal sæt. Dem skriver du selv. Tryk Ret./)
})
test('pasStatus tæller sprungne sæt, og visningen siger det', () => {
  const session = { id: 's3', title: 'Pas 3', exercises: [squat] }
  const logs = [log('e1', 1, true), log('e1', 2, true)]
  const st = pasStatus(session, logs)
  assert.equal(st.lavet, true); assert.equal(st.sprunget, 2)
  const html = vis(session, logs)
  assert.match(html, /Pas lavet, 2 sæt sprunget over/)
  assert.doesNotMatch(html, /Pas lavet ✓/)
})
test('uden sprungne sæt står det grønne flueben som før', () => {
  const session = { id: 's4', title: 'Pas 4', exercises: [squat] }
  const html = vis(session, [log('e1', 1), log('e1', 2)])
  assert.match(html, /Pas lavet ✓/); assert.doesNotMatch(html, /sprunget over/)
  assert.equal(pasStatus(session, [log('e1', 1, true), log('e1', 2)]).sprunget, 1)
  assert.match(vis(session, [log('e1', 1, true), log('e1', 2)]), /Pas lavet, 1 sæt sprunget over/)
})
