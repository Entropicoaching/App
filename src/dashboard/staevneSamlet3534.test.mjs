// Ordre 3534: coachens saveMeetResult efter fletning af 3462, 3483, 3489 og 3459. Rækken overtages eller
// indsættes (23505 retter coachens egen række), og en fejlet opdatering af atleten eller læsning af
// rekorder giver ingen ny rekord og én dansk besked. Syntetiske id'er og tal.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'

const FAKE = 'data:text/javascript,export const supabase = { from: (...a) => globalThis.__fake3534.from(...a) }'
registerHooks({ resolve(specifier, context, next) {
  if (/(?:^|\/)supabase(?:\.js)?$/.test(specifier)) return { url: FAKE, shortCircuit: true }
  if (specifier.startsWith('.') && context.parentURL && !/\.[a-z]+$/i.test(specifier)) {
    const url = new URL(specifier + '.js', context.parentURL)
    if (existsSync(url)) return { url: url.href, shortCircuit: true }
  }
  return next(specifier, context)
} })
const { lavAtletHandlinger } = await import('./atletHandlinger.js')

const ATHLETE = '35340000-0000-4000-8000-000000000001'
const DAY = '2026-12-12'
const FEJL = { code: '500', message: 'synthetic' }

// svar: nøgle "tabel:handling" giver en liste af svar, der bruges i rækkefølge (sidste gentages);
// et Error-objekt kastes.
function fakeClient(svar) {
  const calls = []
  const brugt = {}
  globalThis.__fake3534 = { from(table) {
    const call = { table, op: 'select', filters: [] }
    const chain = {
      select() { return chain },
      insert(values) { call.op = 'insert'; call.values = values; return chain },
      update(values) { call.op = 'update'; call.values = values; return chain },
      eq(column, value) { call.filters.push([column, value]); return chain },
      in() { return chain }, limit() { return chain }, single() { return chain },
      then(resolve, reject) {
        calls.push(call)
        const key = `${table}:${call.op}`
        const liste = svar[key] || [{ data: call.op === 'select' ? [] : null, error: null }]
        const i = brugt[key] = (brugt[key] ?? -1) + 1
        const r = liste[Math.min(i, liste.length - 1)]
        return (r instanceof Error ? Promise.reject(r) : Promise.resolve(r)).then(resolve, reject)
      },
    }
    return chain
  } }
  return calls
}

function handlers(form = {}, extra = {}) {
  const log = { flash: [], saving: [], form: [] }
  const h = lavAtletHandlinger({
    meetResultForm: { meet_date: DAY, contest: { squat: true, bench: true, deadlift: true },
      squat: '205', bench: '120', deadlift: '220', bodyweight: '', notes: '',
      setOffseason: true, clearDate: true, newDate: '', savePR: true, ...form },
    selectedAthlete: { id: ATHLETE, status: 'peaking', squat: 200, bench: 115, deadlift: 210 },
    setSaving: v => log.saving.push(v), setSelectedAthlete() {}, setAthletes() {},
    setMeetResultForm: v => log.form.push(v),
    fetchMeetResults: async () => {}, fetchAthletePRs: async () => {},
    showFlash: (msg, kind) => log.flash.push([msg, kind]),
    ...extra,
  })
  return { h, log }
}

const prKald = calls => calls.filter(c => c.table === 'personal_records')
const resultatSkriv = calls => calls.filter(c => c.table === 'meet_results' && c.op !== 'select')

test('3534: atletrække overtages, fejlet opdatering af atleten giver ingen ny rekord og én fejlbesked', async () => {
  const calls = fakeClient({
    'meet_results:select': [{ data: [{ id: 'syn-atletraekke' }], error: null }],
    'athletes:update': [{ data: null, error: FEJL }],
  })
  const { h, log } = handlers()
  await h.saveMeetResult()
  const skriv = resultatSkriv(calls)
  assert.equal(skriv.length, 1)
  assert.equal(skriv[0].op, 'update')
  assert.deepEqual(skriv[0].filters, [['id', 'syn-atletraekke']])
  assert.equal(skriv[0].values.entered_by, 'coach')
  assert.equal(prKald(calls).length, 0, 'ingen rekord, når atleten ikke blev opdateret')
  assert.equal(log.flash.length, 1)
  assert.equal(log.flash[0][1], 'error')
  assert.match(log.flash[0][0], /gemt, men/)
  assert.deepEqual(log.form, [null], 'resultatrækken står, formularen lukkes')
  assert.equal(log.saving.at(-1), false)
})

test('3534: atletrække overtages, fejlet læsning af rekorder giver ingen ny rekord og én fejlbesked', async () => {
  const calls = fakeClient({
    'meet_results:select': [{ data: [{ id: 'syn-atletraekke' }], error: null }],
    'athletes:update': [{ data: { id: ATHLETE, status: 'offseason' }, error: null }],
    'personal_records:select': [{ data: null, error: FEJL }],
  })
  const { h, log } = handlers()
  await h.saveMeetResult()
  assert.equal(resultatSkriv(calls)[0].op, 'update')
  assert.equal(prKald(calls).filter(c => c.op === 'insert').length, 0)
  assert.equal(log.flash.length, 1)
  assert.equal(log.flash[0][1], 'error')
  assert.match(log.flash[0][0], /rekord/)
  assert.equal(log.saving.at(-1), false)
})

test('3534: uden atletrække giver 23505 en rettelse af coachens række, og fejlet rekordlæsning skriver ingen rekord', async () => {
  const calls = fakeClient({
    'meet_results:select': [{ data: [], error: null }, { data: [{ id: 'syn-coachraekke' }], error: null }],
    'meet_results:insert': [{ data: null, error: { code: '23505', message: 'duplicate key' } }],
    'athletes:update': [{ data: { id: ATHLETE, status: 'offseason' }, error: null }],
    'personal_records:select': [{ data: null, error: FEJL }],
  })
  const { h, log } = handlers()
  await h.saveMeetResult()
  const skriv = resultatSkriv(calls)
  assert.deepEqual(skriv.map(c => c.op), ['insert', 'update'])
  assert.deepEqual(skriv[1].filters, [['id', 'syn-coachraekke']])
  assert.equal(skriv[0].values.entered_by, 'coach')
  assert.equal(prKald(calls).filter(c => c.op === 'insert').length, 0)
  assert.equal(log.flash.length, 1)
  assert.equal(log.flash[0][1], 'error')
})

test('3534: tomt dødløft giver ingen total, og fejl i atleten samles i samme ene besked', async () => {
  const calls = fakeClient({ 'athletes:update': [{ data: null, error: FEJL }] })
  const { h, log } = handlers({ deadlift: '' })
  await h.saveMeetResult()
  const skriv = resultatSkriv(calls)
  assert.equal(skriv[0].op, 'insert')
  assert.equal(skriv[0].values.total, null)
  assert.equal(log.flash.length, 1)
  assert.equal(log.flash[0][1], 'error')
  assert.match(log.flash[0][0], /^Resultatet er gemt uden total, fordi dødløft mangler, men .* blev ikke opdateret/)
})

test('3534: kastet fejl i opslaget af atletens række slipper knappen og gemmer intet', async () => {
  const calls = fakeClient({ 'meet_results:select': [new Error('synthetic network')] })
  const { h, log } = handlers()
  await h.saveMeetResult()
  assert.equal(resultatSkriv(calls).length, 0)
  assert.deepEqual(log.flash, [['Kunne ikke gemme resultat', 'error']])
  assert.deepEqual(log.saving, [true, false])
  assert.deepEqual(log.form, [])
})

// Ordre 3636: en kastet fejl i genhentningen efter et gemt resultat må ikke se ud som en afbrudt gemning.
test('3636: kastet genhentning af listen efter gem siger gemt, at listen ikke kunne opdateres, og at man kan prøve igen', async () => {
  const calls = fakeClient({ 'athletes:update': [{ data: { id: ATHLETE }, error: null }] })
  let forsoeg = 0
  const { h, log } = handlers({}, { fetchMeetResults: async () => { forsoeg++; throw new Error('synthetic network') } })
  await h.saveMeetResult()
  assert.equal(resultatSkriv(calls).length, 1)
  assert.equal(forsoeg, 2)
  assert.deepEqual(log.form, [null])
  assert.deepEqual(log.saving, [true, false])
  assert.equal(log.flash.length, 1)
  assert.equal(log.flash[0][1], 'error')
  assert.match(log.flash[0][0], /^Resultatet er gemt, men listen kunne ikke opdateres\. Åbn stævnefanen igen for at prøve igen\.$/)
  assert.doesNotMatch(log.flash[0][0], /forbindelsen blev afbrudt/)
})

test('3636: genhentningen lykkes ved nyt forsøg, så der kommer kun succesbeskeden', async () => {
  fakeClient({ 'athletes:update': [{ data: { id: ATHLETE }, error: null }] })
  let forsoeg = 0
  const { h, log } = handlers({}, { fetchMeetResults: async () => { if (++forsoeg === 1) throw new Error('synthetic network') } })
  await h.saveMeetResult()
  assert.equal(forsoeg, 2)
  assert.deepEqual(log.flash, [['Stævneresultat registreret', 'success']])
})

test('3636: fejlet genhentning af rekorder samles med mangler i én besked', async () => {
  fakeClient({ 'athletes:update': [{ data: null, error: FEJL }] })
  const { h, log } = handlers({}, { fetchAthletePRs: async () => { throw new Error('synthetic network') } })
  await h.saveMeetResult()
  assert.equal(log.flash.length, 1)
  assert.match(log.flash[0][0], /^Resultatet er gemt, men .* blev ikke opdateret.*Listen kunne ikke opdateres/)
})
