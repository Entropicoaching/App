// 4090: genindlæsning uden net viser appen. sw.js skal gemme forsiden og have navigationsfallback.
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import assert from 'node:assert/strict'

const src = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8')

function load(cachesImpl, fetchImpl) {
  const handlers = {}
  const self = { addEventListener: (t, f) => { handlers[t] = f }, skipWaiting() {}, location: { origin: 'https://x.test' } }
  vm.runInNewContext(src, { self, URL, Response, Request: class { constructor(url) { this.url = url } }, caches: cachesImpl, fetch: fetchImpl })
  return handlers
}

// install gemmer forsiden og de hashede filer den peger på
const added = []
const installCaches = { open: async () => ({ add: async r => { added.push(r.url ?? r) }, match: async () => new Response('<script src="/assets/i-1.js"></script>') }) }
const h1 = load(installCaches, async () => new Response('x'))
let p
h1.install({ waitUntil: x => { p = x } })
await p
assert.ok(added.includes('/'), 'index gemmes ved install')
assert.ok(added.includes('/assets/i-1.js'), 'byggets aktiver gemmes ved install')

// navigation uden net: gemt side for samme adresse, ellers forsiden (også med ?parametre)
const shell = new Response('FORSIDE')
const cachesOff = { match: async (req, opts) => (opts && opts.ignoreSearch && req === '/') ? shell : undefined }
const h2 = load(cachesOff, async () => { throw new TypeError('offline') })
let out
h2.fetch({ request: { method: 'GET', mode: 'navigate', url: 'https://x.test/?a=1' }, respondWith: x => { out = x }, waitUntil() {} })
assert.equal(await out, shell, 'navigationsfallback giver forsiden uden net')

// .html-sider (VideoCoach) falder ikke tilbage til forsiden
let thrown = false
h2.fetch({ request: { method: 'GET', mode: 'navigate', url: 'https://x.test/videocoach.html' }, respondWith: x => { out = x }, waitUntil() {} })
try { await out } catch { thrown = true }
assert.ok(thrown, 'html-sider får ikke app-forsiden')
console.log('swOffline4090 OK')
