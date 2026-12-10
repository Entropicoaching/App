// Ordre 3614: en manuel hentning må ikke gøre en læst besked ulæst, og besked-id
// overlever genindlæsning, så en ny afsendelse af samme tekst ikke bliver en dublet.
// Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createConversation } from './conversationController.mjs'

const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r }); return { promise, resolve } }
const scope = () => ({ role: 'coach', ownerId: 'syntetisk-ejer', athleteId: 'syntetisk-atlet' })

function memoryStorage() {
  const map = new Map()
  return { getItem: k => map.has(k) ? map.get(k) : null, setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k), map }
}

// Server med messages.id som primærnøgle: samme id og samme indhold læses tilbage (som 23505 på eget id).
function server() {
  const rows = []
  let serial = 0, loadGate = null, seenGate = null, failSend = null, failLoad = false
  const adapters = {
    scope,
    async load() {
      const snap = rows.map(r => ({ ...r }))
      if (loadGate) { const g = loadGate; loadGate = null; await g.promise }
      if (failLoad) throw Error('net')
      return { messages: snap, analyses: [] }
    },
    async send(row) {
      const prior = rows.find(r => r.id === row.id)
      if (prior) { if (prior.content !== row.content) throw Error('Besked-id er allerede brugt.') }
      else rows.push({ ...row, created_at: `2026-12-09T10:00:0${++serial}Z`, read_at: null, read_by_coach: true })
      if (failSend) { const e = failSend; failSend = null; throw e }
      return { ...rows.find(r => r.id === row.id) }
    },
    async seen(item) {
      if (seenGate) await seenGate.promise
      const row = rows.find(r => r.id === item.value.id)
      row.read_by_coach = true
      return { ...row }
    },
    templates: () => [],
  }
  return { rows, adapters,
    gateLoad() { loadGate = deferred(); return loadGate },
    gateSeen() { seenGate = deferred(); return seenGate },
    failNextSend(e) { failSend = e },
    set failLoad(v) { failLoad = v } }
}

test('3614: manuel hentning der læste serveren før læst-markeringen gør ikke beskeden ulæst', async () => {
  const s = server()
  s.rows.push({ id: '00000000-0000-4000-8000-000000000001', athlete_id: 'syntetisk-atlet', sender_role: 'athlete',
    content: 'Syntetisk spørgsmål', category: 'besked', created_at: '2026-12-09T09:00:00Z', read_at: null, read_by_coach: false })
  const c = createConversation({ enabled: true, adapters: s.adapters, storage: () => memoryStorage() })
  assert.equal(await c.refresh(), true)
  const item = c.snapshot().thread.find(row => row.kind === 'message')
  assert.equal(item.unreadCoach, true)

  const seenGate = s.gateSeen()
  const seen = c.seen(item.key)
  await new Promise(r => setTimeout(r, 0))
  const loadGate = s.gateLoad()
  const manual = c.refresh()
  await new Promise(r => setTimeout(r, 0))
  seenGate.resolve(); assert.equal(await seen, true)
  loadGate.resolve(); assert.equal(await manual, true)

  const after = c.snapshot().thread.find(row => row.kind === 'message')
  assert.equal(after.unreadCoach, false, 'læst-status gik baglæns efter manuel hentning')
  assert.equal(s.rows[0].read_by_coach, true)
})

test('3614: ukendt udfald plus genindlæsning sender samme tekst med samme besked-id', async () => {
  const s = server(), storage = memoryStorage()
  let n = 0
  const uuid = () => `00000000-0000-4000-8000-00000000010${++n}`
  const first = createConversation({ enabled: true, adapters: s.adapters, storage: () => storage, pendingStorage: () => storage, uuid })
  await first.refresh()
  first.draft('Syntetisk svar til atleten')
  s.failNextSend(Error('Afsendelsen er ikke bekræftet.'))
  assert.equal(await first.send(), false)
  assert.equal(first.snapshot().operation.status, 'error')
  first.dispose()

  // Genindlæsning, mens hentningen fejler: kladden er tilbage, og afsendelsen genbruger id'et.
  s.failLoad = true
  const second = createConversation({ enabled: true, adapters: s.adapters, storage: () => storage, pendingStorage: () => storage, uuid })
  await second.refresh()
  assert.equal(second.snapshot().draft, 'Syntetisk svar til atleten')
  s.failLoad = false
  await second.refresh()
  // Rækken står allerede i tråden: kladden ryddes, og intet sendes igen.
  assert.equal(second.snapshot().draft, '')
  assert.equal(s.rows.length, 1)

  const third = createConversation({ enabled: true, adapters: s.adapters, storage: () => storage, pendingStorage: () => storage, uuid })
  await third.refresh()
  assert.equal(third.snapshot().draft, '')
})

test('3614: samme tekst efter genindlæsning bliver ikke en dublet, og lageret ryddes ved bekræftelse', async () => {
  const s = server(), storage = memoryStorage()
  let n = 0
  const uuid = () => `00000000-0000-4000-8000-00000000020${++n}`
  const first = createConversation({ enabled: true, adapters: s.adapters, storage: () => storage, pendingStorage: () => storage, uuid })
  await first.refresh()
  first.draft('Syntetisk tekst')
  s.failNextSend(Error('net'))
  assert.equal(await first.send(), false)
  first.dispose()

  // Ny side, hentningen fejler stadig; brugeren trykker send med samme tekst.
  s.failLoad = true
  const second = createConversation({ enabled: true, adapters: s.adapters, storage: () => storage, pendingStorage: () => storage, uuid })
  second.draft('Syntetisk tekst')
  s.failLoad = false
  assert.equal(await second.send(), true)
  assert.equal(s.rows.length, 1, 'dublet: ny afsendelse fik nyt besked-id')
  assert.equal(s.rows[0].id, '00000000-0000-4000-8000-000000000201')
  assert.equal(storage.map.size, 0)

  // Anden tekst får nyt id.
  second.draft('Anden syntetisk tekst')
  assert.equal(await second.send(), true)
  assert.equal(s.rows.length, 2)
  assert.notEqual(s.rows[1].id, s.rows[0].id)
})
