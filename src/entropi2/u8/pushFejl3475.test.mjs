import test from 'node:test'
import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { enablePush, disablePush } from './pushData.mjs'

// Ordre 3475: tre fund i atletens påmindelser. Kun syntetiske data.
const pair = await webcrypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
const PUBLIC_KEY = Buffer.from(new Uint8Array(await webcrypto.subtle.exportKey('raw', pair.publicKey))).toString('base64url')
const SUB = { endpoint: 'https://push.example.test/send/abc', keys: { p256dh: 'B' + 'a'.repeat(86), auth: 'c'.repeat(22) } }

function clientWith(rows) {
  const calls = []
  return { calls, rows, from: table => {
    const q = { table }
    const b = { delete: () => (q.op = 'delete', b), eq: () => b, insert: () => (q.op = 'insert', b), upsert: () => (q.op = 'upsert', b),
      then: (resolve, reject) => { calls.push(`${q.op}:${table}`); if (q.op === 'delete') rows.length = 0; return Promise.resolve({ data: null, error: null }).then(resolve, reject) } }
    return b
  } }
}

test('3475 fund 4: lukket dialog (default) er ikke et nej', async () => {
  const notification = { permission: 'default', requestPermission: async () => 'default' }
  const registration = { pushManager: { getSubscription: async () => null } }
  const client = clientWith([])
  assert.equal(await enablePush({ client, registration, notification, publicKey: PUBLIC_KEY }), 'dismissed')
  assert.deepEqual(client.calls, [])
  notification.requestPermission = async () => 'denied'
  assert.equal(await enablePush({ client, registration, notification, publicKey: PUBLIC_KEY }), 'denied')
})

test('3475 fund 5: afmelding fejler foer serverraekken slettes, saa de ikke staar uens', async () => {
  const rows = [{ endpoint: SUB.endpoint }]
  const client = clientWith(rows)
  const subscription = { endpoint: SUB.endpoint, unsubscribe: async () => { throw new Error('afvist') } }
  const registration = { pushManager: { getSubscription: async () => subscription } }
  assert.equal(await disablePush({ client, registration }), 'error')
  assert.equal(rows.length, 1)
  assert.deepEqual(client.calls, [])
})

test('3475 fund 5: unsubscribe der giver false er en fejl, og raekken staar', async () => {
  const rows = [{ endpoint: SUB.endpoint }]
  const client = clientWith(rows)
  const registration = { pushManager: { getSubscription: async () => ({ endpoint: SUB.endpoint, unsubscribe: async () => false }) } }
  assert.equal(await disablePush({ client, registration }), 'error')
  assert.equal(rows.length, 1)
  assert.deepEqual(client.calls, [])
})

test('3475 fund 5: telefonen afmeldes foer raekken slettes', async () => {
  const order = []
  const client = clientWith([{ endpoint: SUB.endpoint }])
  const orig = client.from
  client.from = t => { order.push('delete'); return orig(t) }
  const registration = { pushManager: { getSubscription: async () => ({ endpoint: SUB.endpoint, unsubscribe: async () => (order.push('unsubscribe'), true) }) } }
  assert.equal(await disablePush({ client, registration }), 'off')
  assert.deepEqual(order, ['unsubscribe', 'delete'])
})

let React, act, createRoot, hostFixture, tick, propsOf, missingReact = false
try {
  React = await import('react'); ({ act } = React)
  ;({ createRoot } = await import('react-dom/client'))
  ;({ hostFixture, tick, propsOf } = await import('../nutrition/diaryTemplate.fixture.mjs'))
} catch (error) {
  if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
  missingReact = true
}

test('3475 fund 3: kaster getSubscription efter tilmelding, faar atleten en besked', { skip: missingReact ? 'Kræver ægte React.' : false }, async () => {
  const { default: PushCard } = await import('./PushCard.mjs')
  let calls = 0
  const registration = { pushManager: {
    getSubscription: async () => { calls++; if (calls >= 3) throw new Error('boom'); return null },
    subscribe: async () => ({ endpoint: SUB.endpoint, options: {}, toJSON: () => SUB }) } }
  const notification = { permission: 'granted', requestPermission: async () => 'granted' }
  const db = { prefs: [] }
  const client = { functions: { invoke: async () => ({ data: { publicKey: PUBLIC_KEY } }) }, from: () => {
    const b = { select: () => b, limit: () => b, delete: () => b, eq: () => b, insert: () => b, upsert: () => b,
      then: (resolve, reject) => Promise.resolve({ data: [], error: null }).then(resolve, reject) }
    return b } }
  const dom = hostFixture(), root = createRoot(dom.host)
  const env = { navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130.0 Mobile Safari/537.36', serviceWorker: {} },
    hasPushManager: true, notification, registration }
  await act(async () => { root.render(React.createElement(PushCard, { athleteId: 'a1', client, env })); for (let i = 0; i < 12; i++) await tick() })
  const button = [...dom.host.querySelectorAll('button')].find(el => el.textContent === 'Slå påmindelser til')
  await act(async () => { propsOf(button).onClick({ preventDefault() {} }); for (let i = 0; i < 12; i++) await tick() })
  assert.match(dom.host.textContent, /Det lykkedes ikke\. Prøv igen\./)
  await act(async () => { root.unmount(); await tick() }); dom.restore()
})

test('3475 fund 4: lukket dialog giver kortets egen besked, ikke afslag eller fejl', { skip: missingReact ? 'Kræver ægte React.' : false }, async () => {
  const { default: PushCard } = await import('./PushCard.mjs')
  const registration = { pushManager: { getSubscription: async () => null, subscribe: async () => assert.fail('ingen tilmelding efter lukket dialog') } }
  const notification = { permission: 'default', requestPermission: async () => 'default' }
  const client = { functions: { invoke: async () => ({ data: { publicKey: PUBLIC_KEY } }) }, from: () => {
    const b = { select: () => b, limit: () => b, delete: () => b, eq: () => b, insert: () => b, upsert: () => b,
      then: (resolve, reject) => Promise.resolve({ data: [], error: null }).then(resolve, reject) }
    return b } }
  const dom = hostFixture(), root = createRoot(dom.host)
  const env = { navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130.0 Mobile Safari/537.36', serviceWorker: {} },
    hasPushManager: true, notification, registration }
  await act(async () => { root.render(React.createElement(PushCard, { athleteId: 'a1', client, env })); for (let i = 0; i < 12; i++) await tick() })
  const button = [...dom.host.querySelectorAll('button')].find(el => el.textContent === 'Slå påmindelser til')
  await act(async () => { propsOf(button).onClick({ preventDefault() {} }); for (let i = 0; i < 12; i++) await tick() })
  assert.match(dom.host.textContent, /Du lukkede spørgsmålet/)
  assert.doesNotMatch(dom.host.textContent, /sagde nej|Det lykkedes ikke/)
  const besked = [...dom.host.querySelectorAll('p')].find(el => /Du lukkede spørgsmålet/.test(el.textContent))
  assert.equal(propsOf(besked).role, 'status')
  await act(async () => { root.unmount(); await tick() }); dom.restore()
})
