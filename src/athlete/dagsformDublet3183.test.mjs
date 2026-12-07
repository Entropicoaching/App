import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'

// Ordre 3183 (fund F1 i 3181): saveReadiness må ikke give to parathedsrækker samme dag. Findes dagens række på
// serveren (anden enhed, eller læsningen fejlede, så formularen vises igen), opdateres den. Dobbelttryk giver
// én skrivning. Et kast efterlader ikke savingReadiness sand (fund F28). Kun syntetiske id'er.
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

const ATLET = { id: '33333333-3333-4333-8333-333333333333' }

// Falsk PostgREST-kæde for readiness_logs: select svarer med serverens rækker, insert og update registreres.
function skriver({ serverRows = [], delayMs = 0, opslagKaster = false, insertKaster = false } = {}) {
  const writes = []
  return { writes, from(table) {
    const call = { table, method: 'GET', filters: [] }
    const chain = {
      select() { if (opslagKaster) throw new TypeError('ingen select her'); return chain },
      insert(row) { if (insertKaster) throw new Error('net væk'); call.method = 'POST'; call.row = { ...row }; return chain },
      update(patch) { call.method = 'PATCH'; call.patch = { ...patch }; return chain },
      eq(column, value) { call.filters.push([column, value]); return chain },
      limit() { return chain },
      then(resolve, reject) {
        const answer = () => {
          if (call.method !== 'GET') { writes.push(call); return { data: null, error: null } }
          return { data: serverRows.filter(r => call.filters.every(([c, v]) => r[c] === v)), error: null }
        }
        const p = delayMs ? new Promise(r => setTimeout(() => r(answer()), delayMs)) : Promise.resolve(answer())
        return p.then(resolve, reject)
      },
    }
    return chain
  } }
}

function byg(db) {
  const s = { log: [], fejl: [], saving: [] }
  const { saveReadiness } = lavLaesninger({ athlete: ATLET, readinessInput: { kort: true, sleep: '7', energy: '4' }, guardWrite: () => db,
    setSavingReadiness: v => s.saving.push(v), setReadinessError: v => s.fejl.push(v), setReadinessLog: v => s.log.push(v) })
  return { saveReadiness, ...s }
}

test('dagens række findes på serveren men ikke i appen: update af rækken, ikke en ny insert', async () => {
  const db = skriver({ serverRows: [{ id: 'raekke-i-dag', athlete_id: ATLET.id, logged_date: today() }] })
  const r = byg(db)
  await r.saveReadiness()
  assert.equal(db.writes.length, 1)
  assert.equal(db.writes[0].method, 'PATCH')
  assert.deepEqual(db.writes[0].filters, [['id', 'raekke-i-dag']])
  assert.equal(db.writes[0].patch.energy, 4)
  assert.equal(r.log.length, 1)
  assert.deepEqual(r.fejl.filter(Boolean), [])
})

test('ingen række i dag: insert som før, og opslaget skete først', async () => {
  const db = skriver({ serverRows: [] })
  const r = byg(db)
  await r.saveReadiness()
  assert.equal(db.writes.length, 1)
  assert.equal(db.writes[0].method, 'POST')
  assert.equal(db.writes[0].row.athlete_id, ATLET.id)
  assert.equal(r.log.length, 1)
})

test('dobbelttryk før gen-rendering giver én skrivning, og vagten frigives bagefter', async () => {
  const db = skriver({ serverRows: [], delayMs: 5 })
  const r = byg(db)
  await Promise.all([r.saveReadiness(), r.saveReadiness(), r.saveReadiness()])
  assert.equal(db.writes.length, 1)
  assert.deepEqual(r.saving, [true, false])
  await r.saveReadiness()
  assert.equal(db.writes.length, 2, 'efter frigivelse kan der gemmes igen')
})

test('klient uden select (ældre prøver, fejlet opslag): falder tilbage til insert', async () => {
  const db = skriver({ opslagKaster: true })
  const r = byg(db)
  await r.saveReadiness()
  assert.equal(db.writes.length, 1)
  assert.equal(db.writes[0].method, 'POST')
})

test('kast under skrivning: fejl vises, savingReadiness nulstilles, vagten frigives', async () => {
  const db = skriver({ insertKaster: true })
  const r = byg(db)
  await r.saveReadiness()
  assert.deepEqual(r.saving, [true, false])
  assert.match(r.fejl.at(-1), /Kunne ikke gemme/)
  assert.equal(r.log.length, 0)
  const igen = skriver({ serverRows: [] })
  const r2 = byg(igen)
  await r2.saveReadiness()
  assert.equal(igen.writes.length, 1, 'vagten er frigivet for atleten')
})
