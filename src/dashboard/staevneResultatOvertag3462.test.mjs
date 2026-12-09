// Ordre 3462: coachens "Registrér resultat" på en dag, atleten allerede har sendt, må ikke give to rækker.
// Syntetiske id'er og tal; supabase er en kædeklient, der husker hvert kald.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'

const FAKE = 'data:text/javascript,export const supabase = { from: (...a) => globalThis.__fake3462.from(...a) }'
registerHooks({ resolve(specifier, context, next) {
  if (/(?:^|\/)supabase(?:\.js)?$/.test(specifier)) return { url: FAKE, shortCircuit: true }
  if (specifier.startsWith('.') && context.parentURL && !/\.[a-z]+$/i.test(specifier)) {
    const url = new URL(specifier + '.js', context.parentURL)
    if (existsSync(url)) return { url: url.href, shortCircuit: true }
  }
  return next(specifier, context)
} })
const { lavAtletHandlinger } = await import('./atletHandlinger.js')

const ATHLETE = '34620000-0000-4000-8000-000000000001'
const DAY = '2026-12-12'

function fakeClient(athleteRows) {
  const calls = []
  globalThis.__fake3462 = { from(table) {
    const call = { table, op: 'select', filters: [] }
    calls.push(call)
    const chain = {
      select() { return chain },
      insert(values) { call.op = 'insert'; call.values = values; return chain },
      update(values) { call.op = 'update'; call.values = values; return chain },
      eq(column, value) { call.filters.push([column, value]); return chain },
      in() { return chain },
      single() { return chain },
      then(resolve, reject) {
        const data = table === 'meet_results' && call.op === 'select' ? athleteRows : call.op === 'select' ? [] : null
        return Promise.resolve({ data, error: null }).then(resolve, reject)
      },
    }
    return chain
  } }
  return calls
}

function handlers() {
  const flash = []
  const h = lavAtletHandlinger({
    meetResultForm: { meet_date: DAY, contest: { squat: true, bench: true, deadlift: true },
      squat: '205', bench: '120', deadlift: '220', savePR: false },
    selectedAthlete: { id: ATHLETE, squat: 300, bench: 300, deadlift: 300 },
    setSaving() {}, setSelectedAthlete() {}, setAthletes() {}, setMeetResultForm() {},
    fetchMeetResults: async () => {}, fetchAthletePRs: async () => {},
    showFlash: (msg, kind) => flash.push([msg, kind]),
  })
  return { h, flash }
}

test('3462: atletens sendte række for dagen overtages af coachen i stedet for en ekstra række', async () => {
  const calls = fakeClient([{ id: 'synthetic-row' }])
  const { h, flash } = handlers()
  await h.saveMeetResult()
  const writes = calls.filter(c => c.table === 'meet_results' && c.op !== 'select')
  assert.equal(writes.length, 1)
  assert.equal(writes[0].op, 'update')
  assert.deepEqual(writes[0].filters, [['id', 'synthetic-row']])
  assert.equal(writes[0].values.entered_by, 'coach')
  assert.equal(writes[0].values.total, 545)
  assert.deepEqual(flash, [['Stævneresultat registreret', 'success']])
})

test('3462: uden atletens række indsættes resultatet som før', async () => {
  const calls = fakeClient([])
  const { h } = handlers()
  await h.saveMeetResult()
  const writes = calls.filter(c => c.table === 'meet_results' && c.op !== 'select')
  assert.equal(writes.length, 1)
  assert.equal(writes[0].op, 'insert')
  assert.equal(writes[0].values.entered_by, 'coach') // 3534: 3483 saetter coach eksplicit (kolonnens standard)
  assert.equal(writes[0].values.meet_date, DAY)
})
