import test from 'node:test'
import assert from 'node:assert/strict'
import { installCoachTabsFixture, expand, text, baseProps, ready } from './coachTabsFixture.mjs'
installCoachTabsFixture()
const { traeningsoverblik, lokalDag } = await import('./AnalyseTab.jsx')
const { default: Analyse } = await import('./AnalyseTab.jsx')

const dag = (n = 0) => { const d = new Date(); d.setDate(d.getDate() + n); return lokalDag(d) }
const uge = (n, id) => ({ id: `w${id}`, week_number: id, start_date: dag(n), sessions: [{ id: `s${id}`, exercises: [{ id: `e${id}`, sets: 1 }] }] })
const sat = (sid, dato) => ({ exercise_id: 'e1', set_number: 1, weight: 100, reps_completed: 1, logged_at: dato, exercises: { name: 'Squat', session_id: sid, sessions: { title: 'Pas' } } })

test('2 uger, 1 pas hver, 1 sæt i dag: tallene hænger sammen', () => {
  const o = traeningsoverblik([uge(-7, 1), uge(-1, 2)], [sat('s2', dag(0))], dag(0))
  assert.equal(o.sessioner4Uger, 1)
  assert.equal(o.sessionerIProgram, 2)
  assert.equal(o.paabegyndt, 1)
  assert.equal(o.dage.size, 1)
})
test('uge i dag plus kommende uge giver Compliance 1/1 og Sessioner i program 1', () => {
  const o = traeningsoverblik([uge(0, 1), uge(7, 2)], [sat('s1', dag(0))], dag(0))
  assert.deepEqual([o.sessionerIProgram, o.paabegyndt, o.sessioner4Uger, o.dage.size], [1, 1, 1, 1])
})
test('en kommende uge tæller ikke med i programmet', () => {
  assert.equal(traeningsoverblik([uge(-7, 1), uge(-1, 2), uge(6, 3)], [], dag(0)).sessionerIProgram, 2)
})
test('sæt i dag tæller som en dag i konsistensen', async () => {
  const props = baseProps({ weeks: ready([uge(-7, 1), uge(-1, 2)]), athleteLogs: ready([sat('s2', `${dag(0)}T00:30:00`)]) })
  const out = text(expand(Analyse(props)))
  assert.match(out, /Træningskonsistens 1\s+dage/)
  assert.match(out, /Sessioner \(4 uger\) 1 /)
  assert.match(out, /Compliance\s+1 \/ 2/)
  assert.match(out, /Sessioner i program/)
  assert.match(out, /påbegyndt ud af pas planlagt til og med i dag/)
})
