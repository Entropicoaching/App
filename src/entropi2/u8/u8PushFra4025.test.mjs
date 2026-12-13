import test from 'node:test'
import assert from 'node:assert/strict'
import { u8Enabled } from './flag.mjs'
import { readPushSetup } from './pushData.mjs'

// 4025: u8-push kaldes kun, når push-flaget er slået eksplicit til. Kun syntetiske data.
const fakeClient = calls => ({
  from: () => ({ select: () => ({ limit: async () => ({ data: [], error: null }) }) }),
  functions: { invoke: async name => { calls.push(name); return { data: { publicKey: null }, error: null } } },
})

// Atletforsiden kalder readPushSetup kun bag u8Enabled('push', props.u8Push); kortet monteres ikke ellers.
async function openHome(u8Push, calls) {
  if (u8Enabled('push', u8Push)) await readPushSetup({ client: fakeClient(calls) })
}

test('4025: uden eksplicit flag kaldes functions.invoke ikke', async () => {
  const calls = []
  await openHome(undefined, calls)
  await openHome(false, calls)
  assert.deepEqual(calls, [])
})

test('4025: med flaget til kaldes u8-push som før', async () => {
  const calls = []
  await openHome(true, calls)
  assert.deepEqual(calls, ['u8-push'])
})
