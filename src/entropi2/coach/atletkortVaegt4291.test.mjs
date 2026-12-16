import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CoachView } from './CoachScreen.mjs'
import { productionFixture, day, athleteId } from './coachProductionFixture.mjs'
import { addCalendarDays } from '../../calendarDate.js'

// Ordre 4291: coachens atletkort viser ugens vægt fra rigtige vejninger, med samme ord som Kost.
// Kun opdigtede atleter. Rød før (modulet og koblingen fandtes ikke), grøn efter.
const cards = html => [...html.matchAll(/<section aria-label="Dine atleter"[\s\S]*?<\/section>/g)].map(match => match[0])
const andenId = 'synthetic-b'

function fakeClient(rows, svar) {
  const calls = []
  const client = { from(table) {
    const call = { table, ops: [] }; calls.push(call)
    const chain = new Proxy({}, { get(_, op) {
      if (op === 'then') return (ok, fail) => Promise.resolve(svar ?? { data: rows, error: null }).then(ok, fail)
      return (...args) => { call.ops.push([op, ...args]); return chain }
    } })
    return chain
  } }
  return { client, calls }
}

// Ugen før: 82,4 kg tre dage; denne uge: 81,5 kg tre dage (én dag rettet senere samme dag). Ændring 0,9 kg lavere.
const vejninger = [
  ...[8, 9, 11].map(offset => ({ athlete_id: athleteId, weight: 82.4, logged_at: addCalendarDays(day, -offset),
    created_at: `${addCalendarDays(day, -offset)}T07:00:00Z` })),
  ...[0, 2, 4].map(offset => ({ athlete_id: athleteId, weight: 81.5, logged_at: addCalendarDays(day, -offset),
    created_at: `${addCalendarDays(day, -offset)}T07:00:00Z` })),
  { athlete_id: athleteId, weight: 99, logged_at: addCalendarDays(day, -2), created_at: `${addCalendarDays(day, -2)}T06:00:00Z` },
]

async function tilKort(rows, props = productionFixture()) {
  const { laesCoachVaegt, coachVaegtAnalyse } = await import('./coachVaegt4291.mjs')
  const { client, calls } = fakeClient(rows)
  const ids = props.readContext.athleteIds
  const laest = await laesCoachVaegt(client, ids, day)
  props.coachAnalysis = coachVaegtAnalyse({ coachId: props.readContext.coachId, day, athleteIds: ids, rows: laest })
  return { html: renderToStaticMarkup(h(CoachView, props)), calls }
}

test('4291: én samlet læsning af vejninger for alle coachens atleter, kun de seneste 14 dage', async () => {
  const p = productionFixture()
  p.readContext.athleteIds = [athleteId, andenId]
  p.athletes.push({ id: andenId, name: 'Syntetisk atlet B' })
  const { calls } = await tilKort(vejninger, p)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].table, 'weight_logs')
  const ops = Object.fromEntries(calls[0].ops.map(([op, ...args]) => [op, args]))
  assert.deepEqual(ops.in, ['athlete_id', [athleteId, andenId]])
  assert.deepEqual(ops.gte, ['logged_at', addCalendarDays(day, -13)])
  assert.deepEqual(ops.lte, ['logged_at', day])
  assert.equal(ops.eq, undefined, 'ikke én læsning pr. atlet')
})

test('4291: atletkortet viser vægtlinjen med Kosts ord ud fra vejningerne', async () => {
  const { html } = await tilKort(vejninger)
  const card = cards(html)[0]
  assert.match(card, /Vægttrend: 0,9 kg lavere end ugen før/)
  assert.doesNotMatch(card, /Vægttrend[: ]*[+−-]\d|ugesnit|ukendt/)
})

test('4291: ingen vejninger, for få vejninger eller fejl giver ingen vægtlinje', async () => {
  assert.doesNotMatch(cards((await tilKort([])).html)[0], /Vægttrend/)
  assert.doesNotMatch(cards((await tilKort(vejninger.slice(3))).html)[0], /Vægttrend/)
  const { laesCoachVaegt } = await import('./coachVaegt4291.mjs')
  assert.equal(await laesCoachVaegt(fakeClient(null, { data: null, error: { message: 'nej' } }).client, [athleteId], day), null)
  assert.equal(await laesCoachVaegt(fakeClient(Array(1000).fill(vejninger[0])).client, [athleteId], day), null)
  assert.equal(await laesCoachVaegt(fakeClient(vejninger).client, [], day), null)
})

test('4291: den kørende forside kobler læsningen til atletkortet', () => {
  const src = readFileSync(new URL('./CoachScreen.mjs', import.meta.url), 'utf8')
  assert.match(src, /useCoachVaegt\(\{[^}]*coachId[^}]*athleteIds: props\.readContext\?\.athleteIds/)
  assert.match(src, /coachAnalysis: coachVaegt/)
})
