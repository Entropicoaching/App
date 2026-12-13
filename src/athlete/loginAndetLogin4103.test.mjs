import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'

// Ordre 4103: log ind, log ud, log ind som ny bruger. Den gamle visnings session er udløbet, mens claim-rpc'en
// venter; vagten afviser kaldet, og det må ikke ende som en ufanget fejl. Kun syntetiske data.
// Ordre 1600: en atlet hvis login-mail ikke kobler en atletrække ser IkkeKoblet med mailen,
// ikke "Dataene kunne ikke hentes". Ægte fejl viser stadig fejlbeskeden. Kun syntetiske data.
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
const { lavLaesninger } = await import('./laesninger.js')
const { createTrainingLifetime } = await import('../coachSelfTraining.mjs')

function klient() {
  return {
    from() {
      const q = new Proxy({}, { get: (_, navn) => navn === 'then' ? (ok, nej) => Promise.resolve({ data: null, error: null }).then(ok, nej) : () => q })
      return q
    },
    rpc() { return Promise.resolve({ data: null, error: { code: 'P0001', message: 'x' } }) },
  }
}

async function hent({ udloeb }) {
  let aktiv = true
  const levetid = createTrainingLifetime({ ownerId: 'bruger-1' }), db = klient()
  // Første kontrol består; så logges der ud, før claim-rpc'en kaldes, og vagten afviser den
  const aktuel = () => { const nu = aktiv; if (udloeb) aktiv = false; return nu }
  const s = { loadError: [], loading: [] }
  const h = lavLaesninger({
    role: 'athlete', session: { user: { id: '99999999-0000-4000-8000-000000000001', email: 'ny@e2e.test' } },
    guardSession: () => levetid.guardSessionClient(db, () => aktiv), isSessionCurrent: aktuel,
    setLoadError: v => s.loadError.push(v), setLoading: v => s.loading.push(v), setAthlete() {}, setOfflineSnapshotAt() {},
  })
  await h.fetchAthlete()
  return s
}

test('udløbet session under login giver ingen ufanget fejl og ingen fejlskærm', async () => {
  const s = await hent({ udloeb: true })
  assert.deepEqual(s.loadError, [])
})

test('vagtens afvisning af en aktuel session viser fejlskærmen i stedet for at kaste', async () => {
  const levetid = createTrainingLifetime({ ownerId: 'bruger-2' }), db = klient()
  const s = { loadError: [] }
  const h = lavLaesninger({
    role: 'athlete', session: { user: { id: '99999999-0000-4000-8000-000000000002' } },
    guardSession: () => levetid.guardSessionClient(db, () => false), isSessionCurrent: () => true,
    setLoadError: v => s.loadError.push(v), setLoading() {}, setAthlete() {}, setOfflineSnapshotAt() {}, onReadError: () => () => {},
  })
  await h.fetchAthlete()
  assert.deepEqual(s.loadError, [true])
})
