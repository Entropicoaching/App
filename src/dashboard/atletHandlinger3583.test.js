import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'
import { resetFake, writes } from '../appRev2Fakes.mjs'

// Ordre 3583: coachens oversigt (traeningsmaks) og oprettelse af ny atlet.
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
const { lavAtletHandlinger } = await import('./atletHandlinger.js')

function editHandlers(editData) {
  const flash = []
  const h = lavAtletHandlinger({ editData, selectedAthlete: { id: 'a' },
    setSaving() {}, setSelectedAthlete() {}, setAthletes() {}, setEditing() {},
    showFlash: (msg, kind) => flash.push([msg, kind]) })
  return { h, flash }
}

test('3583 fund 1: ryddet traeningsmaks sendes som null, ikke tom tekst', async () => {
  resetFake({ data: { id: 'a' }, error: null })
  const { h } = editHandlers({ squat: '200', training_squat: '', training_bench: null, status: 'active' })
  assert.equal(await h.saveEdit(), true)
  const payload = writes.find(w => w.table === 'athletes' && w.kind === 'update').payload
  assert.equal(payload.training_squat, null)
  assert.equal(payload.training_bench, null)
})

test('3583 fund 1: traeningsmaks med dansk komma gemmes som tal', async () => {
  resetFake({ data: { id: 'a' }, error: null })
  const { h } = editHandlers({ training_deadlift: '182,5', status: 'active' })
  assert.equal(await h.saveEdit(), true)
  const payload = writes.find(w => w.table === 'athletes' && w.kind === 'update').payload
  assert.equal(payload.training_deadlift, 182.5)
})

test('3583 fund 1: ugyldigt traeningsmaks afvises foer skrivning', async () => {
  resetFake({ data: { id: 'a' }, error: null })
  const { h, flash } = editHandlers({ training_bench: 'abc', status: 'active' })
  assert.equal(await h.saveEdit(), false)
  assert.equal(writes.length, 0)
  assert.equal(flash[0][1], 'error')
})

test('3583 fund 2: fejl ved startmaks skjules ikke bag en ren succes', async () => {
  // Atleten oprettes, men personal_records afviser startmaks.
  resetFake({ then(resolve) {
    const last = writes[writes.length - 1]
    resolve(last?.table === 'personal_records'
      ? { data: null, error: { code: '42501', message: 'synthetic' } }
      : { data: { id: 'ny', name: 'Prøveatlet' }, error: null })
  } })
  const flash = [], athletes = [], saving = []
  const h = lavAtletHandlinger({
    newAthlete: { name: 'Prøveatlet', squat: '150', status: 'active' },
    session: { user: { id: 'coach' } }, emptyNewAthlete: {},
    setSaving: v => saving.push(v), setAthletes: fn => athletes.push(fn([])),
    setShowAddModal() {}, setAddStep() {}, setNewAthlete() {}, openProfile() {},
    setAddingWeek() {}, setWeekForm() {}, showFlash: (msg, kind) => flash.push([msg, kind]),
  })
  await h.addAthlete()
  assert.ok(writes.some(w => w.table === 'personal_records'))
  assert.equal(athletes.length, 1, 'atleten er oprettet og vises')
  assert.equal(saving.at(-1), false)
  assert.ok(flash.some(([msg, kind]) => kind === 'error' && /startmaks/i.test(msg)), JSON.stringify(flash))
})
