import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'

// Ordre 3197 (F3181 fund F1, F6, F28): Dagsform må ikke give to rækker samme dag, knappen frigives altid,
// og coachens "sidst set" skal faktisk sendes. Kun syntetiske id'er.
registerHooks({ resolve(specifier, context, next) {
  if (/(?:^|\/)supabase(?:\.js)?$/.test(specifier) || specifier.endsWith('/progressionState.js')) {
    return { url: new URL('../appRev2Fakes.mjs', import.meta.url).href, shortCircuit: true }
  }
  if (specifier.startsWith('.') && context.parentURL && !/\.[a-z]+$/i.test(specifier)) {
    const url = new URL(specifier + '.js', context.parentURL)
    if (existsSync(url)) return { url: url.href, shortCircuit: true }
  }
  return next(specifier, context)
} })
const { lavLaesninger } = await import('./laesninger.js')

const ATLET = { id: '33333333-3333-4333-8333-333333333333', user_id: '22222222-2222-4222-8222-222222222222' }
const RAEKKE = '55555555-5555-4555-8555-555555555555'
const INPUT = { kort: true, sleep: '7', energy: '4' }
const tick = (ms = 0) => new Promise(r => setTimeout(r, ms))

// Falsk readiness_logs: rækker gemmes i en liste, så en dublet kan ses. forsinkelse holder hvert svar åbent lidt.
function tabel({ rows = [], kast = false, forsinkelse = 5 } = {}) {
  const db = { rows, inserts: [], updates: [], opslag: 0 }
  const svar = v => new Promise(r => setTimeout(() => r(v), forsinkelse))
  db.from = () => {
    if (kast) throw new Error('net nede')
    return {
      select: () => {
        const filtre = {}
        const q = { eq: (k, v) => { filtre[k] = v; return q }, limit: () => { db.opslag++; return svar({ data: db.rows.filter(r => Object.entries(filtre).every(([k, v]) => r[k] === v)).map(r => ({ id: r.id })), error: null }) } }
        return q
      },
      insert: async p => { db.inserts.push(p); await svar(); db.rows.push({ ...p, id: `ny-${db.rows.length}` }); return { error: null } },
      // Ordre 3611: update(...).eq(...).select('id') giver de rammede rækker.
      update: p => ({ eq: (k, v) => {
        const skrevet = (async () => { db.updates.push({ p, [k]: v }); await svar(); Object.assign(db.rows.find(r => r.id === v), p); return { error: null } })()
        return Object.assign(skrevet, { select: () => skrevet.then(r => ({ ...r, data: [{ id: v }] })) })
      } }),
    }
  }
  return db
}
function fabrik(db) {
  const s = { saving: [], fejl: [], log: [] }
  const h = lavLaesninger({ athlete: ATLET, readinessInput: INPUT, guardWrite: () => db,
    setSavingReadiness: v => s.saving.push(v), setReadinessError: v => s.fejl.push(v), setReadinessLog: v => s.log.push(v) })
  return { ...s, h }
}

test('to tryk lige efter hinanden giver én række (vagten overlever, at fabrikken bygges igen)', async () => {
  const db = tabel()
  const a = fabrik(db), b = fabrik(db)
  await Promise.all([a.h.saveReadiness(), b.h.saveReadiness()])
  assert.equal(db.inserts.length, 1)
  assert.equal(db.rows.length, 1)
  assert.deepEqual(b.saving, [], 'andet tryk gør intet, mens det første gemmer')
  assert.deepEqual(a.saving, [true, false])
  // Bagefter er vagten fri: et nyt tryk retter dagens række i stedet for at indsætte.
  const c = fabrik(db)
  await c.h.saveReadiness()
  assert.equal(db.inserts.length, 1)
  assert.equal(db.updates.length, 1)
  assert.equal(db.rows.length, 1)
})

test('findes dagens række allerede på serveren (anden enhed), opdateres den i stedet for en ny insert', async () => {
  const { today } = await import('../athleteShared.js')
  const db = tabel({ rows: [{ id: RAEKKE, athlete_id: ATLET.id, logged_date: today(), energy: 2 }] })
  const f = fabrik(db)
  await f.h.saveReadiness()
  assert.equal(db.opslag, 1)
  assert.equal(db.inserts.length, 0)
  assert.equal(db.updates.length, 1)
  assert.equal(db.updates[0].id, RAEKKE)
  assert.equal(db.rows.length, 1)
  assert.equal(db.rows[0].energy, 4)
  assert.equal(f.log.at(-1).energy, 4)
  assert.deepEqual(f.fejl.filter(Boolean), [])
})

test('kaster kaldet, frigives knap og vagt, og atleten ser den almindelige fejl', async () => {
  const f = fabrik(tabel({ kast: true }))
  await f.h.saveReadiness()
  assert.deepEqual(f.saving, [true, false])
  assert.match(f.fejl.at(-1), /Kunne ikke gemme parathed/)
  const db = tabel()
  await fabrik(db).h.saveReadiness()
  assert.equal(db.inserts.length, 1, 'vagten er fri efter kastet')
})

test('profiles.last_seen sendes ved atletens login; en fejl vises ikke for atleten', async () => {
  for (const fejl of [null, { message: 'rls' }]) {
    const sendt = []
    const db = {
      from(table) {
        const svar = table === 'athletes' ? { data: { ...ATLET }, error: null } : { data: [], error: null }
        const kaede = { felter: null }
        const q = new Proxy({}, { get: (_, navn) => {
          if (navn === 'then') return (ok, nej) => { if (table === 'profiles') sendt.push(kaede.felter); return Promise.resolve(table === 'profiles' ? { data: null, error: fejl } : svar).then(ok, nej) }
          return (...args) => { if (navn === 'update') kaede.felter = args[0]; return q }
        } })
        return q
      },
      rpc: () => Promise.resolve({ data: null, error: null }),
    }
    const loadFejl = []
    const faste = {
      role: 'athlete', coachAthleteId: undefined, indbakke2: false, session: { user: { id: ATLET.user_id, email: 'syntetisk@e2e.test' } }, sessionRefs: { current: null },
      guardSession: () => db, guardWrite: () => db, mountedRef: { current: true }, isSessionCurrent: () => true,
      setLoadError: v => loadFejl.push(v), onReadError: () => () => {},
      athlete: null, currentWeek: null, exerciseHistory: {}, guideStep: 0, readinessInput: {}, readinessCardRef: { current: null }, exerciseLogsReadRef: { current: { enabled: false } },
    }
    const h = lavLaesninger(new Proxy(faste, { get: (m, navn) => navn in m ? m[navn] : () => {} }))
    await h.fetchAthlete()
    await tick(20)
    assert.equal(sendt.length, 1, 'opdateringen skal faktisk sendes (then kaldt)')
    assert.equal(typeof sendt[0].last_seen, 'string')
    assert.deepEqual(loadFejl.filter(Boolean), [])
  }
})
