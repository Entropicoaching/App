// Ordre 4262: log ud tømmer ikonets tal og de viste notifikationer. Syntetiske telefoner, ingen nøgler, intet net.
import test from 'node:test'
import assert from 'node:assert/strict'
import { rydVedLogUd } from './logUdRyd.mjs'

function telefon({ medSw = true, kaster = false } = {}) {
  const log = []
  const registration = { getNotifications: async ({ tag }) => { if (kaster) throw new Error('sw nede'); return [{ close: () => log.push(`luk ${tag}`) }, { close: () => log.push(`luk ${tag}`) }] } }
  const navigator = { clearAppBadge: async () => { log.push('ikon ryddet') }, setAppBadge: async () => { log.push('ikon sat') } }
  if (medSw) navigator.serviceWorker = { ready: Promise.resolve(registration) }
  return { log, env: { navigator } }
}

test('4262 log ud: coachens og atletens notifikationer lukkes og ikonets tal ryddes', async () => {
  const p = telefon()
  assert.equal(await rydVedLogUd(p.env), 4)
  assert.deepEqual(p.log, ['luk coach-nyt', 'luk coach-nyt', 'luk coach-svar', 'luk coach-svar', 'ikon ryddet'])
})

test('4262 log ud: uden service worker ryddes ikonet alligevel; fejler notifikationerne, ryddes ikonet også', async () => {
  const uden = telefon({ medSw: false })
  assert.equal(await rydVedLogUd(uden.env), 0)
  assert.deepEqual(uden.log, ['ikon ryddet'])
  const fejl = telefon({ kaster: true })
  assert.equal(await rydVedLogUd(fejl.env), 0)
  assert.deepEqual(fejl.log, ['ikon ryddet'])
  assert.equal(await rydVedLogUd({}), 0)
})
