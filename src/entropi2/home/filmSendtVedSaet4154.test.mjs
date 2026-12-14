// Ordre 4154: "Film sættet" skriver sættet til videosiden, og når klippet er sendt, står det ved øvelsen i passet.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mountHomeSession } from './homeSessionBridge.mjs'
import { syntheticDom } from '../session/sessionSyntheticDom.mjs'
import { FILM_SAET_KEY, FILM_SENDT_KEY } from '../session/filmSendt4154.mjs'
import { markerSendt } from '../../../public/vcFilmFraPas.mjs'

const flush = () => new Promise(resolve => setImmediate(resolve))
const button = (root, text) => root.querySelectorAll('button').find(n => n.textContent === text)
const sendtLinje = root => root.querySelectorAll('p').find(n => n.getAttribute?.('data-film-sendt') != null)
function fixture(t) {
  const dom = syntheticDom(), watchers = [], store = new Map()
  const storage = { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) }
  const filmArgs = []
  const week = { id: 'synthetic-week', athlete_id: 'synthetic-a', start_date: '2026-11-02', week_number: 1,
    sessions: [{ id: 'synthetic-session', title: 'Syntetisk pas', exercises: [
      { id: 'synthetic-exercise', name: 'Squat', sets: 3, reps: 5, recommended_weight: 40 } ] }] }
  const p = { enabled: true, athlete: { id: 'synthetic-a' }, allWeeks: [week], currentWeek: week,
    exerciseLogs: [], logInputs: {}, now: new Date('2026-11-03T12:00:00Z'),
    parsePlannedRpe: () => null, setLogInputs(fn) { p.logInputs = fn(p.logInputs) }, onLogSet() { return false },
    onFilmSet(...args) { filmArgs.push(args) } }
  const bridge = mountHomeSession(dom.root, () => p, {
    watchVideoCoach: (doc, done) => { const w = { done }; watchers.push(w); return () => {} },
    filmStorage: () => storage,
  })
  t.after(() => bridge.dispose())
  return { ...dom, p, bridge, watchers, storage, store, filmArgs }
}

test('4154: Film sættet skriver øvelse og sæt til videosiden; appens onFilmSet kaldes som før', async t => {
  const f = fixture(t)
  await f.bridge.start('synthetic-session', 'synthetic-week')
  assert.equal(sendtLinje(f.root), undefined, 'intet sendt endnu')
  button(f.root, 'Film sættet').fire('click')
  assert.deepEqual(f.filmArgs, [[]], 'appens videocoach åbnes uden nye argumenter')
  const k = JSON.parse(f.store.get(FILM_SAET_KEY))
  assert.equal(k.exerciseId, 'synthetic-exercise'); assert.equal(k.exerciseName, 'Squat'); assert.equal(k.setNumber, 1)
  assert.equal(k.athleteId, 'synthetic-a'); assert.equal(k.sessionId, 'synthetic-session')
})

test('4154: efter sendt klip åbner passet igen med "Video sendt til coach ✓ · sæt 1" ved øvelsen', async t => {
  const f = fixture(t)
  await f.bridge.start('synthetic-session', 'synthetic-week')
  button(f.root, 'Film sættet').fire('click')
  assert.equal(markerSendt(f.storage), true, 'videosiden markerer sendt')
  await flush(); f.watchers[0].done(); await flush()
  const linje = sendtLinje(f.root)
  assert.ok(linje, 'markeringen står i passet')
  assert.equal(linje.textContent, 'Video sendt til coach ✓ · sæt 1')
  assert.equal(linje.getAttribute('role'), 'status')
  assert.ok(button(f.root, 'Film sættet'), 'næste sæt kan stadig filmes')
})

test('4154: lukket uden at sende viser ingen markering', async t => {
  const f = fixture(t)
  await f.bridge.start('synthetic-session', 'synthetic-week')
  button(f.root, 'Film sættet').fire('click')
  await flush(); f.watchers[0].done(); await flush()
  assert.equal(sendtLinje(f.root), undefined)
  assert.equal(f.store.has(FILM_SENDT_KEY), false)
})
