import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import assert from 'node:assert/strict'

const src = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8')

function load(cachesImpl) {
  const handlers = {}
  const self = { addEventListener: (t, f) => { handlers[t] = f }, skipWaiting() { self.skipped = true }, location: { origin: 'https://x.test' } }
  vm.runInNewContext(src, { self, URL, Response, Request: class { constructor(url) { this.url = url } }, caches: cachesImpl, fetch: async () => new Response('x') })
  return { self, handlers }
}
async function runInstall(cachesImpl) {
  const { self, handlers } = load(cachesImpl)
  let p
  handlers.install({ waitUntil: x => { p = x } })
  await p
  return self
}

// install cacher "/" i skal-cachen
const added = []
const opened = []
const self1 = await runInstall({ open: async n => { opened.push(n); return { add: async r => { added.push(r.url ?? r) }, match: async () => new Response('<script src="/assets/a-1.js"></script><link href="/assets/b-2.css">') } } })
assert.deepEqual(opened, ['entropi-app-shell-v1', 'entropi-assets-v1'])
assert.deepEqual(added, ['/', '/assets/a-1.js', '/assets/b-2.css'])
assert.equal(self1.skipped, true)

// en fejlet hentning vælter ikke install
const self2 = await runInstall({ open: async () => ({ add: async () => { throw new Error('offline') } }) })
assert.equal(self2.skipped, true)
const self3 = await runInstall({ open: async () => { throw new Error('quota') } })
assert.equal(self3.skipped, true)
console.log('swPrecache3961 OK')

// hashede filer matches uden Vary (serveren kan sende Vary: Origin, modulhentning sender Origin)
assert.match(src, /cache\.match\(request, \{ ignoreSearch: true, ignoreVary: true \}\)/)
console.log('ignoreVary OK')
