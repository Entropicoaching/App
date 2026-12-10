import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'
import { resetFake, writes } from '../appRev2Fakes.mjs'

// Ordre 3595: coachens "Opret atlet" (3583 TJEK fund 3 og 6).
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

function opretHandlers() {
  const flash = [], athletes = [], saving = []
  const props = {
    newAthlete: { name: 'Prøveatlet', status: 'active' },
    session: { user: { id: 'coach' } }, emptyNewAthlete: {},
    setSaving: v => saving.push(v), setAthletes: fn => athletes.push(fn([])),
    setShowAddModal() {}, setAddStep() {}, setNewAthlete() {}, openProfile() {},
    setAddingWeek() {}, setWeekForm() {}, showFlash: (msg, kind) => flash.push([msg, kind]),
  }
  // Dashboard bygger handlerne i hvert render; to klik kan ramme hver sin udgave.
  return { h: lavAtletHandlinger(props), h2: lavAtletHandlinger(props), flash, athletes, saving }
}

test('3595 fund 3: kaster insert, frigives knappen og coachen faar besked', async () => {
  resetFake({ then(_resolve, reject) { reject(new Error('synthetic network')) } })
  const { h, flash, athletes, saving } = opretHandlers()
  await h.addAthlete()
  assert.equal(saving.at(-1), false, 'knappen er frigivet')
  assert.equal(athletes.length, 0)
  assert.ok(flash.some(([msg, kind]) => kind === 'error' && /Kunne ikke oprette atlet/.test(msg)), JSON.stringify(flash))
  // Knappen virker igen bagefter.
  resetFake({ data: { id: 'ny', name: 'Prøveatlet' }, error: null })
  await h.addAthlete()
  assert.equal(athletes.length, 1)
})

test('3595 fund 6: andet tryk under gem giver ingen ekstra insert', async () => {
  let release
  const gate = new Promise(r => { release = r })
  resetFake({ then(resolve) { gate.then(() => resolve({ data: { id: 'ny', name: 'Prøveatlet' }, error: null })) } })
  const { h, h2, athletes, saving } = opretHandlers()
  const first = h.addAthlete()
  const second = h.addAthlete()
  const third = h2.addAthlete()
  release()
  await Promise.all([first, second, third])
  assert.equal(writes.filter(w => w.table === 'athletes').length, 1, JSON.stringify(writes.map(w => w.table)))
  assert.equal(athletes.length, 1)
  assert.equal(saving.at(-1), false)
})
