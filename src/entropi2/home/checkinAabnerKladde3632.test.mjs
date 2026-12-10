// Ordre 3632: kortet, der åbner selv, monterer ugens check-in én gang. Gemmer atleten under Mere imens, skal kortet
// læse kladden igen, når atleten rører det, så Mere og Hjem viser det samme. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { createHost, descendants, memoryStorage } from '../checkin/syntheticReact.mjs'
import { draftKey, saveDraft } from '../checkin/weeklyDraft.mjs'
register('./checkinAabnerSyntheticLoader.mjs', import.meta.url)
const { default: HomeCheckinAabner } = await import('./HomeCheckinAabner.mjs')

const ATLET = 'synthetic-a', MANDAG = '2026-11-30'
const uge = { id: 'w1', athlete_id: ATLET, start_date: MANDAG, week_number: 1, sessions: [
  { id: 's1', title: 'Pas 1', weekday: 0, exercises: [{ id: 'e1', name: 'Squat', sets: 1 }] } ] }
const logs = [{ athlete_id: ATLET, exercise_id: 'e1', set_number: 1, logged_at: '2026-11-30T10:00:00Z', skipped: false }]
const db = { from: () => { const q = { select: () => q, eq: () => q, limit: () => q, then: resolve => resolve({ data: [], error: null }) }; return q } }
const find = (host, fn) => descendants(host.tree).find(fn)
const field = (host, name) => find(host, n => n?.props?.name === name)?.props.value
const settle = async host => { for (let i = 0; i < 6; i++) { await new Promise(r => setTimeout(r, 0)); host.render() } }
const props = storage => ({ athlete: { id: ATLET }, allWeeks: [uge], now: new Date('2026-12-03T15:00:00Z'), exerciseLogs: logs,
  storage, checkinClient: db, readHomeReadiness: async () => ({ status: 'ready', readinessRows: [] }) })
const card = host => find(host, n => n?.props?.['data-checkin-aabner-selv'] === '')

test('3632: kladde gemt under Mere vises, når atleten rører kortet', async () => {
  const storage = memoryStorage()
  const host = createHost(HomeCheckinAabner, props(storage))
  await settle(host)
  assert.ok(card(host))
  assert.equal(field(host, 'comment'), '')
  assert.ok(saveDraft(draftKey(ATLET, MANDAG), { sleep: '7', energy: '4', stress: '2', pain: '1', comment: 'Gemt under Mere' }, storage))
  card(host).props.onPointerDownCapture()
  host.render()
  assert.equal(field(host, 'comment'), 'Gemt under Mere')
  assert.equal(field(host, 'energy'), '4')
})

test('3632: uændret kladde giver ingen ny montering, og ugemte rettelser står', async () => {
  const storage = memoryStorage()
  const host = createHost(HomeCheckinAabner, props(storage))
  await settle(host)
  find(host, n => n?.props?.name === 'comment').props.onChange({ target: { value: 'Halvt skrevet' } })
  host.render()
  card(host).props.onPointerDownCapture(); card(host).props.onFocusCapture()
  host.render()
  assert.equal(field(host, 'comment'), 'Halvt skrevet')
})
