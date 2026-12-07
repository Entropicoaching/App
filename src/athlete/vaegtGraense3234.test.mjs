// Ordre 3234 (fund F27): en tastefejl som 850 kg gemmes ikke; markTrackRead taber ikke fejl uden spor.
import test from 'node:test'
import assert from 'node:assert/strict'
import { contactModules } from './contactHarness.mjs'
import { setBackend, setWriteGuard } from './contactFakes.mjs'
import { vaegtVurdering, sidsteVaegt, vaegtIGraense } from '../vaegtGraense.mjs'
import { weightValueTilSkrivning } from '../entropi2/tracking/hurtig/model.mjs'

function backend({ messagesError = null } = {}) {
  const writes = []
  return { writes, from(table) {
    const call = { table, method: 'GET', filters: [] }
    const chain = {
      insert(row) { call.method = 'POST'; call.row = row; return chain },
      update(patch) { call.method = 'PATCH'; call.patch = patch; return chain },
      select() { return chain }, eq() { return chain }, is() { return chain }, order() { return chain }, limit() { return chain },
      then(resolve) {
        if (call.method !== 'GET') writes.push(call)
        return resolve({ data: call.method === 'GET' ? [] : null, error: table === 'messages' ? messagesError : null })
      },
    }
    return chain
  } }
}

async function byg(weightInput, opts) {
  const b = backend(opts)
  setBackend(b, async fn => { await fn(); return { data: [], ok: true } })
  setWriteGuard(async run => { const { error } = await run(); return !error })
  const inputs = [], flash = [], messages = []
  const { lavBeskederOgVaegt } = await contactModules()
  const fabrik = lavBeskederOgVaegt({ athlete: { id: 'syn-atlet' }, weightInput, weightLogs: [],
    setSavingWeight() {}, setWeightInput: v => inputs.push(v), setWeightLogs() {}, setWeightStatus() {}, setMessages: m => messages.push(m),
    setUnreadMsgCount() {}, weightReadRef: { current: 0 }, onReadError: () => () => {}, showFlash: (...x) => flash.push(x),
    sharedVideoAnalyses: [], setSharedVideoAnalyses() {} })
  return { ...fabrik, b, inputs, flash, messages }
}

test('ordre 3234: 850 kg og 29.9 kg gemmes ikke, feltet røres ikke og atleten får "Tjek tallet"', async () => {
  for (const tal of ['850', '29.9', '250.1']) {
    const { logWeight, b, inputs, flash } = await byg(tal)
    try {
      await logWeight()
      assert.equal(b.writes.length, 0, `${tal} må ikke skrives`)
      assert.deepEqual(inputs, [], 'feltet beholder værdien')
      assert.match(flash[0][0], /^Tjek tallet/)
    } finally { setBackend(null); setWriteGuard(null) }
  }
})

test('ordre 3234: 30 og 250 kg er stadig gyldige', async () => {
  for (const tal of ['30', '250']) {
    const { logWeight, b } = await byg(tal)
    try { await logWeight(); assert.equal(b.writes.length, 1) } finally { setBackend(null); setWriteGuard(null) }
  }
})

test('ordre 3234: markTrackRead med fejl kaster ikke, viser ingen tekst og henter ikke igen', async () => {
  const { markTrackRead, flash, b, messages } = await byg('', { messagesError: { message: 'rå PostgREST-fejl 42501' } })
  try {
    await markTrackRead('program')
    assert.equal(b.writes.length, 1)
    assert.deepEqual(flash, [], 'ingen rå fejltekst til atleten')
    assert.deepEqual(messages, [], 'ingen genhentning efter en fejlet markering')
  } finally { setBackend(null); setWriteGuard(null) }
})

test('ordre 3234: vurdering, seneste vejning og hurtiglogget bruger samme grænse', () => {
  assert.equal(vaegtVurdering(850), 'tjek')
  assert.equal(vaegtVurdering(82.5, 82), 'ok')
  assert.equal(vaegtVurdering(85, 82), 'ok', 'præcis 3 kg spørger ikke')
  assert.equal(vaegtVurdering(85.1, 82), 'spoerg')
  assert.equal(vaegtVurdering(82, null), 'ok')
  assert.equal(vaegtIGraense(30) && vaegtIGraense(250) && !vaegtIGraense(29.9) && !vaegtIGraense(250.1), true)
  assert.equal(sidsteVaegt([{ logged_at: '2026-10-26', weight: 80 }, { logged_at: '2026-10-25', weight: 79 }, { logged_at: '2026-10-27', weight: 90 }], '2026-10-27'), 80)
  assert.throws(() => weightValueTilSkrivning('850'), /Tjek tallet/)
  assert.equal(weightValueTilSkrivning('82,5'), 82.5)
})
