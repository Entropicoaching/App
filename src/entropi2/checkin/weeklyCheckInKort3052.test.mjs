// Ordre 3052 (Marc 6. dec.: "effektivisere hvordan atleten bruger appen"): med Send står højst én kort linje før
// første felt, kladdeteksten ligger i en lukket fold under knapperne, og "Dine svar er ikke gemt" vises kun efter
// en mislykket Send. Uden Send er kladde-tilstanden som før. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { createHost, descendants, memoryStorage, textContent } from './syntheticReact.mjs'
import { draftKey, emptyDraft, saveDraft } from './weeklyDraft.mjs'

register('./syntheticReactLoader.mjs', import.meta.url)
const { default: WeeklyCheckIn } = await import('./WeeklyCheckIn.mjs')
const scope = { enabled: true, athleteId: 'synthetic-athlete-3052', weekStart: '2026-12-07', showHeading: false }
const prefill = { draft: { sleep: '8', energy: '4' }, facts: ['Pas: 1 af 1 klaret', 'Dagsform: 3 dage logget, søvn 8 t i snit, energi 4/5'] }
const ord = text => text.split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length
const section = host => host.tree
const foerFoersteFelt = host => {
  const children = section(host).children.filter(n => n && typeof n === 'object')
  return children.slice(0, children.findIndex(n => n.type === 'form')).map(textContent).join(' ')
}
const change = (host, name, value) => {
  descendants(host.tree).find(node => node.props.name === name).props.onChange({ target: { value } })
  host.render()
}
const status = host => textContent(descendants(host.tree).find(n => n.props.role === 'status'))
const sendNow = async host => {
  await descendants(host.tree).find(node => node.type === 'form').props.onSubmit({ preventDefault() {} })
  host.render()
}

test('med Send: én linje med uge, pas og valgfrie felter, højst 25 ord før første felt', () => {
  const host = createHost(WeeklyCheckIn, { ...scope, storage: memoryStorage(), send: async () => ({ state: 'sent' }), prefill })
  const foer = foerFoersteFelt(host)
  assert.equal(foer.trim(), 'Uge fra man. 7. dec. · Pas: 1 af 1 klaret · alle felter er valgfrie')
  assert.ok(ord(foer) <= 25, `${ord(foer)} ord før første felt`)
  assert.doesNotMatch(foer, /delt enhed|kladde|Forslag vises kun/)
  // Kladdeteksten og de øvrige fakta ligger i den lukkede fold efter formen.
  const children = section(host).children
  const fold = children.find(n => n?.type === 'details')
  assert.ok(children.indexOf(fold) > children.findIndex(n => n?.type === 'form'))
  assert.notEqual(fold.props.open, true)
  assert.equal(textContent(fold.children[0]).trim(), 'Om kladden')
  assert.match(textContent(fold), /delt enhed/)
  assert.match(textContent(fold), /Dagsform: 3 dage logget/)
  assert.match(textContent(fold), /Forslag kommer fra din dagsform/)
})

test('med Send uden forslag: linjen om forslag vises ikke', () => {
  const host = createHost(WeeklyCheckIn, { ...scope, storage: memoryStorage(), send: async () => ({ state: 'sent' }) })
  assert.equal(foerFoersteFelt(host).trim(), 'Uge fra man. 7. dec. · alle felter er valgfrie')
  assert.doesNotMatch(textContent(host.tree), /Forslag vises kun|Forslag kommer/)
  // Med forslag fra sidste uges kladde står forklaringen i folden.
  const storage = memoryStorage()
  saveDraft(draftKey(scope.athleteId, '2026-11-30'), { ...emptyDraft(), sleep: '7' }, storage)
  const medForslag = createHost(WeeklyCheckIn, { ...scope, storage, send: async () => ({ state: 'sent' }) })
  assert.match(textContent(medForslag.tree.children.find(n => n?.type === 'details')), /Forslag vises kun, hvis sidste uges kladde findes/)
})

test('med Send: "ikke gemt" vises ikke efter udfyldning, kun efter mislykket Send', async () => {
  let svar = { state: 'error' }
  const host = createHost(WeeklyCheckIn, { ...scope, storage: memoryStorage(), send: async () => svar, prefill })
  change(host, 'pain', '1')
  assert.doesNotMatch(textContent(host.tree), /ikke gemt/)
  await sendNow(host)
  assert.match(status(host), /Ikke sendt endnu/)
  change(host, 'stress', '2')
  assert.match(status(host), /Dine svar er ikke gemt/)
  svar = { state: 'sent', sentAt: '2026-12-13T10:00:00Z' }
  await sendNow(host)
  assert.match(status(host), /Sendt til din coach/)
  change(host, 'stress', '3')
  assert.doesNotMatch(status(host), /ikke gemt/)
})

test('uden Send: kladde-tilstanden er uændret', () => {
  const host = createHost(WeeklyCheckIn, { ...scope, storage: memoryStorage() })
  const foer = foerFoersteFelt(host)
  assert.match(foer, /Ugen fra 07\.12\.2026\. Tænk på ugen som helhed\./)
  assert.match(foer, /Alle felter er valgfrie\. Svar gemmes kun som kladde på denne enhed, når du trykker Gem kladde\./)
  assert.match(foer, /Forslag vises kun, hvis sidste uges kladde findes på denne enhed\./)
  assert.equal(descendants(host.tree).some(n => n.type === 'details'), false)
  change(host, 'sleep', '7')
  assert.match(status(host), /Dine svar er ikke gemt\. De bliver kun her, mens formularen er åben\. Tryk Gem kladde/)
})
