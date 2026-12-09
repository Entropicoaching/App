import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import AthleteHome from './AthleteHome.mjs'
import { homeModel } from './homeModel.mjs'

// Ordre 3596: syntetiske data. Mens sætloggen hentes eller fejler, står der aldrig "0 af N sæt".
function props(extra = {}) {
  const athlete = { id: 'synthetic-logs-athlete' }
  const session = { id: 'synthetic-logs-session', title: 'Syntetisk pas', weekday: 2,
    exercises: [{ id: 'synthetic-logs-lift', name: 'Syntetisk løft', sets: 3, reps: 5 }] }
  const week = { id: 'synthetic-logs-week', athlete_id: athlete.id, week_number: 1, start_date: '2026-11-02', sessions: [session] }
  return { enabled: true, athlete, now: new Date('2026-11-04T12:00:00Z'), allWeeks: [week], currentWeek: week,
    exerciseLogs: [], pendingSyncKeys: [], parkedSets: [], onStartSession: () => true, onLogSet: () => false,
    setLogInputs() {}, parsePlannedRpe: () => null, ...extra }
}
const html = p => renderToStaticMarkup(createElement(AthleteHome, p))

test('sætlog hentes: ingen 0 af N og start er ikke aktiv', () => {
  const p = props({ logsHentes: true })
  assert.equal(homeModel(p).logged, null)
  const out = html(p)
  assert.doesNotMatch(out, /0 af 3 sæt/)
  assert.match(out, /Henter dine sæt/)
  assert.match(out, /data-pas-start=""[^>]*disabled/)
})

test('sætlog fejler: én dansk besked og nyt forsøg, ikke 0 af N', () => {
  const p = props({ logsFejl: true, onRetryExerciseLogs() {} })
  const out = html(p)
  assert.doesNotMatch(out, /0 af 3 sæt/)
  assert.match(out, /Dine sæt kunne ikke hentes/)
  assert.match(out, /data-saetlog-igen/)
  assert.match(out, /data-pas-start=""[^>]*disabled/)
})

test('sætlog hentet: tallet vises som før', () => {
  const out = html(props())
  assert.match(out, /0 af 3 sæt klaret/)
  assert.doesNotMatch(out, /Henter dine sæt/)
})
