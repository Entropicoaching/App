import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'

// Ordre 3489 (3459 TJEK fund 7 og 8): coachens stævneresultat, startmaks og stævneplan.
// Syntetisk database pr. tabel; ingen rigtige data.
const writes = []
let replies = {}
function svar(table, kind) {
  const r = replies[`${table}:${kind}`] ?? replies[table] ?? { data: [], error: null }
  return typeof r === 'function' ? r() : r
}
globalThis.__fake3489 = {
  from(table) {
    let kind = 'select'
    const query = {
      select() { return query }, eq() { return query }, limit() { return query }, is() { return query },
      order() { return query }, in() { return query }, single() { return query }, maybeSingle() { return query },
      insert(payload) { kind = 'insert'; writes.push({ table, kind, payload }); return query },
      update(payload) { kind = 'update'; writes.push({ table, kind, payload }); return query },
      upsert(payload) { kind = 'upsert'; writes.push({ table, kind, payload }); return query },
      then(resolve, reject) { return Promise.resolve().then(() => svar(table, kind)).then(resolve, reject) },
    }
    return query
  },
}
const fakeUrl = 'data:text/javascript,export const supabase = globalThis.__fake3489'
registerHooks({ resolve(specifier, context, next) {
  if (/(?:^|\/)supabase(?:\.js)?$/.test(specifier)) return { url: fakeUrl, shortCircuit: true }
  if (specifier.startsWith('.') && context.parentURL?.startsWith('file:') && !/\.[a-z]+$/i.test(specifier)) {
    const url = new URL(specifier + '.js', context.parentURL)
    if (existsSync(url)) return { url: url.href, shortCircuit: true }
  }
  return next(specifier, context)
} })
const { lavAtletHandlinger } = await import('./atletHandlinger.js')

function nulstil(next = {}) { writes.length = 0; replies = next }
function handlers(extra = {}) {
  const calls = { flash: [], saving: [], savingPlan: [] }
  const h = lavAtletHandlinger({
    session: { user: { id: 'coach-x' } }, selectedAthlete: { id: 'a1', squat: 100, bench: 70, deadlift: 120 },
    emptyNewAthlete: {}, fetchMeetResults: async () => {}, fetchAthletePRs: async () => {}, fetchMeetPlan: async () => {},
    setSaving: v => calls.saving.push(v), setSavingMeetPlan: v => calls.savingPlan.push(v),
    setSelectedAthlete() {}, setAthletes() {}, setMeetResultForm() {}, setShowAddModal() {}, setAddStep() {},
    setNewAthlete() {}, openProfile() {}, setAddingWeek() {}, setWeekForm() {},
    showFlash: (msg, kind) => calls.flash.push([msg, kind]),
    ...extra,
  })
  return { h, calls }
}
const sbdForm = over => ({ meet_date: '2026-11-01', meet_name: 'Prøvestævne', contest: { squat: true, bench: true, deadlift: true },
  squat: '150', bench: '100', deadlift: '180', bodyweight: '', notes: '', setOffseason: false, clearDate: false, newDate: '', savePR: false, ...over })

test('fund 7: tom squat i sbd giver ingen total og én dansk besked', async () => {
  nulstil()
  const { h, calls } = handlers({ meetResultForm: sbdForm({ squat: '' }) })
  await h.saveMeetResult()
  const ins = writes.find(w => w.table === 'meet_results' && w.kind === 'insert')
  assert.ok(ins, 'resultatet gemmes stadig')
  assert.equal(ins.payload.total, null)
  assert.equal(ins.payload.squat, null)
  assert.equal(calls.flash.length, 1)
  assert.match(calls.flash[0][0], /uden total/)
  assert.match(calls.flash[0][0], /squat/i)
  assert.deepEqual(calls.saving, [true, false])
})

test('fund 7: fuldt sbd er uændret', async () => {
  nulstil()
  const { h, calls } = handlers({ meetResultForm: sbdForm() })
  await h.saveMeetResult()
  const ins = writes.find(w => w.table === 'meet_results' && w.kind === 'insert')
  assert.equal(ins.payload.total, 430)
  assert.equal(ins.payload.meet_type, 'sbd')
  assert.deepEqual(calls.flash, [['Stævneresultat registreret', 'success']])
})

test('fund 8: fejl i startmaks ved ny atlet vises, atleten oprettes stadig', async () => {
  nulstil({
    'athletes:insert': { data: { id: 'ny1', name: 'Prøveatlet' }, error: null },
    'personal_records:insert': { data: null, error: { code: '42501', message: 'synthetic' } },
  })
  const created = []
  const { h, calls } = handlers({ newAthlete: { name: 'Prøveatlet', status: 'aktiv', squat: '100', bench: '', deadlift: '', ohp: '' },
    setAthletes: fn => created.push(...fn([])) })
  await h.addAthlete()
  assert.equal(created.length, 1, 'atleten er oprettet')
  assert.ok(writes.some(w => w.table === 'personal_records' && w.kind === 'insert'))
  assert.equal(calls.flash.length, 1)
  assert.equal(calls.flash[0][1], 'error')
  assert.match(calls.flash[0][0], /oprettet/)
  assert.match(calls.flash[0][0], /startmaks/i)
  assert.deepEqual(calls.saving, [true, false])
})

test('fund 8: startmaks gemt giver den gamle succesbesked', async () => {
  nulstil({ 'athletes:insert': { data: { id: 'ny1', name: 'Prøveatlet' }, error: null } })
  const { h, calls } = handlers({ newAthlete: { name: 'Prøveatlet', status: 'aktiv', squat: '100' } })
  await h.addAthlete()
  assert.deepEqual(calls.flash, [['Prøveatlet er oprettet. Opret den første programuge.', 'success']])
})

test('fund 8: saveMeetPlan slipper knappen, når gemningen kaster', async () => {
  nulstil({ 'meet_plans:upsert': () => { throw new Error('synthetic network') } })
  const { h, calls } = handlers({ meetPlanForm: { meet_type: 'sbd', squat1: '100' } })
  await h.saveMeetPlan('a1').catch(() => {})
  assert.deepEqual(calls.savingPlan, [true, false])
  assert.equal(calls.flash.length, 1)
  assert.equal(calls.flash[0][1], 'error')
})

test('fund 8: saveMeetPlan slipper knappen, når genindlæsningen kaster', async () => {
  nulstil()
  const { h, calls } = handlers({ meetPlanForm: { meet_type: 'sbd' }, fetchMeetPlan: async () => { throw new Error('synthetic') } })
  await h.saveMeetPlan('a1').catch(() => {})
  assert.deepEqual(calls.savingPlan, [true, false])
})
