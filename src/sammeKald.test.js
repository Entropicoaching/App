import test from 'node:test'
import assert from 'node:assert/strict'
import { delKald } from './sammeKald.js'

test('to kald med samme nøgle, mens det første er undervejs, deler ét netkald', async () => {
  const klient = {}
  let kald = 0
  const start = async () => { kald += 1; await new Promise(r => setTimeout(r, 10)); return { data: [kald] } }
  const [a, b] = await Promise.all([delKald(klient, 'dag', start), delKald(klient, 'dag', start)])
  assert.equal(kald, 1)
  assert.equal(a, b)
})

test('et kald efter at det første er færdigt starter et nyt og læser friske data', async () => {
  const klient = {}
  let kald = 0
  const start = async () => ({ data: [++kald] })
  assert.deepEqual((await delKald(klient, 'dag', start)).data, [1])
  assert.deepEqual((await delKald(klient, 'dag', start)).data, [2])
})

test('andre nøgler og andre klienter deles aldrig, og et kald uden klient går direkte igennem', async () => {
  let kald = 0
  const start = async () => ++kald
  await Promise.all([delKald({}, 'x', start), delKald({}, 'x', start), delKald({ a: 1 }, 'y', start)])
  assert.equal(kald, 3)
  await Promise.all([delKald(null, 'x', start), delKald(null, 'x', start)])
  assert.equal(kald, 5)
})

test('et kald, der er ældre end vinduet, deles ikke, selvom det stadig er undervejs', async () => {
  const klient = {}
  let kald = 0
  let tid = 0
  const start = () => { kald += 1; return new Promise(r => setTimeout(r, 20)) }
  const a = delKald(klient, 'dag', start, { nu: () => tid })
  tid = 500
  const b = delKald(klient, 'dag', start, { nu: () => tid })
  await Promise.all([a, b])
  assert.equal(kald, 2)
})

test('en fejl i det delte kald rammer begge, og næste kald starter forfra', async () => {
  const klient = {}
  let kald = 0
  const start = async () => { kald += 1; if (kald === 1) throw new Error('net') ; return 'ok' }
  const res = await Promise.allSettled([delKald(klient, 'dag', start), delKald(klient, 'dag', start)])
  assert.deepEqual(res.map(r => r.status), ['rejected', 'rejected'])
  assert.equal(await delKald(klient, 'dag', start), 'ok')
})
