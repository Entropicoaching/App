// Ordre 3318: et sæt gemt med "Pas lavet" bærer planens RPE, ikke atletens. Visningerne må ikke vise den
// som atletens målte RPE. Rigtig RPE er uændret. Kun syntetiske data.
import '../../athlete/trainingFullscreenRegister.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mountSession } from './sessionView.mjs'
import { dom } from './a11y-dom.mjs'
import { quickSetFixture } from './sessionQuickSetFixture.mjs'
import { lastSetLine } from './sessionHistory.mjs'
import { readHomeLastSets } from '../home/homeLastSetRead.mjs'
const { default: TrainingFullscreen } = await import('../../athlete/TrainingFullscreen.mjs')
import { mount } from '../../athlete/trainingFullscreenFake.mjs'

const PAS = 'Pas lavet'
const at = '2026-11-03T10:00:00Z'
const log = (set, extra) => ({ athlete_id: 'quick-athlete', exercise_id: 'quick-a', set_number: set, weight: 80, reps_completed: 5, logged_at: at, ...extra })
const logs = () => [log(1, { rpe_actual: 9, note: null }), log(2, { rpe_actual: 7, note: PAS })]

test('sessionView: Hele passet viser målt RPE for rigtigt sæt, ikke for Pas lavet', t => {
  const f = quickSetFixture(); f.p.exerciseLogs = logs()
  const root = dom(), clock = { Date, setInterval: fn => fn, clearInterval() {} }
  const view = mountSession(root, () => f.p, { clock }); t.after(() => view.dispose()); view.controller.start()
  const lines = root.querySelectorAll('p').map(n => n.textContent).filter(x => /^Sæt [12]:/.test(x))
  assert.ok(lines.some(x => x.startsWith('Sæt 1:') && x.includes('RPE 9')), lines.join('|'))
  assert.ok(lines.some(x => x.startsWith('Sæt 2:') && !x.includes('RPE')), lines.join('|'))
})

test('TrainingFullscreen: Klarede sæt viser målt RPE for rigtigt sæt, ikke for Pas lavet', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} }
  t.after(() => { delete globalThis.localStorage })
  const ex = { id: 'quick-a', name: 'Løft A', sets: 3, reps: '5' }
  const week = { id: 'w', sessions: [{ id: 's', title: 'T', exercises: [ex] }] }
  const runtime = mount(TrainingFullscreen, { allWeeks: [week], currentWeek: week, exerciseLogs: logs(), logInputs: {}, restPause: null })
  runtime.nodes(n => n.type === 'button').find(n => n.children.includes('Start dagens pas')).props.onClick(); runtime.render()
  const lines = runtime.nodes(n => n.type === 'p').map(n => n.children.join('')).filter(x => /sæt [12]:/.test(x))
  assert.ok(lines.some(x => x.includes('sæt 1:') && x.includes('RPE 9')), lines.join('|'))
  assert.ok(lines.some(x => x.includes('sæt 2:') && !x.includes('RPE')), lines.join('|'))
})

test('sidste sæt: Pas lavet giver ikke målt RPE, rigtigt sæt gør', () => {
  const p = { athleteId: 'quick-athlete', exerciseLogs: [log(1, { rpe_actual: 9, note: null })], pendingSyncKeys: [], parkedSets: [] }
  const now = Date.parse('2026-11-04T10:00:00Z')
  assert.match(lastSetLine(p, 'quick-a', now), /RPE 9/)
  p.exerciseLogs = [log(1, { rpe_actual: 7, note: PAS })]
  assert.doesNotMatch(lastSetLine(p, 'quick-a', now), /RPE 7/)
})

test('homeLastSetRead: Pas lavet-sæt mister rpe_actual, rigtigt sæt beholder den', async () => {
  const rows = [
    { weight: 80, reps_completed: 5, rpe_actual: 9, note: null, logged_at: at, set_number: 1, athlete_id: 'a', skipped: false, exercises: { name: 'Løft A' } },
    { weight: 80, reps_completed: 5, rpe_actual: 7, note: PAS, logged_at: at, set_number: 2, athlete_id: 'a', skipped: false, exercises: { name: 'Løft A' } }]
  const chain = { select: () => chain, eq: () => chain, order: () => chain, limit: async () => ({ data: rows }) }
  const map = await readHomeLastSets({ athleteId: 'a', client: { from: () => chain } })
  const sets = Object.values(map)[0]
  assert.equal(sets.find(s => s.set_number === 1).rpe_actual, 9)
  assert.equal(sets.find(s => s.set_number === 2).rpe_actual ?? null, null)
})

test('historik pr. øvelse (laesninger): Pas lavet-sæt har rpe null', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../../athlete/laesninger.js', import.meta.url), 'utf8')
  assert.match(src, /rpe: erAntagetSaet\(log\) \? null : log\.rpe_actual/)
  // Navnet skal være importeret fra exerciseProgress.js (ellers ReferenceError ved læsning), og modulet skal kunne indlæses.
  assert.match(src, /import \{[^}]*erAntagetSaet[^}]*\} from '\.\.\/exerciseProgress\.js'/)
  const { lavLaesninger } = await import('../../athlete/laesninger.js')
  assert.equal(typeof lavLaesninger, 'function')
})
