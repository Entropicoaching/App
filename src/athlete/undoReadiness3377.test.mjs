import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'

// Ordre 3222 (F19 i plan 3181): en rullende læsning af sæt-loggen, der startede før serveren
// bekræftede en rettelse, må ikke lægge den gamle række oven på den bekræftede. Kun syntetiske id'er.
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

// Ordre 3377: Fortryd af dagsformen, hvor sletningen kaster (netfejl), må ikke efterlade "gemmer" sat for evigt. Kun syntetiske id'er.
const ATLET = 'a3377aaa-3333-4333-8333-333333333333'

function laes(db) {
  const flag = []
  const faste = {
    role: 'athlete', session: { user: { id: 'u' } }, sessionRefs: { current: null },
    guardSession: () => db, guardWrite: () => db, mountedRef: { current: true }, isSessionCurrent: () => true,
    athlete: { id: ATLET }, setSavingReadiness: v => flag.push(v), setReadinessError: () => {},
  }
  return { flag, laes: lavLaesninger(new Proxy(faste, { get: (m, navn) => navn in m ? m[navn] : () => {} })) }
}
const sletter = udfald => ({ from: () => { const q = new Proxy({}, { get: (_, navn) => navn === 'then' ? (ok, nej) => udfald().then(ok, nej) : () => q }); return q } })

test('undoReadiness 3377: kastet sletning nulstiller gemmer-flaget og svarer false', async () => {
  const { flag, laes: l } = laes(sletter(() => Promise.reject(new TypeError('fetch failed'))))
  assert.equal(await l.saveReadiness.undo(), false)
  assert.deepEqual(flag, [true, false])
})

test('undoReadiness 3377: afvist sletning med fejl nulstiller også flaget', async () => {
  const { flag, laes: l } = laes(sletter(() => Promise.resolve({ error: { message: 'x' }, count: null })))
  assert.equal(await l.saveReadiness.undo(), false)
  assert.deepEqual(flag, [true, false])
})
