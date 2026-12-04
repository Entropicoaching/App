import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { createHost, descendants, memoryStorage } from './syntheticReact.mjs'

register('./syntheticReactLoader.mjs', import.meta.url)
const { default: WeeklyCheckIn } = await import('./WeeklyCheckIn.mjs')
const scope = { enabled: true, athleteId: 'synthetic-athlete-a', weekStart: '2026-11-02' }
const submit = host => {
  descendants(host.tree).find(node => node.type === 'form').props.onSubmit({ preventDefault() {} })
  host.render()
}
const change = (host, name, value) => {
  descendants(host.tree).find(node => node.props.name === name).props.onChange({ target: { value } })
  host.render()
}

test('ordre 2911: onSaved kaldes én gang, når kladden er gemt', () => {
  let kald = 0
  const host = createHost(WeeklyCheckIn, { ...scope, storage: memoryStorage(), onSaved: () => { kald++ } })
  change(host, 'sleep', '7')
  submit(host)
  assert.equal(kald, 1)
})

test('ordre 2911: onSaved kaldes ikke ved ugyldigt felt eller når lageret fejler', () => {
  let kald = 0
  const onSaved = () => { kald++ }
  const ugyldig = createHost(WeeklyCheckIn, { ...scope, storage: memoryStorage(), onSaved })
  change(ugyldig, 'sleep', '99')
  submit(ugyldig)
  assert.equal(kald, 0)
  const lager = memoryStorage()
  lager.setItem = () => { throw new Error('fuldt') }
  const fejl = createHost(WeeklyCheckIn, { ...scope, storage: lager, onSaved })
  change(fejl, 'sleep', '7')
  submit(fejl)
  assert.equal(kald, 0)
})

test('ordre 2911: uden onSaved virker Gem kladde som før', () => {
  const host = createHost(WeeklyCheckIn, { ...scope, storage: memoryStorage() })
  change(host, 'sleep', '7')
  assert.doesNotThrow(() => submit(host))
})
