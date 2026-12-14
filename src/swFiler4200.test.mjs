// 4200: uden net var Program og Kost hvide, fordi fanernes chunks ikke lå i service workerens cache.
// Bygget skriver alle hashede filer ind i sw.js; install gemmer dem (uden at hente gemte filer igen),
// en ny udgave rydder den gamle udgaves filer, og trim smider aldrig byggets egne filer ud.
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import assert from 'node:assert/strict'
import { byggetsFiler, indsaetFiler, PLADSHOLDER } from '../scripts/vite-sw-filer.mjs'

const kilde = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8')
assert.ok(kilde.includes(PLADSHOLDER), 'sw.js har pladsholderen til byggets filer')

const bundle = {
  a: { fileName: 'assets/index-a1.js' },
  b: { fileName: 'assets/ProgramTab-b2.js' },
  c: { fileName: 'assets/Entropi2Kost-c3.js' },
  d: { fileName: 'assets/index-d4.css' },
  e: { fileName: 'assets/index-a1.js.map' },
  f: { fileName: 'version.json' },
}
const filer = byggetsFiler(bundle)
assert.deepEqual(filer, ['/assets/Entropi2Kost-c3.js', '/assets/ProgramTab-b2.js', '/assets/index-a1.js', '/assets/index-d4.css'])
const sw = indsaetFiler(kilde, filer, 'B1')
assert.ok(sw.includes('"/assets/ProgramTab-b2.js"') && sw.includes('bygget B1'), 'listen og byggets id står i sw.js')
assert.notEqual(indsaetFiler(kilde, filer, 'B2'), sw, 'ny udgave giver ny sw.js, så browseren henter den')
assert.throws(() => indsaetFiler('// ingen pladsholder', filer, 'x'), /pladsholderen/)

// En lille cache i hukommelsen pr. navn.
function lavCaches(start = {}) {
  const lagre = {}
  const lager = navn => {
    lagre[navn] ??= new Map(Object.entries(start[navn] ?? {}))
    const m = lagre[navn]
    const sti = r => new URL(typeof r === 'string' ? r : r.url, 'https://x.test').pathname
    return {
      add: async r => { m.set(sti(r), `hentet ${sti(r)}`); hentet.push(sti(r)) },
      put: async (r, v) => { m.set(sti(r), v) },
      match: async r => m.has(sti(r)) ? new Response(String(m.get(sti(r)))) : undefined,
      keys: async () => [...m.keys()].map(p => ({ url: `https://x.test${p}` })),
      delete: async r => m.delete(sti(r)),
    }
  }
  const hentet = []
  return { caches: { open: async n => lager(n), match: async () => undefined }, lagre, hentet }
}

function load(src, caches) {
  const handlers = {}
  const self = { addEventListener: (t, f) => { handlers[t] = f }, skipWaiting() {}, clients: { claim: async () => {} }, location: { origin: 'https://x.test' } }
  vm.runInNewContext(src, { self, URL, Response, Request: class { constructor(url) { this.url = url } }, caches, fetch: async () => new Response('x') })
  return handlers
}
const vent = async (h, type, extra = {}) => { let p; h[type]({ waitUntil: x => { p = x }, ...extra }); await p }

// install gemmer også fanernes chunks; en fil der allerede ligger i cachen hentes ikke igen
const c1 = lavCaches({ 'entropi-assets-v1': { '/assets/index-a1.js': 'gemt' } })
const h1 = load(sw, c1.caches)
await vent(h1, 'install')
const gemt = [...c1.lagre['entropi-assets-v1'].keys()].sort()
assert.deepEqual(gemt, filer, 'alle byggets filer ligger i cachen efter install')
assert.ok(c1.hentet.includes('/assets/ProgramTab-b2.js') && c1.hentet.includes('/assets/Entropi2Kost-c3.js'), 'Program og Kost hentes ved install')
assert.ok(!c1.hentet.includes('/assets/index-a1.js'), 'en gemt fil hentes ikke igen')

// activate i en ny udgave rydder den gamle udgaves filer
const c2 = lavCaches({ 'entropi-assets-v1': { '/assets/ProgramTab-gammel.js': 'x', '/assets/index-a1.js': 'x' } })
await vent(load(sw, c2.caches), 'activate')
assert.deepEqual([...c2.lagre['entropi-assets-v1'].keys()], ['/assets/index-a1.js'], 'kun den nye udgaves filer bliver')

// uden liste (dev, node) rører activate intet
const c3 = lavCaches({ 'entropi-assets-v1': { '/assets/hvad-som-helst.js': 'x' } })
await vent(load(kilde, c3.caches), 'activate')
assert.equal(c3.lagre['entropi-assets-v1']?.size ?? 1, 1, 'i dev ryddes intet')
console.log('swFiler4200 OK')
