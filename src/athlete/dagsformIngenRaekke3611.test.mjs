import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'

// Ordre 3611 (3578 F2): slettes dagens række mellem opslag og update, må Dagsform ikke vise gemt uden en skrivning.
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
const { today } = await import('../athleteShared.js')

const ATLET = { id: '33333333-3333-4333-8333-333333333333' }

// Opslaget finder rækken; update rammer ingen række (tom liste) eller en række; insert kan give fejl.
function db({ opdaterRammer, insertFejl = null }) {
  const writes = []
  return { writes, from() {
    const call = { method: 'GET' }
    const chain = {
      select() { return chain },
      insert(row) { call.method = 'POST'; call.row = { ...row }; return chain },
      update(patch) { call.method = 'PATCH'; call.patch = { ...patch }; return chain },
      eq() { return chain },
      limit() { return chain },
      then(resolve, reject) {
        let svar
        if (call.method === 'GET') svar = { data: [{ id: 'raekke-i-dag' }], error: null }
        else { writes.push(call); svar = call.method === 'PATCH' ? { data: opdaterRammer ? [{ id: 'raekke-i-dag' }] : [], error: null } : { data: null, error: insertFejl } }
        return Promise.resolve(svar).then(resolve, reject)
      },
    }
    return chain
  } }
}

function byg(d) {
  const s = { log: [], fejl: [] }
  const { saveReadiness } = lavLaesninger({ athlete: ATLET, readinessInput: { kort: true, sleep: '7', energy: '4' }, guardWrite: () => d,
    setSavingReadiness() {}, setReadinessError: v => s.fejl.push(v), setReadinessLog: v => s.log.push(v) })
  return { saveReadiness, ...s }
}

test('update rammer ingen række: dagen gemmes som ny række', async () => {
  const d = db({ opdaterRammer: false })
  const r = byg(d)
  await r.saveReadiness()
  assert.deepEqual(d.writes.map(w => w.method), ['PATCH', 'POST'])
  assert.equal(d.writes[1].row.logged_date, today())
  assert.equal(r.log.length, 1)
})

test('update rammer ingen række og insert fejler: dansk besked og aldrig gemt', async () => {
  const d = db({ opdaterRammer: false, insertFejl: { message: 'x' } })
  const r = byg(d)
  await r.saveReadiness()
  assert.equal(r.log.length, 0)
  assert.match(r.fejl.at(-1), /Kunne ikke gemme/)
})

test('update rammer rækken: ingen ekstra insert', async () => {
  const d = db({ opdaterRammer: true })
  const r = byg(d)
  await r.saveReadiness()
  assert.deepEqual(d.writes.map(w => w.method), ['PATCH'])
  assert.equal(r.log.length, 1)
})
