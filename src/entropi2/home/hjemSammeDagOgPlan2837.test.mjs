// Ordre 2837: Hjem (Entropi 2) og Dagens pas vælger samme dag og viser samme planlinje.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import AthleteHome from './AthleteHome.mjs'
import { homeModel } from './homeModel.mjs'
import { findDagensPas } from '../../nextSet.js'
import { exerciseViewGroups, planLinjeForGruppe } from '../../exerciseSetView.js'

const athlete = Object.freeze({ id: 'synthetic-athlete', name: 'Testfornavn Testefternavn' })
const now = new Date('2026-11-03T12:00:00Z') // tirsdag
const top = { id: 'a', name: 'Squat (Top)', sets: 1, reps: 3, intensity: '@8', recommended_weight: 150 }
const back = { id: 'b', name: 'Squat (Backoff)', sets: 3, reps: 5, intensity: 'RPE 7', recommended_weight: 130 }
const week = sessions => ({ id: 'synthetic-week', athlete_id: athlete.id, start_date: '2026-11-02', sessions })
const mandag = { id: 'man', weekday: 0, exercises: [{ id: 'm1', name: 'Syntetisk M', sets: 3, reps: 5 }] }
const logs = [{ exercise_id: 'm1', set_number: 1 }] // ufærdigt tidligere pas

test('2837: ufærdigt tidligere pas ændrer ikke dagen; Hjem og Dagens pas viser samme pas og planlinje', () => {
  const w = week([mandag, { id: 'tir', weekday: 1, exercises: [top, back] }])
  const hjem = homeModel({ allWeeks: [w], currentWeek: w, exerciseLogs: logs, now, athlete })
  const dagens = findDagensPas([w], w, logs, now)
  assert.equal(hjem.target.session.id, 'tir')
  assert.equal(dagens.session.id, 'tir')
  const html = renderToStaticMarkup(createElement(AthleteHome, { enabled: true, athlete, now, allWeeks: [w], currentWeek: w, exerciseLogs: logs }))
  const planDagens = planLinjeForGruppe(exerciseViewGroups(dagens.session.exercises)[0])
  assert.equal(planDagens, 'Plan: 1x3 @8 + 3x5 RPE 7')
  assert.ok(html.includes(planDagens), 'Hjem viser samme planlinje')
})

test('2837: er dagens pas klaret, viser Hjem ikke et ugedagsløst pas, ligesom Dagens pas', () => {
  const w = week([{ id: 'tir', weekday: 1, exercises: [{ id: 't1', name: 'Syntetisk T', sets: 1, reps: 5 }] },
    { id: 'fri', weekday: null, exercises: [{ id: 'f1', name: 'Syntetisk F', sets: 1, reps: 5 }] }])
  const klaret = [{ exercise_id: 't1', set_number: 1 }]
  const hjem = homeModel({ allWeeks: [w], currentWeek: w, exerciseLogs: klaret, now, athlete })
  const dagens = findDagensPas([w], w, klaret, now)
  assert.equal(dagens.status, 'done')
  assert.equal(hjem.target, null)
  assert.equal(hjem.kind, 'done')
})
