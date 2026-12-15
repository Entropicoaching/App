import { registerHooks } from 'node:module'
import { checkAthleteSyntax } from './selectionHarness.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { withoutU2 } from './u2AthleteViewLine.mjs'
import { withoutU3 } from './u3AthleteViewLine.mjs'
import { withoutO2093 } from './o2093AthleteViewLine.mjs'
import { withoutO2165 } from './o2165AthleteViewLine.mjs'
import { withoutO2482 } from './o2482AthleteViewLine.mjs'
import { withoutO3135 } from './o3135AthleteViewLine.mjs'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { dispose, renderScenario, scenario, tabs } from './samletProeveFixture.mjs'
import { assertCleanMarkup, assertNoWriteButtons } from './samletProeveMarkup.mjs'
import { fixture, find, deferred } from '../entropi2/conversation/accessibilityFixture.mjs'
import ConversationEntry, { createEntryFactory } from '../entropi2/conversation/ConversationEntry.mjs'
import Conversation from '../entropi2/conversation/Conversation.mjs'
import HomeSession from '../entropi2/home/HomeSession.mjs'
import { readHomeReadiness } from '../entropi2/home/homeTrackingRead.mjs'
import { readHomeRecordHistory } from '../entropi2/home/homeRecordRead.mjs'
// Read-only seam around the existing fixture's genuine JSX loader. It exposes
// the original internal component only in this test process; product exports,
// imports, business logic and the original syntax oracle remain unchanged.
const hostURL = new URL('../AthleteView.jsx', import.meta.url).href
const previewLoader = registerHooks({
  load(url, context, next) {
    const loaded = next(url, context)
    if (url !== hostURL) return loaded
    assert.equal(loaded.format, 'module')
    assert.equal(typeof loaded.source, 'string')
    assert.match(loaded.source, /function PreviewKost\(props\)/)
    return { ...loaded, source: loaded.source + '\nexport { PreviewKost as __familyPreviewKost };\n' }
  },
})
let PreviewKost
try { ({ __familyPreviewKost: PreviewKost } = await import('../AthleteView.jsx')) }
finally { previewLoader.deregister() }

import { strictDocument } from '../entropi2/nutrition/ugeplan/lifecycle.fixture.mjs'
import { readFileSync } from 'node:fs'
import { invertPreviewInitialPresentation, previewInitialSourceDeltas, invertCoachSelfTraining } from './coachSelfTrainingOffFixture.mjs'

test.after(dispose)
const message = (athleteId, content, id = 'synthetic-message') => ({ id, athlete_id: athleteId,
  sender_role: 'coach', content, created_at: '2026-11-04T10:00:00Z' })
const storage = () => {
  const values = new Map(), writes = []
  return { writes, getItem: key => values.get(key) ?? null,
    setItem(key, value) { writes.push(key); values.set(key, value) },
    removeItem(key) { writes.push(key); values.delete(key) } }
}
function database(rows = [], gate) {
  const calls = [], writes = []
  return { calls, writes, from(table) {
    const filters = []
    const q = { select() { calls.push(['select', table]); return q },
      eq(key, value) { filters.push(row => row[key] === value); return q },
      gte(key, value) { filters.push(row => row[key] >= value); return q },
      lte(key, value) { filters.push(row => row[key] <= value); return q },
      order() { return q }, range() { return q }, limit() { return q },
      async then(resolve, reject) {
        try { if (gate) await gate.promise; return resolve({ data: table === 'messages' || table === 'meal_logs'
          ? rows.filter(row => filters.every(f => f(row))) : [] }) } catch (error) { return reject(error) }
      },
    }
    for (const verb of ['insert', 'update', 'delete', 'upsert']) q[verb] = (...args) => {
      writes.push([verb, table, args]); assert.fail('No implicit synthetic database write')
    }
    return q
  }, rpc(name) {
    calls.push(['rpc', name]); assert.equal(name, 'get_my_shared_video_analyses_v3')
    return Promise.resolve({ data: [] })
  } }
}
function entryFor(id, client, store) {
  return { enabled: true, athlete: { id, user_id: `owner-${id}` }, session: { user: { id: `owner-${id}` } },
    inboxDatabase: client, storage: () => store, messages: [message(id, `Supplied ${id}`)], sharedVideoAnalyses: [] }
}
async function mounted(run) {
  const f = fixture()
  f.doc.createElementNS = (_ns, tag) => f.doc.createElement(tag)
  f.doc.createTextNode = text => ({ nodeType: 3, nodeName: '#text', nodeValue: String(text), parentNode: null, children: [],
    get textContent() { return this.nodeValue }, set textContent(value) { this.nodeValue = String(value) }, contains(n) { return n === this } })
  const create = f.doc.createElement
  f.doc.createElement = tag => {
    const el = create(tag); el.getAttribute = name => el.attributes[name] ?? null
    el.remove = () => el.parentNode?.removeChild(el)
    Object.defineProperty(el, 'options', { get: () => el.children.filter(n => n.tagName === 'OPTION') })
    return el
  }
  const descriptors = new Map(['window', 'IS_REACT_ACT_ENVIRONMENT'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]))
  Object.defineProperty(globalThis, 'window', { configurable: true, value: f.win })
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { configurable: true, value: true })
  const root = createRoot(f.host)
  const render = async element => { await act(async () => root.render(element)) }
  try { await run({ ...f, render }) } finally {
    await act(async () => root.unmount())
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]
    }
  }
}
// Strict NodeList/parent ownership for the existing imperative nutrition mount.
async function mountedNutrition(run) {
  const doc = strictDocument(), host = doc.createElement('div')
  doc.body.append(host)
  const keys = ['window', 'IS_REACT_ACT_ENVIRONMENT']
  const prior = keys.map(key => Object.getOwnPropertyDescriptor(globalThis, key))
  Object.defineProperty(globalThis, 'window', { configurable: true, value: doc.defaultView })
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { configurable: true, value: true })
  const root = createRoot(host)
  try { await run({ host, render: async element => { await act(async () => root.render(element)) } }) }
  finally {
    await act(async () => root.unmount())
    keys.forEach((key, i) => { if (prior[i]) Object.defineProperty(globalThis, key, prior[i]); else delete globalThis[key] })
  }
}
const noWriteControls = host => {
  for (const tag of ['button', 'input', 'textarea', 'select']) for (const el of find(host, tag)) {
    if (tag === 'button') assert.doesNotMatch(el.textContent, /\b(gem|log|send|spring|godkend|upload)\b|film et sæt|start (dagens|næste) pas/i)
    else assert.fail(`Preview exposes ${tag}`)
  }
}

test('family SSR: actual host escapes supplied scoped messages, rejects foreign rows, and never creates capabilities', async () => {
  for (const mode of ['athlete', 'preview', 'own']) {
    const input = scenario(mode, 'beskeder')
    const id = input.seed.athlete.id
    input.seed.messages = [message(id, 'Virkelig <syntetisk> besked & tekst'), message('foreign', 'FOREIGN-TEXT', 'foreign')]
    input.seed.sharedVideoAnalyses = [{ id: 'synthetic-shared', athlete_id: id, status: 'shared',
      athlete_feedback: { focus: [{ text: 'Delt <feedback>' }] } }, { id: 'private', athlete_id: id, status: 'draft',
      athlete_feedback: { focus: [{ text: 'PRIVATE-FEEDBACK' }] } }]
    const html = await renderScenario(input)
    assertCleanMarkup(html); assert.match(html, /Virkelig &lt;syntetisk&gt; besked &amp; tekst/)
    assert.match(html, /Delt &lt;feedback&gt;/); assert.doesNotMatch(html, /FOREIGN-TEXT|PRIVATE-FEEDBACK/)
    if (mode === 'preview') assertNoWriteButtons(html)
  }
  const input = scenario('athlete', 'beskeder')
  input.props.session = { user: { id: 'foreign-owner' } }
  assert.doesNotMatch(await renderScenario(input), /Syntetisk besked fra din coach/)
  for (const tab of ['hjem', 'profil']) {
    const preview = scenario('preview', tab, 'empty', { onboardingDone: false, guideOpen: true })
    // A preview can also be identified by onExitPreview without coachAthleteId.
    preview.props.coachAthleteId = undefined
    const html = await renderScenario(preview); assertNoWriteButtons(html); assertCleanMarkup(html)
    assert.match(html, /Forhåndsvisning/)
  }
})

test('family ReactDOM: original entry/adapters replace initial view once, preserve draft across fetched updates, and clean owner churn', async () => {
  // Ordre 2669: atletens levende samtale sætter read_at på en ulæst kort coachbesked; her er de læst, så ingen skrivning er ventet.
  const read = row => ({ ...row, read_at: '2026-11-04T11:00:00Z' })
  const store = storage(), client = database([read(message('one', 'Live one')), read(message('two', 'Live two'))])
  let entry = entryFor('one', client, store)
  const ref = { current: null }, getEntry = () => entry
  await mounted(async ({ host, render }) => {
    const view = () => h(StrictMode, null, h(ConversationEntry, { enabled: true, role: 'athlete', getEntry, controllerRef: ref }))
    assert.match(renderToStaticMarkup(view()), /Supplied one/)
    await render(view())
    assert.equal(find(host, 'div').filter(n => Object.hasOwn(n.attributes, 'data-conversation-initial')).length, 0)
    assert.equal(find(host, 'textarea').filter(n => n.attributes['aria-label'] === 'Din besked').length, 1)
    assert.equal(host.textContent.split('Live one').length - 1, 2, 'existing live view contains expanded body and preview')
    assert.doesNotMatch(host.textContent, /Supplied one/)
    const first = ref.current
    await act(async () => first.draft('Bevar <kladde>'))
    entry = { ...entry, messages: [message('one', 'Refetched one')] }
    await render(view())
    assert.equal(ref.current, first); assert.equal(find(host, 'textarea').find(n => n.attributes['aria-label'] === 'Din besked').value, 'Bevar <kladde>')
    assert.deepEqual(client.writes, []); assert.deepEqual(store.writes, [])
    entry = entryFor('two', client, store)
    await render(view())
    assert.notEqual(ref.current, first); assert.equal(first.snapshot().available, false)
    assert.equal(find(host, 'textarea').find(n => n.attributes['aria-label'] === 'Din besked').value, '')
    assert.doesNotMatch(host.textContent, /Live one|Bevar|Supplied one/); assert.match(host.textContent, /Live two/)
    const athleteController = ref.current
    entry = { ...entry, selectedAthlete: entry.athlete, athletes: [entry.athlete], session: { user: { id: 'synthetic-coach' } } }
    await render(h(ConversationEntry, { enabled: true, role: 'coach', getEntry, controllerRef: ref }))
    assert.equal(athleteController.snapshot().available, false)
    assert.equal(ref.current.snapshot().role, 'coach')
    assert.equal(ref.current.snapshot().draft, '')
    assert.deepEqual(client.writes, []); assert.deepEqual(store.writes, [])
    await render(h(ConversationEntry, { enabled: false, role: 'athlete', getEntry: () => assert.fail('OFF host read'), controllerRef: ref }))
    assert.equal(ref.current, null); assert.equal(host.children.length, 0)
  })
})

test('family ReactDOM: preview uses original conversation controller without composer, receipts, storage writes or stale role/owner data', async () => {
  const store = storage(), client = database([message('one', 'Live preview')])
  let entry = entryFor('one', client, store)
  const ref = { current: null }, getEntry = () => entry
  const factory = createEntryFactory({ enabled: true, role: 'athlete', getEntry })
  await mounted(async ({ host, render }) => {
    await render(h(StrictMode, null, h(Conversation, { enabled: true, readOnly: true, createController: factory,
      controllerRef: ref, initial: { athleteId: 'one', messages: entry.messages } })))
    assert.match(host.textContent, /Live preview/); noWriteControls(host)
    assert.equal(host.textContent.split('Live preview').length - 1, 1)
    assert.deepEqual(client.writes, []); assert.deepEqual(store.writes, [])
    const prior = ref.current
    await render(h(Conversation, { enabled: true, createController: factory, controllerRef: ref }))
    assert.equal(prior.snapshot().available, false); assert.equal(find(host, 'textarea').filter(n => n.attributes['aria-label'] === 'Din besked').length, 1)
    entry = entryFor('two', client, store)
    const nextFactory = createEntryFactory({ enabled: true, role: 'athlete', getEntry })
    await render(h(Conversation, { enabled: true, readOnly: true, createController: nextFactory, controllerRef: ref,
      initial: { athleteId: 'two', messages: [message('one', 'FOREIGN'), ...entry.messages] } }))
    noWriteControls(host); assert.doesNotMatch(host.textContent, /Live preview|FOREIGN|Supplied one/)
    assert.match(host.textContent, /Ingen beskeder/)
    await render(h(Conversation, { enabled: false, createController: () => assert.fail('OFF controller'), controllerRef: ref }))
    assert.equal(host.children.length, 0); assert.equal(ref.current, null)
  })
})

test('family ReactDOM: original preview nutrition mount replaces SSR guidance and rejects disposed athlete/date replies', async () => {
  const gate = deferred(), rows = [{ id: 'meal-one', athlete_id: 'one', date: '2026-11-04',
    meal: 'Syntetisk <måltid>', kcal: 500, protein: 30, carb: 50, fat: 20 }]
  const client = database(rows, gate), store = storage(), foods = []
  let props = { enabled: true, athlete: { id: 'one' }, date: '2026-11-04', client, foods,
    weightLogs: [{ athlete_id: 'one', logged_at: '2026-11-04', weight: 80 }], weightStatus: { athleteId: 'one', state: 'ready' } }
  const initial = renderToStaticMarkup(h(PreviewKost, props))
  assert.match(initial, /Henter kostloggen/); assertNoWriteButtons(initial); assertCleanMarkup(initial)
  assert.deepEqual(client.calls, []); assert.deepEqual(store.writes, [])
  await mountedNutrition(async ({ host, render }) => {
    const view = () => h(StrictMode, null, h('fieldset', { disabled: true }, h(PreviewKost, props)))
    await render(view())
    assert.match(host.textContent, /Henter kostloggen/)
    assert.doesNotMatch(host.textContent, /Registrering sker fra atletens egen visning/)
    props = { ...props, athlete: { id: 'two' }, date: '2026-11-05' }
    await render(view())
    await act(async () => gate.resolve())
    assert.doesNotMatch(host.textContent, /Syntetisk <måltid>|80 kg|500 kcal/)
    assert.match(host.textContent, /Ingen måltider registreret/)
    props = { ...props, athlete: { id: 'one' }, date: '2026-11-04' }
    await render(view())
    assert.match(host.textContent, /Syntetisk <måltid>/); assert.match(host.textContent, /500 kcal/)
    assert.doesNotMatch(host.textContent, /Henter kostloggen|Registrering sker fra atletens egen visning/)
    assert.equal(Array.from(host.querySelectorAll('input')).filter(n => n.getAttribute('data-focus') === 'meal-part-0').length, 1)
    assert.deepEqual(client.writes, []); assert.deepEqual(store.writes, [])
    assert.equal(renderToStaticMarkup(h(PreviewKost, { enabled: false, athlete: new Proxy({}, { get() { assert.fail('OFF athlete') } }) })), '')
    const readsBeforeOff = client.calls.length
    props = { enabled: false }
    await render(h(PreviewKost, props))
    assert.equal(client.calls.length, readsBeforeOff); assert.equal(host.children.length, 0)
  })
})

test('family ReactDOM: real HomeSession omits preview onboarding, film/check-in, keeps normal and coach-own actions', async () => {
  const client = database(), store = storage()
  const own = scenario('own', 'hjem')
  const props = { enabled: true, athlete: own.seed.athlete, allWeeks: own.seed.allWeeks,
    currentWeek: own.seed.currentWeek, exerciseLogs: [], storage: store, now: new Date('2026-11-04T12:00:00Z'),
    getNow: () => new Date('2026-11-04T12:00:00Z'), setTab() {}, onLogSet() { assert.fail('hidden set write') },
    setLogInputs() {}, parsePlannedRpe() {}, onFilmSet() {}, logWeight() {}, setWeightInput() {},
    saveReadiness() {}, setReadinessInput() {},
    readHomeReadiness: args => readHomeReadiness({ ...args, client }),
    readHomeRecordHistory: args => readHomeRecordHistory({ ...args, client }) }
  await mounted(async ({ host, render }) => {
    await render(h(StrictMode, null, h(HomeSession, { ...props, readOnly: true, onLogSet: undefined, setLogInputs: undefined })))
    noWriteControls(host)
    assert.match(host.textContent, /Testpas/); assert.match(host.textContent, /Se mit program/)
    for (const coachOwnTraining of [false, true]) {
      await render(h(HomeSession, { ...props, coachOwnTraining }))
      assert.ok(find(host, 'button').some(n => n.textContent === 'Spring over'))
      assert.ok(find(host, 'button').some(n => n.textContent === 'Film et sæt til videocoach' && !n.disabled))
      assert.ok(find(host, 'button').some(n => /^Start (dagens|næste) pas$/.test(n.textContent) && !n.disabled))
      assert.ok(find(host, 'details').some(n => Object.hasOwn(n.attributes, 'data-home-checkin')))
    }
    assert.deepEqual(client.writes, []); assert.deepEqual(store.writes, [])
    await render(h(HomeSession, { enabled: false }))
    assert.equal(host.children.length, 0)
  })
})

// Independently captured from the pinned source before any production edit.
// Ordre 4234: de tre program/ready-pins (athlete, preview, own) er flyttet bevidst: knappen "Alle sæt klaret" står under øvelsens navn (kontrolleret mod før-markup; kun den ene div er ny).
// Ordre 2850: de tre program/ready-pins er flyttet bevidst (RPE-forklaringen er fjernet fra Program og står nu ved Oplevet RPE i passet).
// Ordre 2849: alle pins er flyttet bevidst: Mere under bundnavigationen har fire kontopunkter (Mig, Skift til coach-visning, Se guiden igen, Log ud),
// Ramme har skjulte knapper med samme handlinger og CSS skjuler topbjælkens Mig og ⋯ i Entropi 2. Forskellen er kun disse linjer (kontrolleret mod før-markup).
// Ordre 2848: de tre program/ready-pins er flyttet bevidst ('Ugens intensitet' uden '· plan'; ingen ugedagschip på dagens pas, kun 'I dag').
// Ordre 2825: hjem/profil ready er flyttet bevidst (Dagens pas viser planlinjen ved top+backoff og RPE fra "@8").
// Ordre 2425: de tre program/ready-pins er flyttet bevidst; passet står før blokoversigten, som nu ligger samlet i én lukket liste (empty-tilstandene er uændrede).
const pinnedOff = {"athlete/hjem/ready":"66c197540d39cc739073667eb9192078fefe4ac1c0deaf748031a6005afe0dfc","athlete/hjem/empty":"9baab64f571f3cbb8b51454db71fb81e6d8b261a3823c6f1ff76146035e24477","athlete/program/ready":"a27eb8a233ca4843c15c78ea7bbba9e87ede9ba12392ba48159dab9ae85a125f","athlete/program/empty":"b32bd1c7915f2e83470a22c8240b1ac90d908c65ebf05f9f4c06a825ea89931e","athlete/fremgang/ready":"54fa0e241b00b094dff42309fbbefac5c98e62a20b560efb96df0e3a58355938","athlete/fremgang/empty":"36d910d00abcbbb9d5afd7c326eaaff4e23dd0a23dfb82300af0d2d92e61a9da","athlete/kost/ready":"8d2e1edc60062dd99953f44c0222d7ea33f31d6d192a75e6a821a7885e999dda","athlete/kost/empty":"37014ccd13058ba9100faaa3b1c5158f504689c55e29d1f35a80e5cc1dba9954","athlete/beskeder/ready":"189c90ea2a0f107c3c2474a8edba11406b5f16fa4f0ebed9239dd449db9e021d","athlete/beskeder/empty":"42f90852ffb53a025a1af825d8faaec0be875cd42f51dea2050a818473773de1","athlete/profil/ready":"66c197540d39cc739073667eb9192078fefe4ac1c0deaf748031a6005afe0dfc","athlete/profil/empty":"9baab64f571f3cbb8b51454db71fb81e6d8b261a3823c6f1ff76146035e24477","athlete/volumen/ready":"4a50f782ea1feb0d628a1bad725a290a1b36e4642d03c5b2dc7f71251fbea43b","athlete/volumen/empty":"6212bf632e88b55d9de0d8ec265de1b723ac8474b9a9d8c9cf5e373fa94bc7c1","preview/hjem/ready":"16911ad15f1880b1d11f679185c366190fd0c4ee6ba55952c5ca10280d531a1e","preview/hjem/empty":"5fffba66143c63994e283dc5b9cfa667c9a1cd1c8a1f6d3e8cf1aeb67466d61a","preview/program/ready":"96cec19fe9314a21fb7ba780e1328fc3fd9c39421cdfb9b661d211229f61e43e","preview/program/empty":"b30f7189f80deae945471c0d266470d049fc9bbbfe208bf7388087aa5763e938","preview/fremgang/ready":"1767512d9a772c6041ded9f3a30bd3107e3c100cabf5e82586187d465772e807","preview/fremgang/empty":"7345ad6fac986260302011b3439773e6fbdede29f470a5d3737a5bc91caacf22","preview/kost/ready":"08771f50a8c33d948672fe4992123c013b24dceff224e043deeeba6d3e5513c2","preview/kost/empty":"5164f6c5322449e34336a584c43b493bbf4f99ce6dabfbe918a063273bfb7a93","preview/beskeder/ready":"ab94b19c2cca87a8ad0c9bc43ee30c560d27c750b6acb80bc3551b6bb1a8f96f","preview/beskeder/empty":"b5a0c70aaf49381ef79e7c1cc09354f616dfcf9efc6800b79a46f8888f58461f","preview/profil/ready":"16911ad15f1880b1d11f679185c366190fd0c4ee6ba55952c5ca10280d531a1e","preview/profil/empty":"5fffba66143c63994e283dc5b9cfa667c9a1cd1c8a1f6d3e8cf1aeb67466d61a","preview/volumen/ready":"bfa6478bc69c38dac02fd30de972255098c1cd15ac24d47783d532b902c81a7e","preview/volumen/empty":"b4a8a03f3160165dd287914e747d1bc2471f22ba0168225642ff5f496e31def9","own/hjem/ready":"16911ad15f1880b1d11f679185c366190fd0c4ee6ba55952c5ca10280d531a1e","own/hjem/empty":"5fffba66143c63994e283dc5b9cfa667c9a1cd1c8a1f6d3e8cf1aeb67466d61a","own/program/ready":"96cec19fe9314a21fb7ba780e1328fc3fd9c39421cdfb9b661d211229f61e43e","own/program/empty":"b30f7189f80deae945471c0d266470d049fc9bbbfe208bf7388087aa5763e938","own/fremgang/ready":"1767512d9a772c6041ded9f3a30bd3107e3c100cabf5e82586187d465772e807","own/fremgang/empty":"7345ad6fac986260302011b3439773e6fbdede29f470a5d3737a5bc91caacf22","own/kost/ready":"08771f50a8c33d948672fe4992123c013b24dceff224e043deeeba6d3e5513c2","own/kost/empty":"5164f6c5322449e34336a584c43b493bbf4f99ce6dabfbe918a063273bfb7a93","own/beskeder/ready":"ab94b19c2cca87a8ad0c9bc43ee30c560d27c750b6acb80bc3551b6bb1a8f96f","own/beskeder/empty":"b5a0c70aaf49381ef79e7c1cc09354f616dfcf9efc6800b79a46f8888f58461f","own/profil/ready":"16911ad15f1880b1d11f679185c366190fd0c4ee6ba55952c5ca10280d531a1e","own/profil/empty":"5fffba66143c63994e283dc5b9cfa667c9a1cd1c8a1f6d3e8cf1aeb67466d61a","own/volumen/ready":"bfa6478bc69c38dac02fd30de972255098c1cd15ac24d47783d532b902c81a7e","own/volumen/empty":"b4a8a03f3160165dd287914e747d1bc2471f22ba0168225642ff5f496e31def9"}

test('family strict OFF: actual original host remains byte-identical for every tab, mode and ready/empty snapshot', async () => {
  for (const mode of ['athlete', 'preview', 'own']) for (const tab of tabs) for (const state of ['ready', 'empty']) {
    const input = scenario(mode, tab, state); input.props.entropi2 = false
    assert.equal(createHash('sha256').update(await renderScenario(input)).digest('hex'), pinnedOff[`${mode}/${tab}/${state}`])
  }
})

// Additional counterexamples selected during the producer's same-engine self-check.
// These do not constitute the separately required fresh K review.
test('family error counterexamples: original nutrition reader rejects foreign/malformed replies without claiming empty success', async () => {
  for (const rows of [[{ athlete_id: 'foreign', date: '2026-11-04', meal: 'FOREIGN' }],
    [{ athlete_id: 'one', date: '2026-11-04', meal: { bad: 'object' }, kcal: null }]]) {
    // This transport deliberately returns its unfiltered reply; the real adapter
    // must enforce scope even when a backend responds to the wrong query.
    const client = { from() {
      const q = { select: () => q, eq: () => q, gte: () => q, lte: () => q, order: async () => ({ data: rows }) }
      return q
    } }
    await mountedNutrition(async ({ host, render }) => {
      await render(h(PreviewKost, { enabled: true, athlete: { id: 'one' }, date: '2026-11-04', client,
        storage: storage(), foods: [], weightStatus: { athleteId: 'one', state: 'error' } }))
      assert.doesNotMatch(host.textContent, /FOREIGN|NaN|undefined|\[object Object\]/)
      assert.match(host.textContent, /Vejningerne kunne ikke hentes/)
      if (rows[0].athlete_id === 'foreign') {
        assert.match(host.textContent, /Kostloggen kunne ikke hentes/)
        assert.doesNotMatch(host.textContent, /Ingen måltider registreret|0 kcal/)
      } else assert.match(host.textContent, /Måltid uden navn/)
    })
  }
})

test('family inversion: each new feature hunk is exact and unrelated legacy mutations remain detectable', () => {
  const source = withoutO2482(withoutO2165(withoutO2093(withoutU3(withoutU2(withoutO3135(readFileSync(new URL('../AthleteView.jsx', import.meta.url), 'utf8'))))))).replace(/\r\n/g, '\n')
  const hash = value => createHash('sha256').update(value.replace(/\r\n/g, '\n')).digest('hex')
  const publicBase = '0c03822be85862e06dcef14a9d664f4e50ccb86f34d6bb8f25a9d7ba4191c612'
  assert.equal(hash(invertPreviewInitialPresentation(source)), publicBase)
  assert.equal(hash(invertPreviewInitialPresentation(source.replace(/\n/g, '\r\n'))), publicBase)
  for (const [added] of previewInitialSourceDeltas) {
    for (const mutant of [source.replace(added, ''), source + added,
      source.replace(added, added.replace(/\w/, 'X'))]) {
      assert.throws(() => invertPreviewInitialPresentation(mutant), /Exact coach self-training \/ preview/)
    }
  }
  const baseline = '6c2deb31ac020fc1ad02e3866e7eeeb74a8bad52b97e44c3b646049df03b9cb8'
  assert.equal(hash(invertCoachSelfTraining(source)), baseline)
  const unrelated = source + '\n// synthetic unrelated legacy change\n'
  assert.notEqual(hash(invertPreviewInitialPresentation(unrelated)), publicBase)
  assert.notEqual(hash(invertCoachSelfTraining(unrelated)), baseline)
})

test('family regression: unchanged original syntax oracle parses the exact parent with internal PreviewKost', () => {
  const source = readFileSync(new URL('../AthleteView.jsx', import.meta.url), 'utf8')
  assert.match(source, /\nfunction PreviewKost\(props\)/)
  assert.doesNotMatch(source, /export\s+function PreviewKost/)
  assert.equal(typeof checkAthleteSyntax(), 'function')
  assert.equal(typeof PreviewKost, 'function')
})
