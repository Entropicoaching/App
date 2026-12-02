// App npm test: actual React/ReactDOM, with only JSX syntax and services adapted.
import test from 'node:test'
// Ordre 2827: Dagens pas følger ugedagen, så prøven fastlåser dagen til en mandag (Europe/Copenhagen).
import { mock } from 'node:test'
mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-09T10:00:00Z') })
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { installProgramReactLoader } from '../entropi2/program/blok/programReactLoader.mjs'
import { programQolFixture } from './programQolFixture.mjs'
installProgramReactLoader()
const { default: Program } = await import('./ProgramTab.jsx')
const render = extra => renderToStaticMarkup(createElement(Program, programQolFixture(extra)))

test('React: next action leads; historical weeks occur once in a closed fold; logger stays outside', () => {
  const html = render({ progOpenSession: 'session-1-0' })
  assert.match(html, /^<div data-entropi2-program-motion="" style="display:contents"><button[^>]*data-program-next=""/)
  assert.match(html, /Næste pas · Pas 1-0/)
  const history = /<details\b[^>]*data-program-history="true"[^>]*>.*?<\/details>/.exec(html)?.[0]
  assert.ok(history)
  assert.doesNotMatch(history, /\bopen(?:=|\s|>)/)
  assert.match(history, /Vis tidligere uger/)
  assert.doesNotMatch(history, /<input|Vægt, sæt/)
  assert.match(html, /aria-label="Vægt · Pas 1-0 · pas 1, uge 1, Squat, øvelse 1, sæt 1"/)
  assert.equal((html.match(/<strong>Uge 0/g) || []).length, 1)
  assert.match(html, /background:#1c1c18/)
})

test('React: exact completion and skips advance next action; errors and strict OFF omit it', () => {
  for (const skipped of [false, true]) {
    const html = render({ exerciseLogs: [{ exercise_id: 'ex-1-0', set_number: 1, skipped }] })
    assert.match(html, /Næste pas · Pas 1-1/)
    assert.match(html, skipped ? /Afsluttet · sæt sprunget over/ : /Gennemført ✓/)
  }
  for (const extra of [{ programError: true }, ...[false, null, 0, 1, 'true'].map(entropi2 => ({ entropi2 }))]) {
    const html = render(extra)
    assert.doesNotMatch(html, /data-program-next/)
    if (!extra.programError) assert.doesNotMatch(html, /data-program-history/)
    if (extra.entropi2 !== undefined) assert.doesNotMatch(html, /data-entropi2-program-motion/)
  }
})

test('React: tidligere uge med klaret pas viser gemt vurdering uden formular (ordre 2529)', () => {
  const base = programQolFixture()
  const allWeeks = base.allWeeks.map((w, i) => i !== 0 ? w : { ...w, sessions: w.sessions.map((s, d) => d === 0 ? { ...s, athlete_rating: 4 } : s) })
  const html = render({ allWeeks, viewingWeekIdx: 0, progOpenSession: 'session-0-0', pastLogs: [{ exercise_id: 'ex-0-0', set_number: 1, skipped: false }] })
  assert.match(html, /Træningsfeedback gemt · [^<]*: 4 af 5/)
  assert.doesNotMatch(html, /Hvordan gik træningen\?/)
})
