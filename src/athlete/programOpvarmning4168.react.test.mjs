// Ordre 4168: atletens Program-fane viser coachens opvarmning som egen blok uden "Opvarmning:" foran navnet.
// Samme hjælper som 4162 (withWarmupBlocks og warmupName); opvarmning tæller ikke i passets øvelser eller sæt.
import test from 'node:test'
import { mock } from 'node:test'
mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-09T10:00:00Z') })
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { installProgramReactLoader } from '../entropi2/program/blok/programReactLoader.mjs'
import { programQolFixture } from './programQolFixture.mjs'
// I appen indlæses hjælperen af HomeSession (athleteEntry), før AthleteView viser Program.
import '../entropi2/session/opvarmning/opvarmningBlok.mjs'
installProgramReactLoader()
const { default: Program } = await import('./ProgramTab.jsx')

function withWarmup(extra = {}) {
  const props = programQolFixture()
  const allWeeks = props.allWeeks.map(week => week.id !== 'qol-week-1' ? week : { ...week,
    sessions: week.sessions.map(session => session.id !== 'session-1-0' ? session : { ...session, exercises: [
      { id: 'opv-1', name: 'Opvarmning: Hoftebøjer', sets: 2, reps: '10', intensity: null },
      { id: 'opv-2', name: 'Opvarmning: Goblet squat', sets: 2, reps: '8', intensity: null },
      ...session.exercises] }) })
  return programQolFixture({ allWeeks, currentWeek: allWeeks[1], ...extra })
}
const render = extra => renderToStaticMarkup(createElement(Program, withWarmup(extra)))

test('4168: opvarmning står som egen blok uden præfiks før arbejdsøvelserne', () => {
  const html = render({ progOpenSession: 'session-1-0' })
  assert.doesNotMatch(html, /Opvarmning:/)
  const blok = /<section\b[^>]*data-program-opvarmning="session-1-0"[^>]*>.*?<\/section>/.exec(html)?.[0]
  assert.ok(blok, 'opvarmningsblokken findes')
  assert.match(blok, />Opvarmning</)
  assert.match(blok, /Hoftebøjer/)
  assert.match(blok, /Goblet squat/)
  assert.match(blok, /2 sæt × 10/)
  assert.ok(html.indexOf('data-program-opvarmning=') < html.indexOf('data-exercise-heading="Squat"'), 'opvarmning står før Squat')
})

test('4168: opvarmning tæller ikke i øvelser, sæt eller logger', () => {
  const html = render({ progOpenSession: 'session-1-0' })
  assert.match(html, /1 øvelse · 0\/1 sæt logget/)
  assert.doesNotMatch(html, /aria-label="Vægt · [^"]*Hoftebøjer/)
  assert.match(html, /aria-label="Vægt · Pas 1-0 · pas 1, uge 1, Squat, øvelse 1, sæt 1"/)
  // Squat logget: passet er gennemført, selv om opvarmningen ikke er logget.
  assert.match(render({ exerciseLogs: [{ exercise_id: 'ex-1-0', set_number: 1, skipped: false }] }), /Gennemført ✓/)
})

test('4168: lukket pas viser ingen opvarmning; pas uden opvarmning er uændret', () => {
  assert.doesNotMatch(render(), /data-program-opvarmning|Hoftebøjer/)
  const plain = renderToStaticMarkup(createElement(Program, programQolFixture({ progOpenSession: 'session-1-0' })))
  assert.doesNotMatch(plain, /data-program-opvarmning/)
  assert.match(plain, /1 øvelse · 0\/1 sæt logget/)
})

test('4168: Program henter hjælperen uden ny import, og HomeSession indlæser den i appen', () => {
  const program = readFileSync(new URL('./ProgramTab.jsx', import.meta.url), 'utf8')
  assert.doesNotMatch(program, /^import[^\n]*opvarmningBlok/m)
  assert.match(program, /__entropiOpvarmning4168/)
  const home = readFileSync(new URL('../entropi2/home/HomeSession.mjs', import.meta.url), 'utf8')
  assert.match(home, /from '\.\.\/session\/opvarmning\/opvarmningBlok\.mjs'/)
  assert.match(readFileSync(new URL('../entropi2/athleteEntry.mjs', import.meta.url), 'utf8'), /HomeSession/)
})
