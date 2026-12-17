// Ordre 4395 (Marc 17. dec.: "hvis en atlet har kost tilknyttet, vil jeg gerne have at der er en knap under se dagens pas,
// hvor man hurtigt kan klikke ind på kost fanen"). Syntetiske data, ingen atletnavne.
// Med godkendt kostplan i dag står "Se dagens kost" lige under pasknappen i samme stil og størrelse, og tryk åbner Kost.
// Uden plan, ved fejl eller uden kostpakke står knappen ikke.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import AthleteHome from './AthleteHome.mjs'
import { sessionReactDocument } from '../session/sessionQuickSetReactDom.mjs'

const athlete = Object.freeze({ id: 'synthetic-athlete-4395', name: 'Testfornavn', kostPakke: true })
const week = { id: 'synthetic-week-4395', athlete_id: athlete.id, week_number: 1, start_date: '2026-12-14',
  sessions: [{ id: 'tor', weekday: 3, exercises: [{ id: 'a', name: 'Syntetisk A', sets: 3, reps: 5 }] }] }
const now = new Date('2026-12-17T12:00:00+01:00')
const props = extra => ({ enabled: true, athlete, now, allWeeks: [week], currentWeek: week, exerciseLogs: [],
  onStartSession() {}, setTab() {}, ...extra })

async function render(t, extra) {
  const doc = sessionReactDocument(), host = doc.createElement('div')
  doc.body.append(host)
  const replacements = { window: doc.defaultView, IS_REACT_ACT_ENVIRONMENT: true, setInterval() { return 1 }, clearInterval() {} }
  const originals = Object.fromEntries(Object.keys(replacements).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  for (const [key, value] of Object.entries(replacements)) Object.defineProperty(globalThis, key, { configurable: true, value })
  const root = createRoot(host)
  t.after(async () => {
    await act(async () => root.unmount())
    for (const [key, value] of Object.entries(originals)) {
      if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key]
    }
  })
  await act(async () => { root.render(h(AthleteHome, props(extra))); await new Promise(resolve => setImmediate(resolve)) })
  const buttons = host.querySelectorAll('button')
  return { host, buttons, start: buttons.find(b => b.textContent === 'Start dagens pas'), kost: buttons.find(b => b.textContent === 'Se dagens kost') }
}

test('4395: med kostplan i dag står "Se dagens kost" lige under "Start dagens pas" i samme stil og åbner Kost', async t => {
  const reads = [], tabs = []
  const { host, start, kost } = await render(t, {
    laesDagensKost: async args => { reads.push(args); return { meals: 4, kcal: 2400, protein: 160 } },
    setTab: tab => tabs.push(tab) })
  assert.ok(start, 'pasknappen står')
  assert.ok(kost, 'knappen "Se dagens kost" står')
  assert.deepEqual(reads.map(r => [r.athleteId, r.today]), [[athlete.id, '2026-12-17']])
  // Lige under: næste søskende efter pasknappen.
  const sted = start.parentNode.children
  assert.equal(sted.indexOf(kost), sted.indexOf(start) + 1)
  const { marginTop: a, ...pasStil } = start.style, { marginTop: b, ...kostStil } = kost.style
  assert.deepEqual(kostStil, pasStil, 'samme stil og størrelse som pasknappen')
  assert.equal(kostStil.minHeight, '52px')
  assert.equal(kostStil.width, '100%')
  assert.equal(b, '8px')
  await act(async () => { host.dispatch('click', { type: 'click', target: kost, button: 0, bubbles: true, stopPropagation() {} }) })
  assert.deepEqual(tabs, ['kost'])
})

test('4395: uden kostplan i dag står knappen ikke', async t => {
  const { start, kost } = await render(t, { laesDagensKost: async () => null })
  assert.ok(start)
  assert.equal(kost, undefined)
})

test('4395: læsefejl giver ingen knap', async t => {
  assert.equal((await render(t, { laesDagensKost: async () => { throw new Error('syntetisk') } })).kost, undefined)
})

test('4395: uden kostpakke står knappen ikke, og kostplanen læses ikke', async t => {
  const reads = []
  const uden = await render(t, { athlete: { ...athlete, kostPakke: false }, laesDagensKost: async a => { reads.push(a); return { meals: 3 } } })
  assert.equal(uden.kost, undefined)
  assert.ok(uden.start, 'pasknappen står stadig')
  assert.deepEqual(reads, [])
})

test('4395: ingen knap før læsningen er færdig og ikke i coachens skrivebeskyttede visning', () => {
  const venter = renderToStaticMarkup(h(AthleteHome, props({ laesDagensKost: () => new Promise(() => {}) })))
  assert.match(venter, /data-pas-start/)
  assert.doesNotMatch(venter, /data-hjem-kost-knap/)
  const coach = renderToStaticMarkup(h(AthleteHome, props({ sessionReadOnly: true, laesDagensKost: async () => ({ meals: 3 }) })))
  assert.doesNotMatch(coach, /Se dagens kost/)
})
