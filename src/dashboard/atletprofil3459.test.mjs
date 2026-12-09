import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'
import { calls, resetFake3459 } from './atletprofil3459Fake.mjs'

// Ordre 3459: coachens atletprofil. Stævneresultatet må ikke melde succes, når atletens
// status, dato eller rekord ikke blev gemt, og opvarmningens Gem må ikke indsætte to gange.
registerHooks({ resolve(specifier, context, next) {
  if (/(?:^|\/)supabase(?:\.js)?$/.test(specifier)) {
    return { url: new URL('./atletprofil3459Fake.mjs', import.meta.url).href, shortCircuit: true }
  }
  if (specifier.startsWith('.') && context.parentURL && !/\.[a-z]+$/i.test(specifier)) {
    const url = new URL(specifier + '.js', context.parentURL)
    if (existsSync(url)) return { url: url.href, shortCircuit: true }
  }
  return next(specifier, context)
} })
const { lavAtletHandlinger } = await import('./atletHandlinger.js')

const atlet = { id: 'syn-a', status: 'peaking', competition_date: '2026-12-20', squat: 150, bench: 100, deadlift: 180 }
const form = {
  meet_date: '2026-12-06', meet_name: 'Syntetisk stævne', contest: { squat: true, bench: true, deadlift: true },
  squat: '160', bench: '105', deadlift: '190', bodyweight: '', notes: '',
  setOffseason: true, clearDate: true, newDate: '', savePR: true,
}

function stævneHandlinger() {
  const log = { flash: [], saving: [], selected: [], form: [] }
  const h = lavAtletHandlinger({
    selectedAthlete: atlet, meetResultForm: form,
    setSaving: v => log.saving.push(v), setSelectedAthlete: v => log.selected.push(v), setAthletes() {},
    setMeetResultForm: v => log.form.push(v), fetchMeetResults: async () => {}, fetchAthletePRs: async () => {},
    showFlash: (msg, kind) => log.flash.push([msg, kind]),
  })
  return { h, log }
}

test('3459: fejlet opdatering af atleten efter gemt resultat vises som fejl, ikke succes', async () => {
  resetFake3459({ 'athletes:update': { data: null, error: { code: '42501', message: 'synthetic' } } })
  const { h, log } = stævneHandlinger()
  await h.saveMeetResult()
  assert.equal(log.selected.length, 0)
  assert.equal(log.flash.length, 1)
  assert.equal(log.flash[0][1], 'error')
  assert.match(log.flash[0][0], /gemt, men/)
  assert.deepEqual(log.form, [null], 'resultatet er gemt, så formularen lukkes for at undgå en dublet')
  assert.equal(log.saving.at(-1), false)
})

test('3459: fejlet rekord efter gemt resultat vises som fejl', async () => {
  resetFake3459({
    'athletes:update': { data: { ...atlet, status: 'offseason' }, error: null },
    'personal_records:select': { data: [], error: null },
    'personal_records:insert': { data: null, error: { code: '500', message: 'synthetic' } },
  })
  const { h, log } = stævneHandlinger()
  await h.saveMeetResult()
  assert.equal(log.flash.length, 1)
  assert.equal(log.flash[0][1], 'error')
  assert.match(log.flash[0][0], /rekord/)
})

test('3459: fejlet læsning af rekorder giver ingen ny rekord og vises som fejl', async () => {
  resetFake3459({
    'athletes:update': { data: { ...atlet, status: 'offseason' }, error: null },
    'personal_records:select': { data: null, error: { code: '500', message: 'synthetic' } },
  })
  const { h, log } = stævneHandlinger()
  await h.saveMeetResult()
  assert.equal(calls.filter(c => c.table === 'personal_records' && c.op === 'insert').length, 0)
  assert.equal(log.flash.length, 1)
  assert.equal(log.flash[0][1], 'error')
  assert.match(log.flash[0][0], /rekord/)
})

test('3459: kastet fejl efter gemt resultat slipper Gemmer og lukker formularen', async () => {
  resetFake3459({ 'athletes:update': new Error('synthetic network') })
  const { h, log } = stævneHandlinger()
  await h.saveMeetResult()
  assert.equal(log.saving.at(-1), false)
  assert.deepEqual(log.form, [null])
  assert.equal(log.flash[0][1], 'error')
})

test('3459: kastet fejl før resultatet er gemt slipper Gemmer og bevarer formularen', async () => {
  resetFake3459({ 'meet_results:insert': new Error('synthetic network') })
  const { h, log } = stævneHandlinger()
  await h.saveMeetResult()
  assert.equal(log.saving.at(-1), false)
  assert.deepEqual(log.form, [])
  assert.deepEqual(log.flash, [['Kunne ikke gemme resultat', 'error']])
})

test('3459: alt gemt giver stadig succes', async () => {
  resetFake3459({
    'athletes:update': { data: { ...atlet, status: 'offseason' }, error: null },
    'personal_records:select': { data: [], error: null },
  })
  const { h, log } = stævneHandlinger()
  await h.saveMeetResult()
  assert.deepEqual(log.flash, [['Stævneresultat registreret', 'success']])
  assert.equal(log.selected.length, 1)
  assert.equal(log.saving.at(-1), false)
})

function opvarmningHandlinger() {
  const log = { flash: [], saving: [], editing: [], hentet: 0 }
  return {
    log,
    lav: () => lavAtletHandlinger({
      warmupTemplates: [], session: { user: { id: 'syn-coach' } }, selectedAthlete: atlet,
      fetchWarmupTemplates: async () => { log.hentet++ }, setEditingWarmup: v => log.editing.push(v), setWarmupNewStep() {},
      setSaving: v => log.saving.push(v), showFlash: (msg, kind) => log.flash.push([msg, kind]),
    }),
  }
}

test('3459: dobbeltklik på Gem i opvarmningen indsætter kun én skabelon', async () => {
  resetFake3459({}, { delay: 5 })
  const { log, lav } = opvarmningHandlinger()
  // Dashboard laver handlerne igen i hvert render, så andet klik kommer fra en ny fabrik.
  await Promise.all([lav().saveWarmupTemplate('squat', ['syn'], atlet.id), lav().saveWarmupTemplate('squat', ['syn'], atlet.id)])
  assert.equal(calls.filter(c => c.table === 'warmup_templates' && c.op === 'insert').length, 1)
  assert.equal(log.saving.at(-1), false)
  assert.equal(log.hentet, 1)
})

test('3459: kastet fejl i opvarmningen slipper Gemmer, og næste Gem virker', async () => {
  resetFake3459({ 'warmup_templates:insert': new Error('synthetic network') })
  const { log, lav } = opvarmningHandlinger()
  await lav().saveWarmupTemplate('bench', ['syn'], atlet.id)
  assert.equal(log.saving.at(-1), false)
  assert.equal(log.flash[0][1], 'error')
  resetFake3459({})
  await lav().saveWarmupTemplate('bench', ['syn'], atlet.id)
  assert.equal(calls.filter(c => c.op === 'insert').length, 1)
  assert.deepEqual(log.editing, [null])
})

test('3459: fejlet genhentning efter gemt opvarmning siger ikke, at den ikke blev gemt', async () => {
  resetFake3459({})
  const { log } = opvarmningHandlinger()
  await lavAtletHandlinger({
    warmupTemplates: [], session: { user: { id: 'syn-coach' } }, selectedAthlete: atlet,
    fetchWarmupTemplates: async () => { throw new Error('synthetic network') }, setEditingWarmup: v => log.editing.push(v), setWarmupNewStep() {},
    setSaving: v => log.saving.push(v), showFlash: (msg, kind) => log.flash.push([msg, kind]),
  }).saveWarmupTemplate('dead', ['syn'], atlet.id)
  assert.equal(log.saving.at(-1), false)
  assert.equal(log.flash.length, 1)
  assert.doesNotMatch(log.flash[0][0], /Kunne ikke gemme/)
})
