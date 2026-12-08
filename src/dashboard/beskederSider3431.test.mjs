// Ordre 3431: coachens seneste beskeder blev læst i ét kald (nyeste først). PostgREST giver højst
// 1000 rækker, så en atlet, hvis nyeste besked lå efter de første 1000, manglede helt i indbakken.
// Læsningen hentes nu side for side med samme hjælper som 3419 (medResten).
import './testLoader.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { state } from './synthetic.mjs'
registerHooks({ resolve(specifier, context, next) {
  if (['../danskDato.js', '../coachInboxState.js'].includes(specifier) && context.parentURL?.endsWith('/laesninger.js'))
    return { url: new URL(specifier, import.meta.url).href, shortCircuit: true }
  return next(specifier, context)
} })
const { lavLaesninger } = await import('./laesninger.js')

function reader(captured) {
  const noop = () => {}
  return lavLaesninger({
    session: { user: { id: 'syn-coach' } }, coachActions: false, coachMorning: false,
    setUnreadCounts: value => { captured.unread = value },
    setUnreadByTrack: noop,
    setLatestByTrack: value => { captured.latest = value },
    setPendingByTrack: noop,
    setMessageInboxError: value => { captured.error = value },
    setCoachActionsStatus: noop, setCoachMorningData: noop,
  })
}
function reset(responses) {
  state.calls.length = 0
  state.responses.length = 0
  state.responses.push(...responses)
}
const range = call => call.steps.find(step => step[0] === 'range')?.slice(1)

// 1200 syntetiske beskeder, nyeste først: syn-a har de 1150 nyeste, syn-b og syn-c de 50 ældste.
function beskeder() {
  const start = Date.parse('2026-12-01T12:00:00Z')
  return Array.from({ length: 1200 }, (_, i) => ({
    id: `syn-m${i}`, athlete_id: i < 1150 ? 'syn-a' : i % 2 ? 'syn-b' : 'syn-c',
    sender_role: 'athlete', read_by_coach: false, content: `syn ${i}`,
    created_at: new Date(start - i * 60000).toISOString(),
  }))
}

test('3431: nyeste besked for hver atlet findes ved 1200 beskeder', async () => {
  const alle = beskeder()
  reset([{ data: alle.slice(0, 1000), error: null }, { data: alle.slice(1000), error: null }])
  const captured = {}
  const ok = await reader(captured).fetchLatestMessages(['syn-a', 'syn-b', 'syn-c'])
  assert.equal(ok, true)
  const nyeste = id => Object.values(captured.latest[id] || {})[0]?.id
  assert.equal(nyeste('syn-a'), 'syn-m0')
  assert.equal(nyeste('syn-b'), 'syn-m1151', 'syn-b mangler efter 1000 beskeder')
  assert.equal(nyeste('syn-c'), 'syn-m1150', 'syn-c mangler efter 1000 beskeder')
  assert.equal(captured.unread['syn-a'] + captured.unread['syn-b'] + captured.unread['syn-c'], 1200)
  assert.deepEqual(state.calls.map(range), [undefined, [1000, 1999]])
  assert.ok(state.calls[0].steps.some(step => step[0] === 'order' && step[1] === 'id'), 'stabil orden mangler')
})

test('3431: en sidefejl beholder sidste kendte indbakke og viser fejl', async () => {
  const alle = beskeder()
  reset([{ data: alle.slice(0, 1000), error: null }, { data: null, error: { message: 'syn fejl' } }])
  const captured = {}
  const ok = await reader(captured).fetchLatestMessages(['syn-a', 'syn-b', 'syn-c'])
  assert.equal(ok, false)
  assert.equal(captured.latest, undefined)
  assert.equal(captured.error, 'Beskeder kunne ikke opdateres. Prøv igen.')
})

test('3431: under 1000 beskeder giver ét kald som før', async () => {
  const alle = beskeder().slice(0, 10)
  reset([{ data: alle, error: null }])
  const captured = {}
  assert.equal(await reader(captured).fetchLatestMessages(['syn-a']), true)
  assert.equal(state.calls.length, 1)
  assert.equal(Object.values(captured.latest['syn-a'])[0].id, 'syn-m0')
})
