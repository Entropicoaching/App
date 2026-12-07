// Ordre 3105 (Marc 6. dec.): ugens check-in under Mere foreslår søvn fra ugens dagsform, når ugens kladde er tom.
// Kun forslag: atleten kan rette, kladde vinder over dagsform, og uden dagsform er feltet som før.
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { createHost, descendants, memoryStorage, textContent } from '../checkin/syntheticReact.mjs'
import { draftKey, emptyDraft, saveDraft } from '../checkin/weeklyDraft.mjs'
register('./checkinSoevn3105Loader.mjs', import.meta.url)
const { default: HomeCheckIn } = await import('./HomeCheckIn.mjs')

const ATLET = 'synthetic-a', MANDAG = '2026-11-02'
const find = (host, fn) => descendants(host.tree).find(fn)
const felt = (host, name) => find(host, n => n?.props?.name === name)
const settle = async host => { for (let i = 0; i < 6; i++) { await new Promise(r => setTimeout(r, 0)); host.render() } }
const aabn = host => { host.tree.props.onToggle({ currentTarget: { open: true } }); host.render() }
function laeser(result) {
  const kald = []
  const read = async args => { kald.push(args); return typeof result === 'function' ? result() : result }
  return { kald, read }
}
const props = (storage, read) => ({ enabled: true, athleteId: ATLET, now: new Date('2026-11-04T12:00:00Z'),
  sendEnabled: true, storage, readHomeReadiness: read })
const uge = { status: 'ready', readinessRows: [
  { logged_date: '2026-10-31', sleep_hours: 4, energy: 2, stress: 5 },
  { logged_date: '2026-11-02', sleep_hours: 7, energy: 4, stress: 2 },
  { logged_date: '2026-11-03', sleep_hours: 8, energy: 4, stress: 2 },
] }

test('med dagsform: søvn står som ugens snit, mærket fra din dagsform; læses først, når kortet åbnes', async () => {
  const { kald, read } = laeser(uge)
  const host = createHost(HomeCheckIn, props(memoryStorage(), read))
  await settle(host)
  assert.equal(kald.length, 0)
  aabn(host)
  await settle(host)
  assert.deepEqual(kald.map(k => [k.athleteId, k.today]), [[ATLET, '2026-11-04']])
  assert.equal(felt(host, 'sleep').props.value, '7.5')
  assert.match(textContent(host.tree), /Forslag fra din dagsform/)
  // Kun søvn foreslås her; resten svarer atleten selv på.
  assert.deepEqual(['energy', 'stress', 'pain', 'comment'].map(n => felt(host, n).props.value), ['', '', '', ''])
  // Atleten kan rette forslaget, og det bliver ikke skrevet over igen.
  felt(host, 'sleep').props.onChange({ target: { value: '6' } })
  await settle(host)
  assert.equal(felt(host, 'sleep').props.value, '6')
  assert.equal(kald.length, 1)
})

test('uden dagsform: søvnfeltet er tomt som i dag', async () => {
  for (const svar of [{ status: 'ready', readinessRows: [] }, { status: 'error' }, () => { throw Error('nede') }]) {
    const { read } = laeser(svar)
    const host = createHost(HomeCheckIn, props(memoryStorage(), read))
    aabn(host)
    await settle(host)
    assert.equal(felt(host, 'sleep').props.value, '')
    assert.doesNotMatch(textContent(host.tree), /dagsform/)
  }
})

test('med ugens kladde: kladden vinder over dagsformen', async () => {
  const storage = memoryStorage()
  assert.equal(saveDraft(draftKey(ATLET, MANDAG), { ...emptyDraft(), sleep: '6', energy: '3' }, storage), true)
  const { read } = laeser(uge)
  const host = createHost(HomeCheckIn, props(storage, read))
  aabn(host)
  await settle(host)
  assert.equal(felt(host, 'sleep').props.value, '6')
  assert.doesNotMatch(textContent(host.tree), /dagsform/)
})
