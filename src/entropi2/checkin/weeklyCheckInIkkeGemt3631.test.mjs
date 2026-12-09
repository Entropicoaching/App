// Ordre 3631 (3606 F2): kan kladden ikke gemmes på enheden (fuldt eller låst lager), og Send fejler, må formen
// ikke sige "gemt på denne enhed"; svarene står kun i formen og skal blive der. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { createHost, descendants, memoryStorage, textContent } from './syntheticReact.mjs'

register('./syntheticReactLoader.mjs', import.meta.url)
const { default: WeeklyCheckIn } = await import('./WeeklyCheckIn.mjs')
const scope = { enabled: true, athleteId: 'synthetic-athlete-3631', weekStart: '2026-12-07', showHeading: false }
const fuldtLager = () => ({ getItem: () => null, setItem() { throw new Error('QuotaExceededError') }, removeItem() {} })
const change = (host, name, value) => {
  descendants(host.tree).find(node => node.props.name === name).props.onChange({ target: { value } })
  host.render()
}
const status = host => textContent(descendants(host.tree).find(n => n.props.role === 'status'))
const felt = (host, name) => descendants(host.tree).find(node => node.props.name === name).props.value
const sendNow = async host => {
  await descendants(host.tree).find(node => node.type === 'form').props.onSubmit({ preventDefault() {} })
  host.render()
}

test('lager fejler og Send fejler: ingen "gemt", én besked om at svarene ikke er gemt, felterne står', async () => {
  const host = createHost(WeeklyCheckIn, { ...scope, storage: fuldtLager(), send: async () => ({ state: 'error' }) })
  change(host, 'energy', '3')
  change(host, 'comment', 'Syntetisk kommentar')
  await sendNow(host)
  const tekst = status(host)
  assert.doesNotMatch(tekst, /gemt på denne enhed|prøves igen/)
  assert.match(tekst, /Ikke sendt, og dine svar kunne ikke gemmes på denne enhed/)
  assert.equal(felt(host, 'energy'), '3')
  assert.equal(felt(host, 'comment'), 'Syntetisk kommentar')
})

test('Send kaster og lageret fejler: samme besked', async () => {
  const host = createHost(WeeklyCheckIn, { ...scope, storage: fuldtLager(), send: async () => { throw new Error('net') } })
  change(host, 'sleep', '7')
  await sendNow(host)
  assert.match(status(host), /kunne ikke gemmes på denne enhed/)
  assert.equal(felt(host, 'sleep'), '7')
})

test('lageret virker og Send fejler: teksten om gemt kladde står som før', async () => {
  const host = createHost(WeeklyCheckIn, { ...scope, storage: memoryStorage(), send: async () => ({ state: 'error' }) })
  change(host, 'energy', '4')
  await sendNow(host)
  assert.match(status(host), /Dine svar er gemt på denne enhed, og Send prøves igen/)
})
