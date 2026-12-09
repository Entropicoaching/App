import test from 'node:test'
import assert from 'node:assert/strict'
import { mountHomeSession } from './homeSessionBridge.mjs'
import { syntheticDom } from '../session/sessionSyntheticDom.mjs'

// Ordre 3079: "Film sættet" lukker passet; når videocoachen lukkes igen, åbner passet på ny på samme sæt.
const flush = () => new Promise(resolve => setImmediate(resolve))
const button = (root, text) => root.querySelectorAll('button').find(n => n.textContent === text || n.getAttribute?.('aria-label') === text)
function fixture(t) {
  const dom = syntheticDom(), watchers = []
  let films = 0
  const week = { id: 'synthetic-week', athlete_id: 'synthetic-a', start_date: '2026-11-02', week_number: 1,
    sessions: [{ id: 'synthetic-session', title: 'Syntetisk pas', exercises: [
      { id: 'synthetic-exercise', name: 'Syntetisk løft', sets: 2, reps: 5, recommended_weight: 40 } ] }] }
  const p = { enabled: true, athlete: { id: 'synthetic-a' }, allWeeks: [week], currentWeek: week,
    exerciseLogs: [], logInputs: {}, now: new Date('2026-11-03T12:00:00Z'),
    parsePlannedRpe: () => null, setLogInputs(fn) { p.logInputs = fn(p.logInputs) }, onLogSet() { return false },
    onFilmSet() { films++ } }
  const bridge = mountHomeSession(dom.root, () => p, {
    watchVideoCoach: (doc, done) => { const w = { done, stopped: false }; watchers.push(w); return () => { w.stopped = true } },
  })
  t.after(() => bridge.dispose())
  return { ...dom, p, bridge, watchers, get films() { return films } }
}

test('efter Film sættet åbner passet igen, når videocoachen er lukket', async t => {
  const f = fixture(t)
  assert.equal(await f.bridge.start('synthetic-session', 'synthetic-week'), true)
  button(f.root, 'Film sættet').fire('click')
  assert.equal(f.films, 1, 'videocoachen åbnes som før')
  assert.equal(f.watchers.length, 1)
  await flush()
  f.watchers[0].done()
  await flush()
  assert.equal(button(f.root, 'Film sættet') != null, true, 'passet står åbent igen på samme sæt')
})

test('uden lukket videocoach, efter dispose, eller uden Hjem åbner passet ikke igen', async t => {
  const f = fixture(t)
  await f.bridge.start('synthetic-session', 'synthetic-week')
  button(f.root, 'Film sættet').fire('click')
  await flush()
  assert.equal(button(f.root, 'Film sættet'), undefined, 'passet er lukket, mens videocoachen er åben')
  f.bridge.dispose()
  assert.equal(f.watchers[0].stopped, true, 'vagten stoppes ved dispose')
})

// Ordre 3449: langsom chunk (over 15 s) giver ikke op; passet åbner, eller atleten kan åbne det med en knap.
import { mock } from 'node:test'
function slowFixture(t) {
  const dom = syntheticDom(), observers = []
  let dialog = false
  const realObserver = globalThis.MutationObserver
  globalThis.MutationObserver = class { constructor(cb) { this.cb = cb; observers.push(this) } observe() {} disconnect() {} }
  mock.timers.enable({ apis: ['setTimeout'] })
  t.after(() => { globalThis.MutationObserver = realObserver; mock.timers.reset() })
  const week = { id: 'synthetic-week', athlete_id: 'synthetic-a', start_date: '2026-11-02', week_number: 1,
    sessions: [{ id: 'synthetic-session', title: 'Syntetisk pas', exercises: [
      { id: 'synthetic-exercise', name: 'Syntetisk løft', sets: 2, reps: 5, recommended_weight: 40 } ] }] }
  const p = { enabled: true, athlete: { id: 'synthetic-a' }, allWeeks: [week], currentWeek: week,
    exerciseLogs: [], logInputs: {}, now: new Date('2026-11-03T12:00:00Z'),
    parsePlannedRpe: () => null, setLogInputs(fn) { p.logInputs = fn(p.logInputs) }, onLogSet() { return false }, onFilmSet() {} }
  const base = dom.root.ownerDocument
  const doc = { body: {}, createElement: n => base.createElement(n), querySelector: () => dialog ? {} : null }
  const root = dom.root
  const realDoc = Object.getOwnPropertyDescriptor(root, 'ownerDocument')
  Object.defineProperty(root, 'ownerDocument', { configurable: true, get: () => doc })
  const bridge = mountHomeSession(root, () => p)
  t.after(() => { bridge.dispose(); if (realDoc) Object.defineProperty(root, 'ownerDocument', realDoc) })
  const dom2 = (open) => { dialog = open; observers.forEach(o => o.cb()) }
  return { ...dom, bridge, dom2 }
}
const filmen = async f => {
  assert.equal(await f.bridge.start('synthetic-session', 'synthetic-week'), true)
  button(f.root, 'Film sættet').fire('click')
  await flush()
}

test('chunk efter 15 s: passet åbner stadig, når videocoachen har været åben og lukket', async t => {
  const f = slowFixture(t)
  await filmen(f)
  mock.timers.tick(16000)
  assert.ok(button(f.root, 'Åbn passet igen'), 'knap efter 15 s')
  f.dom2(true); f.dom2(false)
  await flush()
  assert.ok(button(f.root, 'Film sættet'), 'passet åbnet efter sen chunk')
  assert.equal(button(f.root, 'Åbn passet igen'), undefined)
})

test('knappen Åbn passet igen åbner ét pas og ikke to', async t => {
  const f = slowFixture(t)
  await filmen(f)
  mock.timers.tick(16000)
  button(f.root, 'Åbn passet igen').fire('click')
  await flush()
  assert.equal(f.root.querySelectorAll('button').filter(n => n.textContent === 'Film sættet').length, 1)
  f.dom2(true); f.dom2(false)
  await flush()
  assert.equal(f.root.querySelectorAll('button').filter(n => n.textContent === 'Film sættet').length, 1, 'intet dobbelt pas')
})

// Ordre 3500: dispose under ventetiden giver intet senere kald, og et pas atleten selv har åbnet overskrives ikke.
test('dispose under ventetiden: hverken knap, nyt pas eller timer kommer bagefter', async t => {
  const f = slowFixture(t)
  await filmen(f)
  f.bridge.dispose()
  mock.timers.tick(700000)
  f.dom2(true); f.dom2(false)
  await flush()
  assert.equal(button(f.root, 'Åbn passet igen'), undefined, 'ingen knap efter dispose')
  assert.equal(button(f.root, 'Film sættet'), undefined, 'intet pas åbnet efter dispose')
  assert.equal(f.root.querySelectorAll('button').length, 0, 'intet står tilbage i Hjem')
})

test('dispose under ventetiden: sene kald fra en vagt, der ikke blev stoppet, gør intet', async t => {
  const dom = syntheticDom(), watchers = []
  let loads = 0
  const week = { id: 'synthetic-week', athlete_id: 'synthetic-a', start_date: '2026-11-02', week_number: 1,
    sessions: [{ id: 'synthetic-session', title: 'Syntetisk pas', exercises: [
      { id: 'synthetic-exercise', name: 'Syntetisk løft', sets: 2, reps: 5, recommended_weight: 40 } ] }] }
  const p = { enabled: true, athlete: { id: 'synthetic-a' }, allWeeks: [week], currentWeek: week,
    exerciseLogs: [], logInputs: {}, now: new Date('2026-11-03T12:00:00Z'),
    parsePlannedRpe: () => null, setLogInputs(fn) { p.logInputs = fn(p.logInputs) }, onLogSet() { return false }, onFilmSet() {} }
  const bridge = mountHomeSession(dom.root, () => p, {
    loadSession: () => { loads++; return import('../session/sessionView.mjs') },
    watchVideoCoach: (doc, done, slow) => { const w = { done, slow, stopped: false }; watchers.push(w); return () => { w.stopped = true } },
  })
  t.after(() => bridge.dispose())
  await bridge.start('synthetic-session', 'synthetic-week')
  button(dom.root, 'Film sættet').fire('click')
  await flush()
  bridge.dispose()
  assert.equal(watchers[0].stopped, true)
  watchers[0].slow(); watchers[0].done()
  await flush()
  assert.equal(loads, 1, 'ingen ny indlæsning efter dispose')
  assert.equal(dom.root.querySelectorAll('button').length, 0, 'ingen knap eller pas efter dispose')
})

test('et pas atleten selv har åbnet under ventetiden overskrives ikke, og ingen knap tilbydes', async t => {
  const dom = syntheticDom(), watchers = []
  let loads = 0
  const week = { id: 'synthetic-week', athlete_id: 'synthetic-a', start_date: '2026-11-02', week_number: 1,
    sessions: [{ id: 'synthetic-session', title: 'Syntetisk pas', exercises: [
      { id: 'synthetic-exercise', name: 'Syntetisk løft', sets: 2, reps: 5, recommended_weight: 40 } ] }] }
  const p = { enabled: true, athlete: { id: 'synthetic-a' }, allWeeks: [week], currentWeek: week,
    exerciseLogs: [], logInputs: {}, now: new Date('2026-11-03T12:00:00Z'),
    parsePlannedRpe: () => null, setLogInputs(fn) { p.logInputs = fn(p.logInputs) }, onLogSet() { return false }, onFilmSet() {} }
  const bridge = mountHomeSession(dom.root, () => p, {
    loadSession: () => { loads++; return import('../session/sessionView.mjs') },
    watchVideoCoach: (doc, done, slow) => { const w = { done, slow }; watchers.push(w); return () => {} },
  })
  t.after(() => bridge.dispose())
  await bridge.start('synthetic-session', 'synthetic-week')
  button(dom.root, 'Film sættet').fire('click')
  await flush()
  assert.equal(button(dom.root, 'Film sættet'), undefined, 'passet er lukket under filmning')
  assert.equal(await bridge.start('synthetic-session', 'synthetic-week'), true, 'atleten åbner passet selv')
  const before = dom.root.querySelectorAll('button').length
  watchers[0].slow()
  assert.equal(button(dom.root, 'Åbn passet igen'), undefined, 'ingen knap, når passet allerede er åbent')
  assert.equal(await Promise.resolve(bridge.start('synthetic-session', 'synthetic-week')), false, 'bridge.start afviser et åbent pas')
  watchers[0].done()
  await flush()
  assert.equal(loads, 1, 'passet er ikke indlæst eller åbnet igen')
  assert.equal(dom.root.querySelectorAll('button').length, before, 'samme pas, ikke et nyt oven i')
  assert.equal(dom.root.querySelectorAll('button').filter(n => n.textContent === 'Film sættet').length, 1)
})
