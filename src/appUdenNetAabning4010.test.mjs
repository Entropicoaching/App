// ORDRE 4010: atlet der aabner appen uden net faar Dagens pas fra telefonen,
// ikke "Kunne ikke indlaese". Rigtig App.jsx, stubbet supabase (se fixture).
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import { sessionReactDocument } from './entropi2/session/sessionQuickSetReactDom.mjs'
import { load, fixture } from './coachSelfTrainingFixture.mjs'
const { App, dispose } = await load()
test.after(dispose)
const settle = () => new Promise(resolve => setImmediate(resolve))
const user = { id: 'synthetic-athlete-login' }
const authSession = { user, access_token: 'x', refresh_token: 'y' }

async function setup(t, { role }) {
  const doc = sessionReactDocument(), host = doc.createElement('div')
  doc.body.append(host)
  const values = new Map([['sb-synthetic-auth-token', JSON.stringify(authSession)]])
  if (role) values.set('entropi_role_guess_' + user.id, role)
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
  Object.assign(fixture, { captured: {}, calls: [], authSession, role: 'athlete', profilesError: true, pauseRole: null, pendingSession: null, lazyMounts: [], snapshots: {} })
  const root = createRoot(host)
  t.after(async () => {
    try { await act(async () => { root.unmount() }) } finally {
      fixture.profilesError = false
      for (const [k, d] of originals) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k] }
    }
  })
  await act(async () => { root.render(h(App)); await settle() })
  // auth-js melder den gemte session (forhindrer ikke at opslaget fejler paa net)
  await act(async () => { fixture.auth?.('INITIAL_SESSION', authSession); await settle(); await settle() })
  await act(async () => { for (const [k, v] of [...timers]) if (v.ms === 0) { timers.delete(k); v.fn() } await settle(); await settle() })
  const safety = () => { const t12 = [...timers.entries()].find(([, v]) => v.ms === 12000); return act(async () => { if (t12) { timers.delete(t12[0]); t12[1].fn() } await settle() }) }
  return { host, safety }
}

test('atlet uden net: opslaget fejler, men telefonen husker atleten: atletvisning, ikke fejlskaerm', async t => {
  const f = await setup(t, { role: 'athlete' })
  await f.safety()
  assert.doesNotMatch(f.host.textContent, /Kunne ikke indl/)
  assert.ok(fixture.captured.Atletvisning, 'atletvisningen er monteret med den gemte rolle')
})

test('coach uden net bliver aldrig til atlet', async t => {
  const f = await setup(t, { role: 'coach' })
  await f.safety()
  assert.equal(fixture.captured.Atletvisning, undefined)
})
