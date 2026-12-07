import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'

// Ordre 3222 (F19 i plan 3181): en rullende læsning af sæt-loggen, der startede før serveren
// bekræftede en rettelse, må ikke lægge den gamle række oven på den bekræftede. Kun syntetiske id'er.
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
const { noterBekraeftet, laesningStarter, bekraeftetEfter } = await import('./bekraeftedeSaet.mjs')

const ATLET = 'a3222aaa-3333-4333-8333-333333333333'
const OEVELSE = 'e3222eee-6666-4666-8666-666666666666'
const UGE = { id: 'w3222www-4444-4444-8444-444444444444', sessions: [{ id: 's1', exercises: [{ id: OEVELSE }] }] }

// Sæt-loggen svarer først, når testen slipper svaret.
function langsomKlient() {
  const svar = []
  return { svar, from() {
    let slip
    const p = new Promise(r => { slip = r })
    svar.push(rows => slip({ data: rows, error: null }))
    const q = new Proxy({}, { get: (_, navn) => navn === 'then' ? (ok, nej) => p.then(ok, nej) : () => q })
    return q
  } }
}

function vaert(db, { tracked }) {
  const tilstand = { logs: [], inputs: {} }
  const ref = { current: { enabled: true, athleteId: ATLET, weekId: UGE.id, request: 0 } }
  const faste = {
    role: 'athlete', session: { user: { id: 'u' } }, sessionRefs: { current: null },
    guardSession: () => db, guardWrite: () => db, mountedRef: { current: true }, isSessionCurrent: () => true,
    onReadError: () => () => {}, setLoadError: () => {},
    setExerciseLogs: v => { tilstand.logs = typeof v === 'function' ? v(tilstand.logs) : v },
    setLogInputs: v => { tilstand.inputs = typeof v === 'function' ? v(tilstand.inputs) : v },
    athlete: { id: ATLET }, currentWeek: UGE, exerciseHistory: {}, guideStep: 0, readinessInput: {}, readinessCardRef: { current: null },
    exerciseLogsReadRef: tracked ? ref : null,
  }
  return { tilstand, laes: lavLaesninger(new Proxy(faste, { get: (m, navn) => navn in m ? m[navn] : () => {} })) }
}

const gammel = { id: 'r1', athlete_id: ATLET, exercise_id: OEVELSE, set_number: 1, weight: 100, reps_completed: 5 }
const rettet = { ...gammel, weight: 105 }
const tick = () => new Promise(r => setTimeout(r, 0))

for (const tracked of [false, true]) {
  test(`bekræftet rettelse står efter en læsning, der startede før bekræftelsen (${tracked ? 'Entropi 2' : 'gammel visning'})`, async () => {
    const db = langsomKlient()
    const { tilstand, laes } = vaert(db, { tracked })
    tilstand.logs = [gammel]
    const laesning = laes.fetchExerciseLogs(ATLET, UGE)
    await tick()
    // Atleten retter sættet; serveren bekræfter, mens læsningen stadig er undervejs.
    tilstand.logs = [rettet]
    noterBekraeftet(ATLET, OEVELSE, 1)
    db.svar[0]([gammel])
    await laesning
    assert.equal(tilstand.logs.length, 1)
    assert.equal(tilstand.logs[0].weight, 105, 'den gamle læsning må ikke overskrive den bekræftede rettelse')
    assert.notEqual(tilstand.inputs[`${OEVELSE}_1`]?.weight, '100', 'feltet må heller ikke få den gamle vægt')
  })
}

test('en læsning startet efter bekræftelsen vinder igen (serverens række)', async () => {
  const db = langsomKlient()
  const { tilstand, laes } = vaert(db, { tracked: false })
  tilstand.logs = [rettet]
  noterBekraeftet(ATLET, OEVELSE, 1)
  const laesning = laes.fetchExerciseLogs(ATLET, UGE)
  await tick()
  db.svar[0]([{ ...rettet, weight: 110 }])
  await laesning
  assert.deepEqual(tilstand.logs.map(l => l.weight), [110])
})

test('fortrudt sæt kommer ikke tilbage fra en læsning startet før sletningen', async () => {
  const db = langsomKlient()
  const { tilstand, laes } = vaert(db, { tracked: false })
  tilstand.logs = [gammel]
  const laesning = laes.fetchExerciseLogs(ATLET, UGE)
  await tick()
  tilstand.logs = []
  noterBekraeftet(ATLET, OEVELSE, 1)
  db.svar[0]([gammel])
  await laesning
  assert.deepEqual(tilstand.logs, [])
})

test('bekræftelser er pr. atlet og pr. sæt', () => {
  const start = laesningStarter()
  noterBekraeftet('anden-atlet', OEVELSE, 2)
  assert.deepEqual([...bekraeftetEfter(ATLET, start)], [])
  assert.deepEqual([...bekraeftetEfter('anden-atlet', start)], [`${OEVELSE}_2`])
})
