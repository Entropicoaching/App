import { useTestRelease } from '../trin1TestProfile.mjs'
// Ordre 3390 (fund 3 i 3370): tomt eller ugyldigt tal i kost og vægt blev afvist uden besked. Nu vises
// "Skriv et gyldigt tal", intet går til serveren, og gyldige tal gemmes som før. Kun syntetiske data.
// eslint-disable-next-line react-hooks/rules-of-hooks
useTestRelease(0)
await import('../udgivelseTrin.mjs')
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
register('./kostRev8.loader.mjs', import.meta.url)
const { lavKostHandlinger } = await import('./kostHandlinger.js')
const { reset, state } = await import('./kostRev8.fake.mjs')
const { contactModules } = await import('./contactHarness.mjs')
const { setBackend, setWriteGuard } = await import('./contactFakes.mjs')

const BESKED = 'Skriv et gyldigt tal'
function setup(extra = {}) {
  const seen = { flash: [] }
  const context = {
    athlete: { id: 'syntetisk', kcal_target: 2000, protein_target: 100 },
    logs: [], historicalMealLogs: [], weightLogs: [], customFoods: [], kostDate: '2026-10-25',
    templateNameInput: '', onReadError: () => () => {},
    setSearchQuery() {}, setSelectedFood() {}, setSearchResults() {}, setLogs() {}, setEditingLogId() {},
    setCustomFoods() {}, setShowCreateFood() {}, setCreateFood() {}, setAmount() {}, setUnitIdx() {},
    showFlash: (...x) => seen.flash.push(x), shareFood: false,
    selectedFood: { name: 'Syntetisk havregryn', kcal100: 370, protein100: 13, carb100: 60, fat100: 7 },
    amount: '100', unitIdx: 0,
    createFood: { name: 'Syntetisk havregryn', kcal100: '370', protein100: '13', carb100: '60', fat100: '7', unit_label: '', unit_grams: '' },
    editGrams: '150', editMacros: { kcal: '300', protein: '20', carb: '30', fat: '10' },
    ...extra,
  }
  return { seen, f: lavKostHandlinger(context) }
}
const afvist = (seen) => { assert.equal(state.inserts.length, 0); assert.equal(state.updates?.length ?? 0, 0); assert.deepEqual(seen.flash.at(-1), [BESKED, 'error']) }
const logRaekke = { id: 5, meal: 'Havregryn · 100 g', kcal: 370, protein: 13, carb: 60, fat: 7 }

test('3390: tomt og ugyldigt mængdefelt ved tilføj fra søgning giver besked og intet serverkald', async () => {
  for (const amount of ['', 'abc', '-5']) {
    reset(); const { f, seen } = setup({ amount })
    await f.addFromSearch()
    afvist(seen)
  }
})

test('3390: gyldigt mængdefelt gemmes som før uden beskeden', async () => {
  reset(); const { f, seen } = setup({ amount: '100' })
  await f.addFromSearch()
  assert.equal(state.inserts.length, 1)
  assert.ok(!seen.flash.some(x => x[0] === BESKED))
})

test('3390: egen fødevare med ugyldigt næringstal eller ugyldig enhed giver besked og intet serverkald', async () => {
  for (const patch of [{ kcal100: 'abc' }, { unit_grams: 'xx' }, { unit_grams: '-3' }]) {
    reset(); const { f, seen } = setup({ createFood: { name: 'Syntetisk', kcal100: '370', protein100: '13', carb100: '60', fat100: '7', unit_label: '', unit_grams: '', ...patch } })
    await f.saveCustomFood()
    afvist(seen)
  }
})

test('3390: redigering af logrække med tomme gram eller ugyldige makroer giver besked og intet serverkald', async () => {
  reset(); let r = setup({ editGrams: '' })
  await r.f.saveEditLog(logRaekke); afvist(r.seen)
  reset(); r = setup({ editGrams: '0' })
  await r.f.saveEditLog(logRaekke); afvist(r.seen)
  reset(); r = setup({ editMacros: { kcal: 'abc', protein: '1', carb: '1', fat: '1' } })
  await r.f.saveEditLog({ id: 6, meal: 'Grød', kcal: 1, protein: 1, carb: 1, fat: 1 }); afvist(r.seen)
})

function vaegtBackend() {
  const writes = []
  return { writes, from(table) {
    const call = { table, method: 'GET' }
    const chain = {
      insert(row) { call.method = 'POST'; call.row = row; return chain },
      update() { call.method = 'PATCH'; return chain },
      select() { return chain }, eq() { return chain }, is() { return chain }, order() { return chain }, limit() { return chain },
      then(resolve) { if (call.method !== 'GET') writes.push(call); return resolve({ data: call.method === 'GET' ? [] : null, error: null }) },
    }
    return chain
  } }
}
async function vaegt(weightInput) {
  const b = vaegtBackend(); const flash = []
  setBackend(b, async fn => { await fn(); return { data: [], ok: true } })
  setWriteGuard(async run => { const { error } = await run(); return !error })
  const { lavBeskederOgVaegt } = await contactModules()
  const { logWeight } = lavBeskederOgVaegt({ athlete: { id: 'syn-atlet' }, weightInput, weightLogs: [],
    setSavingWeight() {}, setWeightInput() {}, setWeightLogs() {}, setWeightStatus() {}, setMessages() {},
    setUnreadMsgCount() {}, weightReadRef: { current: 0 }, onReadError: () => () => {}, showFlash: (...x) => flash.push(x),
    sharedVideoAnalyses: [], setSharedVideoAnalyses() {} })
  return { logWeight, b, flash }
}

test('3390: tom eller ugyldig vægt giver besked og intet serverkald; gyldig vægt gemmes', async () => {
  // contactFakes stubber parseInputNumber som Number, så bogstaver dækkes af kost-prøverne ovenfor
  for (const tal of ['', '-3', '0']) {
    const { logWeight, b, flash } = await vaegt(tal)
    try { await logWeight(); assert.equal(b.writes.length, 0, `"${tal}"`); assert.deepEqual(flash.at(-1), [BESKED, 'error']) } finally { setBackend(null); setWriteGuard(null) }
  }
  const { logWeight, b, flash } = await vaegt('82.5')
  try { await logWeight(); assert.equal(b.writes.length, 1); assert.ok(!flash.some(x => x[0] === BESKED)) } finally { setBackend(null); setWriteGuard(null) }
})
