import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'

// Ordre 3578: findes dagens række allerede, men opslaget før gem ser den ikke (fejlet opslag eller anden telefon),
// giver insert 23505. Atletens nye svar skal så rette dagens række og ikke smides væk, mens gamle tal vises som gemt.
// Kun syntetiske id'er.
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
const { today } = await import('../athleteShared.js')

const ATLET = { id: '33333333-3333-4333-8333-333333333333', user_id: '22222222-2222-4222-8222-222222222222' }
const RAEKKE = '55555555-5555-4555-8555-555555555555'
const INPUT = { kort: true, sleep: '7', energy: '4' }

// Falsk readiness_logs med nøglen én pr. dag. Opslaget fejler (net), så appen tror, dagen er tom.
function tabel({ opdateringFejler = false } = {}) {
  const db = { rows: [{ id: RAEKKE, athlete_id: ATLET.id, logged_date: today(), sleep_hours: 6, energy: 2 }], inserts: 0, updates: [] }
  db.from = () => ({
    select: () => {
      const q = { eq: () => q, limit: async () => ({ data: null, error: { message: 'net hikke' } }) }
      return q
    },
    insert: async p => {
      db.inserts++
      if (db.rows.some(r => r.athlete_id === p.athlete_id && r.logged_date === p.logged_date)) {
        return { error: { code: '23505', message: 'duplicate key value violates unique constraint "readiness_logs_en_pr_dag"' } }
      }
      db.rows.push({ ...p, id: 'ny' }); return { error: null }
    },
    update: p => {
      const filtre = {}
      const q = {
        eq: (k, v) => { filtre[k] = v; return q },
        select: async () => {
          db.updates.push({ p, filtre: { ...filtre } })
          if (opdateringFejler) return { data: null, error: { message: 'net nede' } }
          const ramt = db.rows.filter(r => Object.entries(filtre).every(([k, v]) => r[k] === v))
          ramt.forEach(r => Object.assign(r, p))
          return { data: ramt.map(r => ({ ...r })), error: null }
        },
        then: (ok, nej) => q.select().then(ok, nej),
      }
      return q
    },
  })
  return db
}
function fabrik(db) {
  const s = { saving: [], fejl: [], log: [] }
  const h = lavLaesninger({ athlete: ATLET, readinessInput: INPUT, guardWrite: () => db,
    setSavingReadiness: v => s.saving.push(v), setReadinessError: v => s.fejl.push(v), setReadinessLog: v => s.log.push(v) })
  return { ...s, h }
}

test('23505 efter et fejlet opslag: atletens nye svar retter dagens række, én række, ingen fejl', async () => {
  const db = tabel()
  const f = fabrik(db)
  await f.h.saveReadiness()
  assert.equal(db.inserts, 1)
  assert.equal(db.rows.length, 1, 'stadig én række på dagen')
  assert.equal(db.rows[0].energy, 4, 'serveren har atletens nye energi, ikke den gamle')
  assert.equal(db.updates.length, 1)
  assert.deepEqual(db.updates[0].filtre, { athlete_id: ATLET.id, logged_date: today() })
  assert.equal(f.log.at(-1).energy, 4, 'Hjem viser det, der står på serveren')
  assert.deepEqual(f.fejl.filter(Boolean), [])
  assert.deepEqual(f.saving, [true, false])
})

test('23505 og rettelsen fejler også: atleten ser fejlen, intet vises som gemt', async () => {
  const db = tabel({ opdateringFejler: true })
  const f = fabrik(db)
  await f.h.saveReadiness()
  assert.equal(db.rows[0].energy, 2)
  assert.deepEqual(f.log, [], 'intet vises som gemt, når serveren ikke har svarene')
  assert.match(f.fejl.at(-1), /Kunne ikke gemme parathed/)
  assert.deepEqual(f.saving, [true, false])
})
