// Ordre 3370a (Marc 8. dec.): søndag aften viser Hjems overskrift ugen nu til mandag kl. 00 (Europe/Copenhagen),
// så "Uge N" og "Ugen: N af M pas" taler om samme uge. Syntetisk program som 3179.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { mount } from '../../athlete/trainingFullscreenFake.mjs'

const loader = registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'react') return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(`export * from ${JSON.stringify(new URL('../../athlete/trainingFullscreenFake.mjs', import.meta.url).href)}; export const useMemo = fn => fn();`) }
  if (/\/supabase(\.js)?$/.test(specifier)) return { shortCircuit: true, url: 'data:text/javascript,export const supabase = {}' }
  return next(specifier, context)
} })
test.after(() => loader.deregister())
const { default: Home } = await import('./AthleteHome.mjs')
const { computeActiveWeekIdx } = await import('../../athlete/ugeHjaelp.js')

const athlete = { id: 'synthetic-3370a', name: 'Testatlet' }
const pas = (id, weekday) => ({ id, weekday, title: `Pas ${id}`, exercises: [{ id: `${id}-ex`, name: 'Syntetisk løft', sets: 1 }] })
const uge1 = { id: 'u1', athlete_id: athlete.id, week_number: 1, block_name: 'Base', start_date: '2026-11-30', sessions: [pas('a', 0), pas('b', 2), pas('c', 4)] }
const uge2 = { id: 'u2', athlete_id: athlete.id, week_number: 2, block_name: 'Base', start_date: '2026-12-07', sessions: [pas('d', 0), pas('e', 3)] }
const weeks = [uge1, uge2]

const text = node => typeof node === 'object' ? node.children.map(text).join('') : String(node)
const show = (t, now, currentWeek = weeks[computeActiveWeekIdx(weeks, now)]) => {
  const view = mount(Home, { enabled: true, athlete, now, allWeeks: weeks, currentWeek, exerciseLogs: [], storage: null, onStartSession() {} })
  t.after(() => view.unmount())
  return view
}
const overskrift = view => view.nodes(n => n.type === 'p' && /^Uge \d+/.test(text(n))).map(text)

test('3370a: søndag 23:59 viser overskriften uge 1, samme uge som tælleren', t => {
  const view = show(t, new Date('2026-12-06T23:59:00+01:00'))
  assert.deepEqual(overskrift(view), ['Uge 1 · Base'])
  assert.match(view.text(), /Ugen: 0 af 3 pas/)
  assert.match(view.text(), /Passet hører til næste uge/, 'kortet handler stadig om næste pas')
})

test('3370a: mandag 00:01 viser overskriften uge 2, samme uge som tælleren', t => {
  const view = show(t, new Date('2026-12-07T00:01:00+01:00'))
  assert.deepEqual(overskrift(view), ['Uge 2 · Base'])
  assert.match(view.text(), /Ugen: 0 af 2 pas/)
})

test('3370a: søndag 23:59 UTC er mandag i Danmark og viser uge 2', t => {
  const view = show(t, new Date('2026-12-06T23:59:00Z'))
  assert.deepEqual(overskrift(view), ['Uge 2 · Base'])
  assert.match(view.text(), /Ugen: 0 af 2 pas/)
})

test('3370a: uden dateret uge i dag følger overskriften næste pas som før', t => {
  const view = show(t, new Date('2026-11-29T20:00:00+01:00'), undefined)
  assert.deepEqual(overskrift(view), ['Uge 1 · Base'])
})
