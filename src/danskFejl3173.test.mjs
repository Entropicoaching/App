import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { danskFejl, DANSK_NETFEJL } from './danskFejl.js'

// Ordre 3173: engelske og tekniske fejltekster fra Supabase, Postgres og fetch vises ikke for atleten eller coachen.
const ENGELSK = /violates|row-level|duplicate key|JWT|Failed to fetch|undefined|null\b|NaN/

test('3173 danskFejl: engelsk og teknisk tekst bliver til den danske reserve', () => {
  assert.equal(danskFejl({ message: 'new row violates row-level security policy for table "athletes"' }, 'Prøv igen.'), 'Prøv igen.')
  assert.equal(danskFejl({ message: 'JWT expired' }, 'Prøv igen.'), 'Prøv igen.')
  assert.equal(danskFejl({ message: 'duplicate key value violates unique constraint' }, 'R'), 'R')
  assert.equal(danskFejl(Error('The operation was aborted.'), 'R'), 'R')
})

test('3173 danskFejl: netfejl får dansk forbindelsestekst', () => {
  for (const m of ['Failed to fetch', 'NetworkError when attempting to fetch resource.', 'Load failed', 'TypeError: fetch failed'])
    assert.equal(danskFejl({ message: m }, 'R'), DANSK_NETFEJL)
})

test('3173 danskFejl: tom, undefined og null giver reserven, aldrig ordet', () => {
  for (const e of [null, undefined, {}, { message: '' }, { message: 'undefined' }, { message: 'null' }, { message: 42 }, 'undefined'])
    assert.equal(danskFejl(e, 'R'), 'R')
})

test('3173 danskFejl: danske tekster fra egen kode og databasen beholdes', () => {
  for (const m of ['skrivning afvist', 'Videolageret svarede ikke', 'Videoens atlet eller saet er aendret. Proev igen.',
    'Forbindelsen blev afbrudt. Prøv igen', 'Kun atleter kan sende video'])
    assert.equal(danskFejl({ message: m }, 'R'), m)
  assert.equal(danskFejl('Log ind igen', 'R'), 'Log ind igen')
})

// Coachens seks skrivninger i atletHandlinger.js (ændring 5 til 10): kun databasegrænsen erstattes.
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("FEJLTEKSTER-3173.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavAtletHandlinger
try { ({ lavAtletHandlinger } = await import('./dashboard/atletHandlinger.js')) } finally { guard.deregister() }

function coach(message) {
  globalThis[Symbol.for('FEJLTEKSTER-3173.database')] = {
    from() {
      const query = {}
      for (const op of ['insert', 'update', 'upsert', 'delete', 'eq', 'select', 'single']) query[op] = () => query
      query.then = (resolve, reject) => Promise.resolve({ data: null, error: { message } }).then(resolve, reject)
      return query
    },
  }
  const flashes = [], pending = [], noop = () => {}
  const h = lavAtletHandlinger({
    askConfirm: (_t, fn) => { pending.push(fn()) },
    selectedAthlete: { id: 'a' }, session: { user: { id: 'c' } }, warmupTemplates: [{ id: 't1', exercise_category: 'squat', athlete_id: 'a' }],
    meetPlanForm: { meet_type: 'DM', squat1: '100', squat2: '', squat3: '', bench1: '', bench2: '', bench3: '', dead1: '', dead2: '', dead3: '', notes: '' },
    newAthlete: { name: 'Prøveatlet', status: 'active' }, emptyNewAthlete: {},
    setAthletes: noop, setShowDeleteModal: noop, setView: noop, setEditingWarmup: noop, setWarmupNewStep: noop,
    setSavingMeetPlan: noop, setMeetResults: noop, setSaving: noop, setShowAddModal: noop, setAddStep: noop, setNewAthlete: noop,
    fetchMeetPlan: async () => {}, fetchWarmupTemplates: noop,
    showFlash: (msg, type) => { flashes.push({ msg, type }) },
  })
  return { h, flashes, pending }
}

const kald = [
  ['saveMeetPlan', h => h.saveMeetPlan('a'), 'Kunne ikke gemme stævneplanen: '],
  ['saveWarmupTemplate', h => h.saveWarmupTemplate('squat', ['x'], 'a'), 'Kunne ikke gemme opvarmningen: '],
  ['deleteWarmupTemplate', h => h.deleteWarmupTemplate('t1'), 'Kunne ikke slette opvarmningen: '],
  ['addAthlete', h => h.addAthlete(), 'Kunne ikke oprette atlet: '],
  ['deleteMeetResult', h => h.deleteMeetResult('m1'), 'Kunne ikke slette resultatet: '],
  ['deleteAthlete', h => h.deleteAthlete(), 'Kunne ikke slette atleten: '],
]
for (const [navn, run, start] of kald) {
  test(`3173 ${navn}: engelsk databasefejl vises på dansk`, async () => {
    const f = coach('new row violates row-level security policy')
    await run(f.h)
    await Promise.all(f.pending)
    assert.deepEqual(f.flashes, [{ msg: start + 'prøv igen.', type: 'error' }])
  })
  test(`3173 ${navn}: netfejl vises som forbindelsestekst`, async () => {
    const f = coach('Failed to fetch')
    await run(f.h)
    await Promise.all(f.pending)
    assert.deepEqual(f.flashes, [{ msg: start + DANSK_NETFEJL, type: 'error' }])
  })
}

// Atletens fire steder (ændring 1 til 4): hver tekst går gennem danskFejl med en dansk reserve.
const src = path => readFileSync(new URL(path, import.meta.url), 'utf8')
test('3173 atlet: delte analyser viser dansk tekst ved hentefejl', () => {
  const s = src('./athlete/laesninger.js')
  assert.match(s, /setSharedVideoError\(danskFejl\(error, 'Dine analyser kunne ikke hentes'\)\)/)
  assert.doesNotMatch(s, /setSharedVideoError\(error\.message/)
})
test('3173 atlet: videobroens tre fejlsvar går gennem danskFejl', () => {
  const s = src('./athlete/useVideoCoachBro.js')
  assert.match(s, /catch \(error\) \{ reply\(\{ ok: false, error: danskFejl\(error, 'Videoen kunne ikke gøres klar\. Prøv igen\.'\) \}\)/)
  assert.match(s, /`Video kunne ikke uploades: \$\{danskFejl\(upload\.error, 'prøv igen\.'\)\}`/)
  assert.match(s, /reply\(\{ ok: false, error: danskFejl\(result\.error, 'Analysen kunne ikke sendes'\) \}\)/)
  assert.doesNotMatch(s, /error: error\.message \}|upload\.error\.message|result\.error\.message/)
})
test('3173 atlet: ingen engelsk tekst i reserverne', () => {
  for (const r of ['Dine analyser kunne ikke hentes', 'Videoen kunne ikke gøres klar. Prøv igen.', 'Analysen kunne ikke sendes', 'prøv igen.'])
    assert.doesNotMatch(r, ENGELSK)
})
