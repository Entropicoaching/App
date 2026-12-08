import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EnkelUge from './EnkelUge.mjs'
import { ugeLinje } from './enkelFremgang.mjs'
import { homeWeekOverview } from '../home/homeWeekOverview.mjs'

// Ordre 3335: Enkel visning viser "Ugen: X af Y pas" med samme tal som fuld Hjem. Kun syntetiske data.
const athlete = { id: 'synthetic-a' }
const now = '2026-12-09T10:00:00.000Z'
const pas = n => ({ id: `s${n}`, title: `Pas ${n}`, weekday: n - 1, exercises: [{ id: `e${n}`, name: 'Knæbøj', sets: 2, reps: '5' }] })
const week = { id: 'w1', athlete_id: 'synthetic-a', start_date: '2026-12-07', sessions: [pas(1), pas(2), pas(3)] }
const log = (n, set) => ({ exercise_id: `e${n}`, set_number: set, athlete_id: 'synthetic-a', logged_at: '2026-12-08T09:00:00.000Z', skipped: false })
const klaret = n => [log(n, 1), log(n, 2)]
const props = (exerciseLogs, w = week) => ({ athlete, now, allWeeks: [w], currentWeek: w, exerciseLogs })
const render = p => renderToStaticMarkup(h(EnkelUge, { week: p.currentWeek, exerciseLogs: p.exerciseLogs, gem: async () => {}, ugeLinje: ugeLinje(p) }))

test('0 af 3, 2 af 3 og alle klaret, samme tal som fuld Hjem', () => {
  for (const [logs, tekst] of [[[], 'Ugen: 0 af 3 pas'], [[...klaret(1), ...klaret(2)], 'Ugen: 2 af 3 pas'],
    [[...klaret(1), ...klaret(2), ...klaret(3)], 'Ugen: 3 af 3 pas']]) {
    const p = props(logs)
    assert.equal(ugeLinje(p), tekst)
    assert.equal(ugeLinje(p), homeWeekOverview({ ...p, enabled: true }).line)
    const html = render(p)
    assert.match(html, new RegExp(`data-enkel-fremgang[^>]*>${tekst}<`))
    assert.ok(html.indexOf('data-enkel-fremgang') < html.indexOf('data-enkel-pas='))
  }
})

test('ingen uge eller ingen pas: ingen linje', () => {
  assert.equal(ugeLinje({ athlete, now, allWeeks: [], exerciseLogs: [] }), null)
  assert.equal(ugeLinje({ athlete, now, exerciseLogs: [] }), null)
  const tom = { ...week, sessions: [] }
  assert.equal(ugeLinje(props([], tom)), null)
  assert.doesNotMatch(render(props([], tom)), /data-enkel-fremgang/)
  assert.doesNotMatch(renderToStaticMarkup(h(EnkelUge, { week, exerciseLogs: [], gem: async () => {} })), /data-enkel-fremgang/)
})

test('fejl, hentning og ferie giver ingen linje', () => {
  assert.equal(ugeLinje({ ...props([]), programError: true }), null)
  assert.equal(ugeLinje({ ...props([]), programLoading: true }), null)
  assert.equal(ugeLinje({ ...props([]), onHoliday: true }), null)
})
