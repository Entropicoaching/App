// ORDRE 4211: uden net viser Hjem det gemte indhold med det samme, ikke skelettet i 12 s.
// Rollegaettet fra getSession maa ikke rives ned af auth-js' foerste fyring (INITIAL_SESSION),
// mens rolleopslaget fejler paa net. Rigtig App.jsx, stubbet supabase (se fixture). Sikkerhedsnettet koeres ikke.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import { sessionReactDocument } from './entropi2/session/sessionQuickSetReactDom.mjs'
import { load, fixture } from './coachSelfTrainingFixture.mjs'
const { App, dispose } = await load()
test.after(dispose)
const settle = () => new Promise(resolve => setImmediate(resolve))
const user = { id: 'synthetic-athlete-4211' }
const authSession = { user, access_token: 'x', refresh_token: 'y' }

async function setup(t, { role, profilesError = true, serverRole = 'athlete' }) {
  const doc = sessionReactDocument(), host = doc.createElement('div')
  doc.body.append(host)
  const values = new Map([['sb-synthetic-auth-token', JSON.stringify(authSession)]])
  if (role) values.set('entropi_role_guess_' + user.id, role)
  const storage = { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, String(v)), removeItem: k => values.delete(k),
    key: i => [...values.keys()][i] ?? null, get length() { return values.size } }
  // Rolleopslaget hænger, til prøven slipper det (i browseren uden net: genforsøg i ca. 10 s).
  let slipRolle
  const rolleSvar = new Promise(resolve => { slipRolle = resolve })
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
  Object.assign(fixture, { captured: {}, calls: [], authSession, role: serverRole, profilesError, pauseRole: rolleSvar, readCachedRole: id => storage.getItem('entropi_role_guess_' + id), pendingSession: null, lazyMounts: [], snapshots: {} })
  const root = createRoot(host)
  t.after(async () => {
    try { await act(async () => { root.unmount() }) } finally {
      fixture.profilesError = false; fixture.readCachedRole = null; fixture.pauseRole = null
      for (const [k, d] of originals) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k] }
    }
  })
  await act(async () => { root.render(h(App)); await settle() })
  await act(async () => { fixture.auth?.('INITIAL_SESSION', authSession); await settle(); await settle() })
  // Lige efter INITIAL_SESSION, mens rolleopslaget endnu ikke er svaret (paa net uden net tager det ca. 10 s).
  const efterInitial = { lazyMounts: [...fixture.lazyMounts], tekst: host.textContent }
  await act(async () => { slipRolle(); await settle(); await settle() })
  await act(async () => { for (const [k, v] of [...timers]) if (v.ms === 0) { timers.delete(k); v.fn() } await settle(); await settle() })
  return { host, efterInitial }
}

const monteret = label => {
  const sidste = fixture.lazyMounts.filter(([, l]) => l === label).at(-1)
  return sidste?.[0] === 'mount'
}

test('atlet uden net: Hjem fra telefonen bliver staaende efter INITIAL_SESSION, uden at vente paa sikkerhedsnettet', async t => {
  const f = await setup(t, { role: 'athlete' })
  assert.deepEqual(f.efterInitial.lazyMounts, [['mount', 'Atletvisning']], 'Hjem staar allerede efter INITIAL_SESSION, ikke skelettet')
  assert.ok(monteret('Atletvisning'), 'atletvisningen er monteret og ikke revet ned')
  assert.ok(!fixture.lazyMounts.some(([op, l]) => op === 'dispose' && l === 'Atletvisning'), 'gaettet blev ikke erstattet af skelettet')
  assert.doesNotMatch(f.host.textContent, /Kunne ikke indl/)
  assert.ok(fixture.calls.some(c => c.table === 'profiles'), 'rollen bekraeftes stadig i baggrunden')
})

test('coach uden net bliver aldrig til atlet', async t => {
  await setup(t, { role: 'coach' })
  assert.equal(fixture.captured.Atletvisning, undefined)
  assert.ok(monteret('Dashboard'), 'coachen ser sit gemte dashboard')
})

test('ingen rollehukommelse: skelettet som foer, ingen gaettet visning', async t => {
  await setup(t, { role: null })
  assert.equal(fixture.captured.Atletvisning, undefined)
  assert.equal(fixture.captured.Dashboard, undefined)
})

test('med net: rollen fra serveren vinder over gaettet, som foer', async t => {
  await setup(t, { role: 'athlete', profilesError: false, serverRole: 'coach' })
  assert.ok(monteret('Dashboard'), 'serverens rolle coach giver dashboardet')
  assert.ok(!monteret('Atletvisning'))
})
