// Ordre 2827 (Marc 2. dec.): Dagens pas og Program viser samme pas, dagens ugedag; ufærdigt tidligere pas er en lille linje.
import test from 'node:test'
import assert from 'node:assert/strict'
import { install } from './prog3Loader.mjs'
import { mount, nodes, text, enableEffects, flushEffects } from './prog3Dom.mjs'
import { programQolFixture } from './programQolFixture.mjs'
import { findDagensPas, vaelgDagensPas, ufaerdigeTidligerePas, ugedagKbh } from '../nextSet.js'
install()
const { default: Program } = await import('./ProgramTab.jsx')

const MAN = new Date('2026-11-09T10:00:00Z')
const ONS = new Date('2026-11-11T10:00:00Z')
const TOR = new Date('2026-11-12T10:00:00Z')
const SOEN = new Date('2026-11-15T10:00:00Z')
const rows = (id, n) => Array.from({ length: n }, (_, i) => ({ exercise_id: id, set_number: i + 1 }))
const pas = (id, weekday, ex) => ({ id, title: id, ...(weekday === undefined ? {} : { weekday }), exercises: [ex] })
const mandag = pas('man', 0, { id: 'e-man', name: 'Squat', sets: 4, reps: '5', intensity: 'RPE 8' })
const onsdag = pas('ons', 2, { id: 'e-ons', name: 'Squat', sets: 3, reps: '3', intensity: 'RPE 7' })
const fredag = pas('fre', 4, { id: 'e-fre', name: 'Bænk', sets: 3, reps: '8', intensity: 'RPE 7' })
const uge = (...sessions) => ({ id: 'w1', week_number: 1, start_date: '2026-11-09', sessions })

test('a: onsdag viser onsdagens pas og linjen om mandagens manglende sæt', () => {
  const week = uge(mandag, onsdag, fredag)
  const logs = rows('e-man', 2)
  const res = findDagensPas([week], week, logs, ONS)
  assert.equal(res.status, 'open')
  assert.equal(res.session.id, 'ons')
  assert.equal(res.next.exercise.id, 'e-ons')
  assert.deepEqual(ufaerdigeTidligerePas(week, logs, ONS).map(u => [u.weekday, u.mangler]), [[0, 2]])
  assert.deepEqual(ufaerdigeTidligerePas(week, rows('e-man', 4), ONS), [])
  // sprunget over tæller som lukket, ikke som manglende
  assert.deepEqual(ufaerdigeTidligerePas(week, [...rows('e-man', 3), { exercise_id: 'e-man', set_number: 4, skipped: true }], ONS), [])
  // intet logget mandag: ingen linje
  assert.deepEqual(ufaerdigeTidligerePas(week, [], ONS), [])
})

test('a: Program markerer samme pas som Dagens pas som næste pas', t => {
  t.mock.timers.enable({ apis: ['Date'], now: ONS })
  const props = programQolFixture()
  props.allWeeks = [{ ...uge(mandag, onsdag, fredag), id: 'qol-week-1' }]
  props.currentWeek = props.allWeeks[0]; props.viewingWeekIdx = 0; props.computeActiveWeekIdx = () => 0
  props.exerciseLogs = rows('e-man', 2)
  const tree = mount(Program, props).render()
  const knap = nodes(tree, n => n.props['data-program-next'] !== undefined)[0]
  assert.match(text(knap), /ons/)
})

test('b: pas uden ugedag bevarer den gamle rækkefølge', () => {
  const a = pas('a', undefined, { id: 'ea', sets: 2 }), b = pas('b', undefined, { id: 'eb', sets: 2 })
  const week = uge(a, b)
  assert.equal(findDagensPas([week], week, [], ONS).session.id, 'a')
  assert.equal(findDagensPas([week], week, rows('ea', 2), ONS).session.id, 'b')
  assert.deepEqual(ufaerdigeTidligerePas(week, rows('ea', 1), ONS), [])
})

test('c: ugedagen regnes i Europe/Copenhagen, ikke UTC', () => {
  // Søndag 22:30 UTC er mandag 00:30 i København (vintertid, CET).
  assert.equal(ugedagKbh(new Date('2026-11-15T23:30:00Z')), 0)
  assert.equal(ugedagKbh(new Date('2026-11-15T22:59:00Z')), 6)
  // Sommertid: lørdag 22:30 UTC er søndag 00:30 i København (CEST).
  assert.equal(ugedagKbh(new Date('2026-07-04T22:30:00Z')), 6)
  const week = uge(mandag, onsdag)
  assert.equal(findDagensPas([week], week, [], new Date('2026-11-15T23:30:00Z')).session.id, 'man')
})

test('d: gemt uge i localStorage flytter ikke Program væk fra ugen med i dag', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: MAN })
  const reads = []
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true,
    value: { getItem: k => { reads.push(k); return '"qol-week-0"' }, setItem() { throw new Error('skriver ikke') } } })
  t.after(() => { delete globalThis.localStorage })
  const props = programQolFixture()
  const flyt = []
  props.setViewingWeekIdx = i => flyt.push(i)
  enableEffects()
  const view = mount(Program, props)
  view.render(props); await flushEffects(); view.render(props)
  assert.deepEqual(reads, [])
  assert.deepEqual(flyt, [])
})

test('e: top og back-off tælles ens i Dagens pas og linjen', () => {
  const squat = pas('man', 0, { id: 'top', name: 'Squat', sets: 1, reps: '3', intensity: 'RPE 8' })
  squat.exercises.push({ id: 'back', name: 'Squat', sets: 3, reps: '5', intensity: 'RPE 7' })
  const week = uge(squat, onsdag)
  assert.deepEqual(ufaerdigeTidligerePas(week, rows('top', 1), ONS).map(u => u.mangler), [3])
})

test('f: hviledag viser næste kommende pas, og efter sidste pas ingen', () => {
  const week = uge(mandag, onsdag, fredag)
  assert.equal(findDagensPas([week], week, [], TOR).session.id, 'fre')
  assert.equal(vaelgDagensPas(week, () => true, TOR).id, 'fre')
  const efter = findDagensPas([week], week, [], SOEN)
  assert.notEqual(efter.status, 'open')
})

test('samme vælger i nextSet.js og programNaesteUge.mjs (Dagens pas og Program)', async () => {
  const a = await import('../nextSet.js'), b = await import('./programNaesteUge.mjs')
  const week = uge(mandag, onsdag, fredag, pas('fri', undefined, { id: 'e-fri', sets: 1 }))
  const logs = [rows('e-man', 4), rows('e-ons', 3), [], rows('e-fre', 3)]
  for (const dag of [MAN, ONS, TOR, SOEN]) {
    assert.equal(a.ugedagKbh(dag), b.ugedagKbh(dag))
    for (const logSaet of logs) {
      const aaben = sess => !sess.exercises.every(ex => rows(ex.id, ex.sets).every(r => logSaet.some(l => l.exercise_id === r.exercise_id && l.set_number === r.set_number)))
      assert.equal(a.vaelgDagensPas(week, aaben, dag)?.id, b.vaelgDagensPas(week, aaben, dag)?.id)
      assert.equal(a.vaelgNaestePas(week, aaben, dag)?.id, b.vaelgNaestePas(week, aaben, dag)?.id)
    }
  }
})
