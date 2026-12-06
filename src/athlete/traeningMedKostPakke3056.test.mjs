import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'

// Ordre 3056 (Marc 6. dec.: "effektivisere hvordan atleten bruger appen"). Træningen (weeks),
// dagens kostlog og parathed hentes samtidig med kostpakken, ikke efter den. Atleten sættes
// stadig først med kostPakke på (ordre 2034f), og svarene vises aldrig, hvis sessionen skiftede.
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
const { bagPort } = await import('./laesPort.mjs')

const ATLET = { id: '33333333-3333-4333-8333-333333333333', user_id: '22222222-2222-4222-8222-222222222222', name: 'Syntetisk' }
const UGE = { id: '44444444-4444-4444-8444-444444444444', athlete_id: ATLET.id, week_number: 1, start_date: '2026-12-07', sessions: [] }

// Falsk klient: kostplan_v1_plans holdes åben, til prøven slipper den. weeks svarer med én uge.
function klient({ ugeFejl = null } = {}) {
  const kald = []
  let slipKost
  const kostSvar = new Promise(r => { slipKost = r })
  return {
    kald,
    slipKost: (planer = []) => slipKost({ data: planer, error: null }),
    from(table) {
      kald.push(table)
      const svar = table === 'athletes' ? Promise.resolve({ data: { ...ATLET }, error: null })
        : table === 'kostplan_v1_plans' ? kostSvar
          : table === 'weeks' ? Promise.resolve(ugeFejl ? { data: null, error: ugeFejl } : { data: [structuredClone(UGE)], error: null })
            : Promise.resolve({ data: [], error: null })
      const q = new Proxy({}, { get: (_, navn) => navn === 'then' ? (ok, nej) => svar.then(ok, nej) : () => q })
      return q
    },
    rpc() { return Promise.resolve({ data: null, error: null }) },
  }
}

const tick = (ms = 0) => new Promise(r => setTimeout(r, ms))

// Starter fetchAthlete uden at vente. Vagten opfører sig som AthleteView: når atleten er sat,
// skifter trænings-livstiden, og den gamle lukning svarer false (sessionSkift giver false før).
function start(db, { coachAthleteId, sessionSkift = false } = {}) {
  const s = { haendelser: [], athlete: [], weeks: [], fejl: [], logs: [] }
  let atletSat = false
  const faste = {
    role: coachAthleteId ? 'coach' : 'athlete', coachAthleteId, indbakke2: false,
    session: { user: { id: ATLET.user_id, email: 'syntetisk@e2e.test' } }, sessionRefs: { current: null },
    guardSession: () => db, guardWrite: () => db, mountedRef: { current: true },
    isSessionCurrent: () => !atletSat && !s.skiftet,
    setAthlete: v => { atletSat = true; s.athlete.push(v); s.haendelser.push('athlete') },
    setAllWeeks: v => { s.weeks.push(v); s.haendelser.push('weeks') },
    setReadinessLog: () => s.haendelser.push('readiness'),
    fetchLogs: (...args) => { s.logs.push(args); s.haendelser.push('logs-start') },
    onReadError: navn => fejl => s.fejl.push([navn, fejl]),
    setLoadError: v => s.fejl.push(['loadError', v]),
    athlete: null, currentWeek: null, exerciseHistory: {}, guideStep: 0, readinessInput: {}, readinessCardRef: { current: null }, exerciseLogsReadRef: { current: { enabled: false } },
  }
  const h = lavLaesninger(new Proxy(faste, { get: (m, navn) => navn in m ? m[navn] : () => {} }))
  s.faerdig = h.fetchAthlete()
  return s
}

test('weeks er bedt om, mens kostpakken stadig er åben, og atleten sættes først med kostPakke', async () => {
  const db = klient()
  const s = start(db)
  await tick(20)
  assert.equal(db.kald.includes('kostplan_v1_plans'), true)
  assert.equal(db.kald.includes('weeks'), true, 'weeks skal være bedt om, før kostpakken har svaret')
  assert.equal(db.kald.filter(t => t === 'readiness_logs').length, 3, 'parathed hentes også samtidig')
  assert.equal(s.logs.length, 1, 'dagens kostlog startes samtidig')
  // Intet vises, før atleten er sat: Kost-fanen må ikke blinke (ordre 2034f).
  assert.deepEqual(s.haendelser.filter(h => h !== 'logs-start'), [])
  db.slipKost([{ id: 'p1' }])
  await s.faerdig
  await tick(30)
  assert.equal(s.athlete.length, 1)
  assert.equal(s.athlete[0].kostPakke, true)
  assert.equal(s.haendelser.find(h => h !== 'logs-start'), 'athlete', 'atleten sættes før ugerne')
  assert.equal(s.weeks.length, 1, 'ugerne vises, selvom vagten skifter, når atleten er sat')
  assert.equal(db.kald.filter(t => t === 'weeks').length, 1, 'weeks bedes om én gang')
  assert.equal(db.kald.filter(t => t === 'readiness_logs').length, 3)
  assert.equal(s.logs.length, 1)
  assert.equal(s.logs[0][0], ATLET.id)
  assert.equal(await s.logs[0][2], true, 'kostloggens port åbnes, når atleten er sat')
  assert.deepEqual(s.fejl, [])
})

test('skifter sessionen, mens kostpakken er åben, vises hverken atlet, uger eller fejl', async () => {
  const db = klient({ ugeFejl: { message: 'net' } })
  const s = start(db, { sessionSkift: true })
  await tick(20)
  s.skiftet = true
  db.slipKost([])
  await s.faerdig
  await tick(30)
  assert.deepEqual(s.athlete, [])
  assert.deepEqual(s.weeks, [])
  assert.deepEqual(s.fejl, [], 'en gammel læsefejl må ikke vises i den nye session')
  assert.equal(s.haendelser.includes('readiness'), false)
  assert.equal(await s.logs[0][2], false, 'kostloggens port lukkes')
})

test('coachens forhåndsvisning henter weeks, parathed og kostlog præcis én gang og ingen kostpakke', async () => {
  const db = klient()
  const s = start(db, { coachAthleteId: ATLET.id })
  await s.faerdig
  await tick(30)
  assert.equal(db.kald.includes('kostplan_v1_plans'), false)
  assert.equal(db.kald.filter(t => t === 'weeks').length, 1)
  assert.equal(db.kald.filter(t => t === 'readiness_logs').length, 3)
  assert.equal(s.logs.length, 1)
  assert.equal(s.athlete.length, 1)
  assert.equal(s.weeks.length, 1)
  assert.equal(s.haendelser.find(h => h !== 'logs-start'), 'athlete')
})

test('bagPort: læsningen startes straks; lukket port giver hverken svar eller fejl videre', async () => {
  let startet = 0
  const hent = () => { startet++; return Promise.resolve({ data: null, error: { message: 'net' } }) }
  assert.equal(bagPort(undefined, hent), hent)
  let aabn
  const run = bagPort(new Promise(r => { aabn = r }), hent)
  assert.equal(startet, 1)
  let svar = 'intet'
  run().then(v => { svar = v }, () => { svar = 'fejl' })
  await tick(10)
  assert.equal(svar, 'intet')
  aabn(false)
  await tick(10)
  assert.equal(svar, 'intet')
  const aaben = bagPort(Promise.resolve(true), () => Promise.resolve({ data: [1], error: null }))
  assert.deepEqual(await aaben(), { data: [1], error: null })
  assert.equal(startet, 1)
})
