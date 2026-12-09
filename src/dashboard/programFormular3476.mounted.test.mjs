// Ordre 3476: Program-formularerne deler weekForm, sessionForm og exerciseForm fra Dashboard.
// Ægte React 19 / ReactDOM på en inaktiv vært; kun syntetiske data, ingen netværk.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h, act, useState } from 'react'
import { programDocument, elements, dispatch } from './releaseReactHost.mjs'
import { installCoachTabsFixture, baseProps, ready } from './coachTabsFixture.mjs'

const globals = Object.fromEntries(['window', 'document', 'IS_REACT_ACT_ENVIRONMENT'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]))
const document = programDocument()
globalThis.document = document; globalThis.window = document.defaultView; globalThis.IS_REACT_ACT_ENVIRONMENT = true
const { createRoot } = await import('react-dom/client')
const fixture = installCoachTabsFixture({ realReact: true })
const { default: ProgramTab } = await import('./ProgramTab.jsx')
test.after(() => { fixture.deregister(); for (const [k, v] of Object.entries(globals)) { if (v) Object.defineProperty(globalThis, k, v); else delete globalThis[k] } })

const atlet = 'synthetic-a'
const uger = () => ready([{ id: 'u6', athlete_id: atlet, week_number: 6, block_name: 'Styrke', start_date: '2026-11-02',
  sessions: [{ id: 'p1', title: 'Syntetisk pas', weekday: 1, exercises: [{ id: 'e1', name: 'Press', sets: 2, reps: '5' }] }] }], atlet)
const tomUge = { week_number: '', block_name: '', coach_note: '', block_description: '', start_date: '' }

// Samme state som Dashboard ejer; handlingerne skriver kun i hukommelsen og venter, til prøven slipper dem.
function Vaert({ log, porte }) {
  const [addingWeek, setAddingWeek] = useState(false)
  const [editingWeek, setEditingWeek] = useState(null)
  const [weekForm, setWeekForm] = useState(tomUge)
  const [addingSession, setAddingSession] = useState(null)
  const [editingSession, setEditingSession] = useState(null)
  const [sessionForm, setSessionForm] = useState({ title: '', weekday: null })
  const [addingExercise, setAddingExercise] = useState(null)
  const [editingExercise, setEditingExercise] = useState(null)
  const [exerciseForm, setExerciseForm] = useState({ name: '' })
  const [weeks] = useState(uger)
  const vent = () => porte.aaben ? Promise.resolve() : new Promise(r => porte.ventende.push(r))
  const handling = (navn, efter) => async (...args) => { log.push([navn, ...args]); await vent(); efter?.(...args); return true }
  return h(ProgramTab, baseProps({
    selectedAthlete: { id: atlet }, weeks, programShownWeeks: () => weeks, openWeekId: 'u6', openSessionId: 'p1',
    setOpenWeekId: () => {}, setOpenSessionId: () => {}, coachProgramToolsEnabled: false, coachPlanCopyEnabled: false, programCopyEnabled: false,
    sessionLogStatus: () => ({ color: '#aaa', total: 0, logged: 0 }), bestLog: () => null,
    parseIntensity: () => ({ intensityPrefix: 'RPE', intensity: '' }), weekdayPicker: null, showFlash: () => {},
    addingWeek, setAddingWeek, editingWeek, setEditingWeek, weekForm, setWeekForm,
    addingSession, setAddingSession, editingSession, setEditingSession, sessionForm, setSessionForm,
    addingExercise, setAddingExercise, editingExercise, setEditingExercise, setExerciseForm,
    exFormRow: h('input', { 'aria-label': 'Navn', value: exerciseForm.name, onChange: e => setExerciseForm(p => ({ ...p, name: e.target.value })) }),
    addWeek: handling('addWeek', () => { log.push(['uge', { ...weekForm }]); setAddingWeek(false) }),
    updateWeek: handling('updateWeek', id => { log.push(['uge', id, { ...weekForm }]); setEditingWeek(null) }),
    addSession: handling('addSession', () => setAddingSession(null)),
    updateSession: handling('updateSession', () => setEditingSession(null)),
    addExercise: handling('addExercise'),
    updateExercise: handling('updateExercise'),
  }))
}

async function mount() {
  const host = document.createElement('div'); document.body.append(host)
  const root = createRoot(host), log = [], porte = { aaben: true, ventende: [] }
  await act(async () => root.render(h(Vaert, { log, porte })))
  return { host, log, porte,
    slip: async () => act(async () => { porte.aaben = true; porte.ventende.splice(0).forEach(r => r()) }),
    close: async () => { await act(async () => root.unmount()); document.body.removeChild(host) } }
}
const knapper = (app, tekst) => elements(app.host).filter(n => n.tagName === 'BUTTON' && n.textContent.trim() === tekst)
const knap = (app, tekst) => { const n = knapper(app, tekst)[0]; assert.ok(n, tekst); return n }
const tryk = (app, node) => act(async () => dispatch(app.host, node, 'click'))
const felt = (app, label) => { const n = elements(app.host).find(x => x.tagName === 'INPUT' && x.getAttribute('aria-label') === label); assert.ok(n, label); return n }
const rediger = app => { const n = elements(app.host).find(x => x.tagName === 'BUTTON' && x.getAttribute('aria-label') === 'Rediger Press'); assert.ok(n, 'Rediger Press'); return n }
const kaldt = (app, navn) => app.log.filter(([n]) => n === navn)

test('3476 uge: Rediger efter + Ny uge lukker Ny uge, så den redigerede uge ikke kan tilføjes som dublet', async () => {
  const app = await mount()
  try {
    await tryk(app, knap(app, '+ Ny uge'))
    await tryk(app, knap(app, 'Rediger'))
    assert.equal(felt(app, 'Blok').value, 'Styrke', 'den redigerede uge står i formularen')
    assert.equal(knapper(app, 'Tilføj uge').length, 0, 'Ny uge må ikke stå åben med uge 6s værdier')
  } finally { await app.close() }
})

test('3476 uge: + Ny uge efter Rediger lukker Rediger, så uge 6 ikke gemmes med tomme felter', async () => {
  const app = await mount()
  try {
    await tryk(app, knap(app, 'Rediger'))
    await tryk(app, knap(app, '+ Ny uge'))
    assert.equal(knapper(app, 'Gem').length, 0, 'Rediger uge må ikke stå åben med den tomme Ny uge-formular')
    await tryk(app, knap(app, 'Tilføj uge'))
    assert.equal(kaldt(app, 'updateWeek').length, 0)
    assert.equal(kaldt(app, 'addWeek').length, 1)
  } finally { await app.close() }
})

test('3476 træning: Rediger og + Tilføj træning er aldrig åbne samtidig', async () => {
  const app = await mount()
  try {
    await tryk(app, knap(app, '+ Tilføj træning'))
    const rediger = knapper(app, 'Rediger')
    await tryk(app, rediger[rediger.length - 1])
    assert.equal(felt(app, 'Titel').value, 'Syntetisk pas')
    assert.equal(knapper(app, 'Tilføj').length, 0, 'Tilføj træning må ikke stå åben med passets titel')
    await tryk(app, knap(app, '+ Tilføj træning'))
    assert.equal(knapper(app, 'Gem').length, 0, 'Rediger træning må ikke stå åben med den tomme formular')
  } finally { await app.close() }
})

test('3476 øvelse: ✎ og + Tilføj øvelse er aldrig åbne samtidig', async () => {
  const app = await mount()
  try {
    await tryk(app, knap(app, '+ Tilføj øvelse'))
    await tryk(app, rediger(app))
    assert.equal(knapper(app, 'Tilføj og næste').length, 0, 'Tilføj øvelse må ikke stå åben med Press i formularen')
    await tryk(app, knap(app, '+ Tilføj øvelse'))
    assert.equal(knapper(app, 'Gem').length, 0, 'Rediger øvelse må ikke stå åben med den tomme formular')
  } finally { await app.close() }
})

test('3476 to hurtige tryk: Tilføj uge, træning og øvelse sender én række, Gem ét kald', async () => {
  const app = await mount()
  try {
    app.porte.aaben = false
    await tryk(app, knap(app, '+ Ny uge'))
    await tryk(app, knap(app, 'Tilføj uge')); await tryk(app, knap(app, 'Tilføj uge'))
    assert.equal(kaldt(app, 'addWeek').length, 1)
    await app.slip(); app.porte.aaben = false
    await tryk(app, knap(app, '+ Tilføj træning'))
    await tryk(app, knap(app, 'Tilføj')); await tryk(app, knap(app, 'Tilføj'))
    assert.equal(kaldt(app, 'addSession').length, 1)
    await app.slip(); app.porte.aaben = false
    await tryk(app, knap(app, '+ Tilføj øvelse'))
    await tryk(app, knap(app, 'Tilføj')); await tryk(app, knap(app, 'Tilføj og næste'))
    assert.equal(kaldt(app, 'addExercise').length, 1)
    await app.slip(); app.porte.aaben = false
    await tryk(app, rediger(app))
    await tryk(app, knap(app, 'Gem')); await tryk(app, knap(app, 'Gem'))
    assert.equal(kaldt(app, 'updateExercise').length, 1)
    await app.slip()
    // Når første gem er færdigt, virker knappen igen.
    await tryk(app, knap(app, '+ Ny uge'))
    await tryk(app, knap(app, 'Tilføj uge'))
    assert.equal(kaldt(app, 'addWeek').length, 2)
  } finally { await app.close() }
})

async function retTal(app, label, inputLabel, vaerdi) {
  const aaben = elements(app.host).find(n => n.tagName === 'BUTTON' && n.getAttribute('aria-label') === label)
  assert.ok(aaben, label)
  await tryk(app, aaben)
  const input = felt(app, inputLabel)
  input.value = vaerdi
  await act(async () => dispatch(app.host, input, 'input'))
  await act(async () => dispatch(app.host, input, 'keydown', { key: 'Enter' }))
}

test('3476 tomt sæt eller tomme reps gemmes ikke som null; forrige værdi står', async () => {
  const app = await mount()
  try {
    for (const [label, inputLabel, vaerdi] of [['Ret sæt for Press', 'Sæt for Press', ''], ['Ret sæt for Press', 'Sæt for Press', '  '],
      ['Ret sæt for Press', 'Sæt for Press', 'tre'], ['Ret sæt for Press', 'Sæt for Press', '0'], ['Ret reps for Press', 'Reps for Press', ' ']]) {
      await retTal(app, label, inputLabel, vaerdi)
      assert.equal(kaldt(app, 'updateExercise').length, 0, `${inputLabel} "${vaerdi}" må ikke gemmes`)
      assert.match(app.host.textContent, /2 sæt × 5/, 'forrige værdi står i rækken')
    }
    await retTal(app, 'Ret sæt for Press', 'Sæt for Press', '3')
    assert.deepEqual(kaldt(app, 'updateExercise'), [['updateExercise', 'e1', { sets: '3' }]])
  } finally { await app.close() }
})
