import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'
import { mergeAthleteSetInputs } from '../athleteTrainingInputs.js'

// Ordre 3507: atletens Program-fane. Kun syntetiske data; tjenestegrænsen er falsk (som i anbefaletVaegtSkrivning2823.test.js).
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

// Fund 1: "Spring over" gemmer weight 0 og reps_completed 0. Efter "Fortryd" stod felterne på "0" og "0",
// og et tryk på Log gemte et gennemført sæt på 0 kg x 0 reps i stedet for planens reps.
test('et sprunget sæt fylder ikke 0 kg og 0 reps i felterne (Fortryd spring over)', () => {
  const merged = mergeAthleteSetInputs({}, [
    { exercise_id: 'ex1', set_number: 1, weight: 100, reps_completed: 5, skipped: false },
    { exercise_id: 'ex1', set_number: 2, weight: 0, reps_completed: 0, skipped: true },
  ])
  assert.equal(merged.ex1_1.weight, '100')
  assert.equal(merged.ex1_1.reps, '5')
  assert.equal(merged.ex1_2.weight, '')
  assert.equal(merged.ex1_2.reps, '')
})

test('et rigtigt logget sæt med 0 kg beholder 0 (kun sprungne sæt tømmes)', () => {
  const merged = mergeAthleteSetInputs({}, [{ exercise_id: 'ex1', set_number: 1, weight: 0, reps_completed: 8, skipped: false }])
  assert.equal(merged.ex1_1.weight, '0')
  assert.equal(merged.ex1_1.reps, '8')
})

// Fund 2: fetchPastLogs havde ingen anmodningsvagt. Bladrer atleten hurtigt til uge 1 og så uge 2, og lander svaret
// for uge 1 sidst, viste uge 2 uge 1's logs: alle pas i uge 2 stod som ikke logget.
function forsinketKlient() {
  const kald = []
  return {
    kald,
    from() {
      const q = {
        select() { return q }, eq() { return q },
        in(_col, ids) { q.ids = ids; return q },
        then(resolve, reject) {
          return new Promise(r => kald.push({ ids: q.ids, svar: r })).then(resolve, reject)
        },
      }
      return q
    },
  }
}

const uge = (n) => ({ id: `w${n}`, week_number: n, sessions: [{ id: `s${n}`, exercises: [{ id: `ex${n}` }] }] })

test('et sent svar for en tidligere valgt uge overskriver ikke den viste uges logs', async () => {
  const klient = forsinketKlient()
  let pastLogs = 'urørt'
  const setPastLogs = v => { pastLogs = v }
  // AthleteView laver fabrikken på ny ved hver gengivelse; hvert klik kommer fra sin egen instans.
  const lav = () => lavLaesninger({ setPastLogs, onReadError: () => () => {}, guardSession: () => klient })
  const a = lav().fetchPastLogs(uge(1), 'atlet')
  const b = lav().fetchPastLogs(uge(2), 'atlet')
  await new Promise(r => setImmediate(r))
  assert.equal(klient.kald.length, 2)
  klient.kald[1].svar({ data: [{ exercise_id: 'ex2', set_number: 1 }], error: null })
  await b
  klient.kald[0].svar({ data: [{ exercise_id: 'ex1', set_number: 1 }], error: null })
  await a
  assert.deepEqual(pastLogs, [{ exercise_id: 'ex2', set_number: 1 }])
})

test('en uge uden øvelser efter en ventende læsning står tom, også når den gamle læsning lander', async () => {
  const klient = forsinketKlient()
  let pastLogs = 'urørt'
  const setPastLogs = v => { pastLogs = v }
  const lav = () => lavLaesninger({ setPastLogs, onReadError: () => () => {}, guardSession: () => klient })
  const a = lav().fetchPastLogs(uge(1), 'atlet')
  await lav().fetchPastLogs({ id: 'w2', sessions: [] }, 'atlet')
  await new Promise(r => setImmediate(r))
  klient.kald[0].svar({ data: [{ exercise_id: 'ex1', set_number: 1 }], error: null })
  await a
  assert.deepEqual(pastLogs, [])
})
