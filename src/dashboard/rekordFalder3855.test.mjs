// Ordre 3855 (Marc 10. dec., dom om 3622): rettes eller slettes et stævneresultat, genberegnes rekorden, så den
// kan falde. Lille tilstandsfuld database i hukommelsen med syntetiske id'er og tal.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'

const FAKE = 'data:text/javascript,export const supabase = { from: (...a) => globalThis.__fake3855.from(...a) }'
registerHooks({ resolve(specifier, context, next) {
  if (/(?:^|\/)supabase(?:\.js)?$/.test(specifier)) return { url: FAKE, shortCircuit: true }
  if (specifier.startsWith('.') && context.parentURL && !/\.[a-z]+$/i.test(specifier)) {
    const url = new URL(specifier + '.js', context.parentURL)
    if (existsSync(url)) return { url: url.href, shortCircuit: true }
  }
  return next(specifier, context)
} })
const { lavAtletHandlinger } = await import('./atletHandlinger.js')

const ATHLETE = '38550000-0000-4000-8000-000000000001'
const DAY = '2026-12-12'

function db(tables) {
  const skrevet = []
  globalThis.__fake3855 = { from(table) {
    const state = { op: 'select', filters: [], values: null }
    const chain = {
      select() { return chain },
      insert(v) { state.op = 'insert'; state.values = v; return chain },
      update(v) { state.op = 'update'; state.values = v; return chain },
      delete() { state.op = 'delete'; return chain },
      eq(c, v) { state.filters.push([c, v]); return chain },
      in() { return chain }, limit() { return chain }, single() { state.single = true; return chain },
      then(resolve, reject) {
        const rows = tables[table] || (tables[table] = [])
        const hit = rows.filter(r => state.filters.every(([c, v]) => r[c] === v))
        let result = { data: null, error: null }
        if (state.op === 'select') result = { data: state.single ? hit[0] ?? null : hit.map(r => ({ ...r })), error: null }
        else if (state.op === 'insert' && table === 'meet_results' && rows.some(r => r.athlete_id === state.values.athlete_id && r.meet_date === state.values.meet_date && r.entered_by === state.values.entered_by)) result = { data: null, error: { code: '23505', message: 'syntetisk dublet' } }
        else if (state.op === 'insert') { rows.push(...[].concat(state.values).map((r, i) => ({ id: `n${rows.length + i}`, ...r }))); skrevet.push([table, 'insert']) }
        else if (state.op === 'update') { hit.forEach(r => Object.assign(r, state.values)); skrevet.push([table, 'update', state.values]) }
        else { tables[table] = rows.filter(r => !hit.includes(r)); skrevet.push([table, 'delete']) }
        return Promise.resolve(result).then(resolve, reject)
      },
    }
    return chain
  } }
  return skrevet
}

function opsaet(tables, extra = {}) {
  const log = { flash: [], athlete: null }
  const athlete = { id: ATHLETE, status: 'peaking', squat: 200, bench: 115, deadlift: 210 }
  const h = lavAtletHandlinger({
    meetResultForm: { meet_date: DAY, contest: { squat: true }, squat: '150', bodyweight: '', notes: '',
      setOffseason: false, clearDate: false, newDate: '', savePR: true, ...extra },
    selectedAthlete: athlete, askConfirm: (_t, fn) => fn(),
    setSaving() {}, setSelectedAthlete: a => { log.athlete = a }, setAthletes() {}, setMeetResultForm() {}, setMeetResults() {},
    fetchMeetResults: async () => {}, fetchAthletePRs: async () => {},
    showFlash: (msg, kind) => log.flash.push([msg, kind]),
  })
  return { h, log, tables }
}

const sted = () => ({
  athletes: [{ id: ATHLETE, squat: 200, bench: 115, deadlift: 210 }],
  meet_results: [
    { id: 'm1', athlete_id: ATHLETE, meet_date: '2026-06-01', squat: 180, entered_by: 'coach' },
    { id: 'm2', athlete_id: ATHLETE, meet_date: DAY, squat: 200, entered_by: 'coach' },
  ],
  personal_records: [
    { id: 'p1', athlete_id: ATHLETE, exercise_name: 'Squat', weight: 170, reps: 1, logged_at: '2026-01-10' },
    { id: 'p2', athlete_id: ATHLETE, exercise_name: 'Squat', weight: 200, reps: 1, logged_at: DAY },
  ],
})

test('3855: rettes et stævneresultat ned, falder rekorden til det bedste, der er tilbage', async () => {
  const t = sted(); db(t)
  const { h, log } = opsaet(t)
  await h.saveMeetResult()
  assert.equal(t.athletes[0].squat, 180, 'maks følger det næstbedste stævne')
  assert.equal(t.personal_records.some(r => r.id === 'p2'), false, 'stævnets egen rekordrække er fjernet')
  assert.equal(t.personal_records.some(r => r.id === 'p1'), true, 'andre rekorder bliver')
  assert.equal(log.athlete.squat, 180)
  assert.deepEqual(log.flash.at(-1), ['Stævneresultat registreret', 'success'])
})

test('3855: slettes et stævneresultat, falder rekorden, og en lavere sletning rører ikke maks', async () => {
  const t = sted(); db(t)
  const { h, log } = opsaet(t)
  h.deleteMeetResult('m2')
  await new Promise(r => setTimeout(r, 20))
  assert.equal(t.athletes[0].squat, 180)
  assert.equal(t.personal_records.some(r => r.id === 'p2'), false)
  assert.deepEqual(log.flash.at(-1), ['Resultat slettet', 'success'])
  const u = sted(); db(u)
  const lav = opsaet(u)
  lav.h.deleteMeetResult('m1')
  await new Promise(r => setTimeout(r, 20))
  assert.equal(u.athletes[0].squat, 200, 'maks var ikke det slettede resultat')
  assert.equal(u.personal_records.length, 2)
})

test('3855: intet tilbage lader maks stå, og en fejlet læsning giver én besked', async () => {
  const t = sted(); t.meet_results = [t.meet_results[1]]; t.personal_records = [t.personal_records[1]]; db(t)
  const { h } = opsaet(t)
  h.deleteMeetResult('m2')
  await new Promise(r => setTimeout(r, 20))
  assert.equal(t.athletes[0].squat, 200, 'ingen anden kilde, så maks står')
  const u = sted(); db(u)
  const rigtig = globalThis.__fake3855.from
  globalThis.__fake3855.from = table => table === 'personal_records' && u.athletes[0].squat === 200
    ? { select: () => ({ eq: () => Promise.resolve({ data: null, error: { message: 'syntetisk' } }) }) } : rigtig(table)
  const { h: h2, log } = opsaet(u)
  h2.deleteMeetResult('m2')
  await new Promise(r => setTimeout(r, 20))
  assert.equal(u.athletes[0].squat, 200, 'fejlet læsning rører ikke maks')
  assert.equal(log.flash.length, 1)
  assert.equal(log.flash[0][1], 'error')
})
