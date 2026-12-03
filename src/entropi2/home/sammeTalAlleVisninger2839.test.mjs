// Ordre 2839: samme sæt, reps, RPE og vægt i atletens Program, Dagens pas, Entropi 2 Hjem og coachens visning.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import AthleteHome from './AthleteHome.mjs'
import { findDagensPas } from '../../nextSet.js'
import { exerciseViewGroups, exerciseViewRows, planLinjeForGruppe } from '../../exerciseSetView.js'

const athlete = Object.freeze({ id: 'synthetic-athlete', name: 'Testfornavn Testefternavn' })
const now = new Date('2026-11-03T12:00:00Z') // tirsdag
const top = { id: 'a', name: 'Squat (Top)', sets: 1, reps: 3, intensity: '@8', recommended_weight: 150 }
const back = { id: 'b', name: 'Squat (Backoff)', sets: 3, reps: 5, intensity: 'RPE 7', recommended_weight: 130 }
const kg = { id: 'c', name: 'Syntetisk Kg', sets: 2, reps: 8, intensity: 'RPE 8', recommended_weight: 62.5 }
const pct = { id: 'd', name: 'Syntetisk Procent', sets: 4, reps: 6, intensity: '80%' }
const mandag = { id: 'man', weekday: 0, exercises: [{ id: 'm1', name: 'Syntetisk M', sets: 3, reps: 5 }] }
const tirsdag = { id: 'tir', weekday: 1, exercises: [top, back, kg, pct] }
const week = { id: 'synthetic-week', athlete_id: athlete.id, start_date: '2026-11-02', sessions: [mandag, tirsdag] }
const logs = [{ exercise_id: 'm1', set_number: 1 }] // ufærdigt tidligere pas
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8')

test('2839: Program, Dagens pas, Hjem og coachens visning får samme rækker og tal for samme dag', () => {
  const dagens = findDagensPas([week], week, logs, now)
  assert.equal(dagens.session.id, 'tir')
  const programRows = exerciseViewRows(dagens.session.exercises).map(r => r.ex)
  const dagensRows = exerciseViewGroups(dagens.session.exercises).flatMap(g => g.rows.map(r => r.ex))
  const coachRows = tirsdag.exercises // coachens visning læser samme felter direkte
  const tal = e => [e.id, e.sets, e.reps, e.intensity ?? null, e.recommended_weight ?? null]
  assert.deepEqual(programRows.map(tal), coachRows.map(tal))
  assert.deepEqual(dagensRows.map(tal), coachRows.map(tal))
  const planLinjer = exerciseViewGroups(coachRows).map(planLinjeForGruppe)
  assert.deepEqual(planLinjer, ['Plan: 1x3 @8 + 3x5 RPE 7', null, null])

  const html = renderToStaticMarkup(createElement(AthleteHome, { enabled: true, athlete, now, allWeeks: [week], currentWeek: week, exerciseLogs: logs }))
  assert.ok(html.includes('Plan: 1x3 @8 + 3x5 RPE 7'), 'Hjem viser samme planlinje')
  assert.ok(html.includes('2 sæt × 8') && html.includes('62,5 kg') && html.includes('RPE 8'), 'kg-øvelse: samme sæt, reps, vægt og RPE')
  assert.ok(html.includes('4 sæt × 6') && html.includes('80%'), 'procent-øvelse: samme sæt og reps, procenten vises som skrevet')
  assert.ok(!/80%[^<]*\d+(,\d+)? kg/.test(html), 'ingen egen omregning af procent til kg på Hjem')
})

test('2839: ingen visning har egen formel for vægt; Program og Dagens pas bruger samme forslag og fælles hjælpere', () => {
  const program = src('../../athlete/ProgramTab.jsx'), dagens = src('../../athlete/DagensPasCard.jsx')
  const hjem = src('./AthleteHome.mjs'), coach = src('../../dashboard/ProgramTab.jsx')
  assert.match(program, /exerciseViewRows/)
  assert.match(dagens, /planLinjeForGruppe/)
  assert.match(hjem, /planLinjeForGruppe/)
  assert.match(program, /suggestNextWeight\(ex\.name, ex\.intensity, ex\.reps\)/)
  assert.match(dagens, /suggestNextWeight\(ex\.name, ex\.intensity, ex\.reps\)/)
  for (const [navn, kode] of [['Program', program], ['Dagens pas', dagens], ['Hjem', hjem], ['coach', coach]])
    assert.doesNotMatch(kode, /recommended_weight\s*\*|\*\s*ex\.recommended_weight|intensity[^\n]*\/\s*100/, `${navn}: ingen egen vægtformel`)
})
