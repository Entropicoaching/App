// Ordre 3401: retter atleten et felt, mens Send venter på svar, må skærmen ikke sige, at alt er sendt.
// Det sendte er den gamle værdi; den nye er hverken sendt eller gemt. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { createHost, descendants, memoryStorage, textContent } from './syntheticReact.mjs'

register('./syntheticReactLoader.mjs', import.meta.url)
const { default: WeeklyCheckIn } = await import('./WeeklyCheckIn.mjs')
const scope = { enabled: true, athleteId: 'synthetic-athlete-3401', weekStart: '2026-12-07', showHeading: false }
const change = (host, name, value) => {
  descendants(host.tree).find(node => node.props.name === name).props.onChange({ target: { value } })
  host.render()
}
const status = host => textContent(descendants(host.tree).find(n => n.props.role === 'status'))
const venter = () => { let resolve; const promise = new Promise(r => { resolve = r }); return { promise, resolve } }

test('ret under Send: sendt-beskeden siger, at ændringen ikke er sendt', async () => {
  const svar = venter()
  const sendt = []
  const host = createHost(WeeklyCheckIn, { ...scope, storage: memoryStorage(), send: draft => { sendt.push(draft.sleep); return svar.promise } })
  change(host, 'sleep', '7')
  const afsendelse = descendants(host.tree).find(node => node.type === 'form').props.onSubmit({ preventDefault() {} })
  host.render()
  assert.match(status(host), /Sender til din coach/)
  change(host, 'sleep', '4')
  svar.resolve({ state: 'sent', sentAt: '2026-12-08T10:00:00Z' })
  await afsendelse
  host.render()
  assert.deepEqual(sendt, ['7'])
  assert.equal(descendants(host.tree).find(node => node.props.name === 'sleep').props.value, '4')
  assert.match(status(host), /Sendt til din coach/)
  assert.match(status(host), /Din seneste ændring er ikke sendt/)
})

test('ret under mislykket Send: siger ikke, at svarene er gemt', async () => {
  const svar = venter()
  const host = createHost(WeeklyCheckIn, { ...scope, storage: memoryStorage(), send: () => svar.promise })
  change(host, 'sleep', '7')
  const afsendelse = descendants(host.tree).find(node => node.type === 'form').props.onSubmit({ preventDefault() {} })
  host.render()
  change(host, 'sleep', '4')
  svar.resolve({ state: 'error' })
  await afsendelse
  host.render()
  assert.doesNotMatch(status(host), /Dine svar er gemt/)
  assert.match(status(host), /Dine svar er ikke gemt/)
})

test('uden ændring under Send: som før', async () => {
  const host = createHost(WeeklyCheckIn, { ...scope, storage: memoryStorage(), send: async () => ({ state: 'sent', sentAt: '2026-12-08T10:00:00Z' }) })
  change(host, 'sleep', '7')
  await descendants(host.tree).find(node => node.type === 'form').props.onSubmit({ preventDefault() {} })
  host.render()
  assert.match(status(host), /Sendt til din coach .* Kladden ligger stadig på denne enhed/)
  assert.doesNotMatch(status(host), /ikke sendt/)
})
