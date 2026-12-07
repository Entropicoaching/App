import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'

// Ordre 3056 (Marc 6. dec.: "effektivisere hvordan atleten bruger appen"). Træningen (weeks)
// og parathed hentes samtidig med kostpakken, ikke efter den. Atleten sættes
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

const ATLET = { id: '33333333-3333-4333-8333-333333333333', user_id: '22222222-2222-4222-8222-222222222222', name: 'Syntetisk', notes: 'Note' }
const UGE = { id: '44444444-4444-4444-8444-444444444444', athlete_id: ATLET.id, week_number: 1, start_date: '2026-12-07', sessions: [] }
const VALG = { version: 1, choices: { ekstra: ['x'] } }

// Falsk klient: mobilitetstabellen holdes åben, til prøven slipper den. Alt andet svarer straks.
function klient() {
  const kald = []
  let slip
  const mobilSvar = new Promise(r => { slip = r })
  return {
    kald,
    slipMobil: svar => slip(svar),
    from(table) {
      kald.push(table)
      const svar = table === 'athletes' ? Promise.resolve({ data: { ...ATLET }, error: null })
        : table === 'coach_mobility_choices_v1' ? mobilSvar
          : table === 'weeks' ? Promise.resolve({ data: [structuredClone(UGE)], error: null })
            : table === 'kostplan_v1_plans' ? Promise.resolve({ data: [{ id: 'p1' }], error: null })
              : Promise.resolve({ data: [], error: null })
      const q = new Proxy({}, { get: (_, navn) => navn === 'then' ? (ok, nej) => svar.then(ok, nej) : () => q })
      return q
    },
    rpc() { return Promise.resolve({ data: null, error: null }) },
  }
}

const tick = (ms = 0) => new Promise(r => setTimeout(r, ms))

function start(db) {
  const s = { athlete: [], weeks: [], fejl: [], skiftet: false }
  const faste = {
    role: 'athlete', coachAthleteId: undefined, indbakke2: false,
    session: { user: { id: ATLET.user_id, email: 'syntetisk@e2e.test' } }, sessionRefs: { current: null },
    guardSession: () => db, guardWrite: () => db, mountedRef: { current: true },
    isSessionCurrent: () => !s.skiftet,
    setAthlete: v => { s.athlete.push(v) },
    setAllWeeks: v => { s.weeks.push(v) },
    onReadError: navn => fejl => s.fejl.push([navn, fejl]),
    setLoadError: v => s.fejl.push(['loadError', v]),
    athlete: null, currentWeek: null, exerciseHistory: {}, guideStep: 0, readinessInput: {}, readinessCardRef: { current: null }, exerciseLogsReadRef: { current: { enabled: false } },
  }
  const h = lavLaesninger(new Proxy(faste, { get: (m, navn) => navn in m ? m[navn] : () => {} }))
  s.faerdig = h.fetchAthlete()
  return s
}

test('weeks og kostpakke er bedt om, mens mobilitetsvalget er åbent, og valget står på atleten bagefter', async () => {
  const db = klient()
  const s = start(db)
  await tick(30)
  assert.equal(db.kald.includes('coach_mobility_choices_v1'), true)
  assert.equal(db.kald.includes('weeks'), true, 'weeks skal være bedt om, før mobilitetsvalget har svaret')
  assert.equal(db.kald.includes('kostplan_v1_plans'), true, 'kostpakken skal være bedt om, før mobilitetsvalget har svaret')
  assert.equal(s.athlete.length, 0, 'atleten sættes først med valget (intet blink i mobilitetskortet)')
  db.slipMobil({ data: [{ athlete_id: ATLET.id, choices: VALG.choices }], error: null })
  await s.faerdig
  await tick(30)
  assert.equal(s.athlete.length, 1)
  assert.equal(s.athlete[0].kostPakke, true)
  assert.match(s.athlete[0].notes, /ekstra/, 'mobilitetsvalget står i noten')
  assert.equal(db.kald.filter(t => t === 'coach_mobility_choices_v1').length, 1, 'ingen dobbelte kald')
  assert.equal(db.kald.filter(t => t === 'weeks').length, 1)
  assert.equal(db.kald.filter(t => t === 'kostplan_v1_plans').length, 1)
})

test('fejl i mobilitetslæsningen giver rækken uændret', async () => {
  const db = klient()
  const s = start(db)
  await tick(30)
  db.slipMobil({ data: null, error: { message: 'mangler' } })
  await s.faerdig
  assert.equal(s.athlete.length, 1)
  assert.equal(s.athlete[0].notes, 'Note')
  assert.equal(s.athlete[0].kostPakke, true)
})

test('skifter sessionen, mens mobilitetsvalget er åbent, sættes atleten ikke', async () => {
  const db = klient()
  const s = start(db)
  await tick(30)
  s.skiftet = true
  db.slipMobil({ data: [{ athlete_id: ATLET.id, choices: VALG.choices }], error: null })
  await s.faerdig
  await tick(30)
  assert.equal(s.athlete.length, 0)
  assert.equal(s.weeks.length, 0)
})
