import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Ordre 3753: knappen "Opret N uger" i ProgramTab maa ikke give klik-eventet videre
// til generateWeeksFromPlan, for foerste parameter er athleteId.
const kilde = readFileSync(new URL('./ProgramTab.jsx', import.meta.url), 'utf8')
const handlers = readFileSync(new URL('./programHandlinger.js', import.meta.url), 'utf8')

test('Opret uger-knappen giver ikke klik-eventet som argument', () => {
  const knap = kilde.split('\n').filter(l => l.includes('generateWeeksFromPlan') && l.includes('onClick'))
  assert.equal(knap.length, 1)
  assert.doesNotMatch(knap[0], /onClick=\{generateWeeksFromPlan\}/)
  assert.match(knap[0], /onClick=\{\(\) => generateWeeksFromPlan\(\)\}/)
})

test('generateWeeksFromPlan bruger stadig den valgte atlet uden argument', () => {
  assert.match(handlers, /function generateWeeksFromPlan\(athleteId = selectedAthlete\?\.id\)/)
})
