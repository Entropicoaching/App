// ORDRE 4157: rolleopslaget efter et frisk login (ny atlet fra invitationen)
// ender altid i en skærm: atletvisning, coachvisning eller "Kunne ikke
// indlæse" med Prøv igen. Aldrig en evig spinner, heller ikke når login sker
// efter at appens første 12-s-sikkerhedsnet er brugt. Rigtig App.jsx, stubbet supabase.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import { sessionReactDocument } from './entropi2/session/sessionQuickSetReactDom.mjs'
import { load, fixture } from './coachSelfTrainingFixture.mjs'
const { App, dispose } = await load()
test.after(dispose)
const settle = () => new Promise(resolve => setImmediate(resolve))
const user = { id: 'synthetic-ny-atlet-4157', email: 'ny-atlet-4157@e2e.invalid' }
const authSession = { user, access_token: 'x', refresh_token: 'y' }

async function setup(t) {
  const doc = sessionReactDocument(), host = doc.createElement('div')
  doc.body.append(host)
  const values = new Map()
  const storage = { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, String(v)), removeItem: k => values.delete(k),
    key: i => [...values.keys()][i] ?? null, get length() { return values.size } }
  const timers = new Map(), events = new Map()
  const win = Object.assign(doc.defaultView, { innerWidth: 400, location: { search: '', href: 'https://synthetic.invalid/', pathname: '/' },
    scrollTo() {}, dispatchEvent() {}, addEventListener(n, fn) { (events.get(n) ?? events.set(n, new Set()).get(n)).add(fn) },
    removeEventListener(n, fn) { events.get(n)?.delete(fn) } })
  const replacements = { window: win, document: doc, localStorage: storage, navigator: { onLine: true }, IS_REACT_ACT_ENVIRONMENT: true,
    fetch: () => { throw Error('Network forbidden') },
    setTimeout(fn, ms) { const timer = {}; timers.set(timer, { fn, ms }); return timer }, clearTimeout: timer => timers.delete(timer),
    requestAnimationFrame: () => ({}), cancelAnimationFrame() {}, setInterval: () => ({}), clearInterval() {} }
  const originals = new Map(Object.keys(replacements).map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]))
  for (const [k, v] of Object.entries(replacements)) Object.defineProperty(globalThis, k, { configurable: true, value: v, writable: true })
  // Ingen gemt session: appen åbner på loginsiden, som når linket fra invitationen åbnes første gang.
  Object.assign(fixture, { captured: {}, calls: [], authSession: null, role: 'athlete', profilesError: false, pauseRole: null, pendingSession: null, lazyMounts: [], snapshots: {} })
  const root = createRoot(host)
  t.after(async () => {
    try { await act(async () => { root.unmount() }) } finally {
      fixture.pauseRole = null; fixture.profilesError = false; fixture.role = 'coach'
      for (const [k, d] of originals) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k] }
    }
  })
  const flush = () => act(async () => { await settle(); await settle(); await settle() })
  const run = (pick) => act(async () => {
    for (const [k, v] of [...timers]) if (pick(v.ms)) { timers.delete(k); v.fn() }
    await settle(); await settle(); await settle()
  })
  await act(async () => { root.render(h(App)); await settle(); await settle() })
  // Atleten bruger mere end 12 s på at skrive mail og kode: appens første sikkerhedsnet er brugt op.
  await run(ms => ms >= 6000)
  assert.ok(fixture.captured.Auth, 'loginsiden vises før login')
  const login = async () => {
    await act(async () => { fixture.auth?.('SIGNED_IN', authSession); await settle() })
    await run(ms => ms === 0)
  }
  return { host, login, run, flush, timers }
}

test('rolleopslaget hænger efter login: Kunne ikke indlæse med Prøv igen, ikke evig spinner', async t => {
  const f = await setup(t)
  fixture.pauseRole = new Promise(() => {})
  await f.login()
  assert.doesNotMatch(f.host.textContent, /Kunne ikke indl/, 'giver opslaget tid først')
  assert.ok([...f.timers.values()].some(v => v.ms >= 6000), 'der står et ur på rolleopslaget efter login')
  await f.run(ms => ms >= 6000)
  assert.match(f.host.textContent, /Kunne ikke indl/)
  assert.match(f.host.textContent, /Prøv igen/)
})

test('rolleopslaget kaster efter login: fejlskærm med Prøv igen med det samme', async t => {
  const f = await setup(t)
  fixture.pauseRole = { then(_ok, fail) { fail(Error('Failed to fetch')) } }
  await f.login()
  await f.flush()
  assert.match(f.host.textContent, /Kunne ikke indl/)
  assert.match(f.host.textContent, /Prøv igen/)
})

test('ny atlet efter invitationen: rollen findes, atletvisningen monteres, og uret rører den ikke', async t => {
  const f = await setup(t)
  fixture.role = 'athlete'
  await f.login()
  assert.ok(fixture.captured.Atletvisning, 'atletvisningen er monteret')
  await f.run(ms => ms >= 6000)
  assert.doesNotMatch(f.host.textContent, /Kunne ikke indl/)
})

test('coach logger ind fra atletens invitationslink: coachvisningen, aldrig atletvisning', async t => {
  const f = await setup(t)
  fixture.role = 'coach'
  await f.login()
  assert.ok(fixture.captured.Dashboard, 'coachens forside er monteret')
  assert.equal(fixture.captured.Atletvisning, undefined)
  await f.run(ms => ms >= 6000)
  assert.doesNotMatch(f.host.textContent, /Kunne ikke indl/)
})
