import test from 'node:test'
import assert from 'node:assert/strict'
import { coachWeekModel, coachHomeModel, openCoachRow } from './coachModel.mjs'
import { laesKostKlienter } from './kostKlienter.mjs'
import { kostugeHul, laesKostHul } from '../kostplan/atlet/nyKostuge.mjs'
import { fixture, day as fixtureDay } from './radar/fixtures.mjs'

// Ordre 4357 (Marc 12. dec.: coach- og feedbacksiden udvikles): atleten ser "Ny kostuge er på vej fra Marc" (4354), når den
// sendte kostuge er slut. Coachen ser det nu selv i Mangler ny uge, med samme regel (kostugeHul). Kun syntetiske atleter.
const MANDAG = '2026-12-21'
const dage = (fra, n = 7) => Array.from({ length: n }, (_, i) => new Date(Date.parse(`${fra}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10))
const uge = (id, start, nr) => ({ id, exercise_count: 4, start_date: start, week_number: nr })
const a = (id, felter = {}) => ({ id, name: `Syntetisk ${id}`, status: 'active', ...felter })
const kost = fra => ({ kostPakke: true, kostSendtTil: dage(fra).at(-1), kostGodkendte: dage(fra) })

test('kostugeHul er 4354-reglen: hel uge slut, intet kommende, højst 14 dage', () => {
  assert.equal(kostugeHul(dage('2026-12-14'), MANDAG, { kraevSendtUge: true }), true)
  assert.equal(kostugeHul([...dage('2026-12-14'), '2026-12-21'], MANDAG, { kraevSendtUge: true }), false, 'ny uge starter i dag')
  assert.equal(kostugeHul(dage('2026-12-14'), '2027-01-03', { kraevSendtUge: true }), true)
  assert.equal(kostugeHul(dage('2026-12-14'), '2027-01-04', { kraevSendtUge: true }), false, '15 dage efter')
  assert.equal(kostugeHul(['2026-12-20'], MANDAG, { kraevSendtUge: true }), false, 'en enkelt plan er ingen uge')
  assert.equal(kostugeHul([], MANDAG, { kraevSendtUge: true }), false)
  assert.equal(kostugeHul(undefined, MANDAG, { kraevSendtUge: true }), false)
})

test('coach og atlet giver samme dom for samme sendte dage', async () => {
  const klient = planer => ({ from: () => {
    const f = []
    const q = { select: () => q, eq: () => q, order: () => q, limit: () => q,
      gte: (_, v) => (f.push(d => d >= v), q), lte: (_, v) => (f.push(d => d <= v), q),
      then: (ok, fejl) => Promise.resolve({ data: planer.filter(p => f.every(t => t(p.valid_from))).sort((x, y) => y.valid_from.localeCompare(x.valid_from)), error: null }).then(ok, fejl) }
    return q } })
  for (const [sendte, idag] of [[dage('2026-12-14'), MANDAG], [dage('2026-12-14'), '2027-01-04'], [dage('2026-12-21'), MANDAG]]) {
    const atlet = await laesKostHul({ athlete: { id: 'syn', kostPakke: true }, today: idag, client: klient(sendte.map(valid_from => ({ valid_from }))) })
    assert.equal(kostugeHul(sendte, idag, { kraevSendtUge: true }), atlet.nyUge, `${sendte[0]} ${idag}`)
  }
})

test('forsiden: én linje pr. manglende kostuge og træningsuge, intet når alt er sendt', () => {
  const athletes = [a('k', kost('2026-12-14')), a('t', kost('2026-12-21')), a('alt', kost('2026-12-21')), a('gammel', kost('2026-11-24')), a('ingen')]
  const plans = { k: [uge('k1', '2026-12-14', 1), uge('k2', MANDAG, 2)], t: [uge('t1', '2026-12-14', 1)],
    alt: [uge('a1', '2026-12-14', 1), uge('a2', MANDAG, 2)], gammel: [uge('g1', MANDAG, 1)], ingen: [uge('i1', MANDAG, 1)] }
  const model = coachWeekModel({ day: MANDAG, athletes, plans, calendarReady: true })
  assert.deepEqual(model.nyUge.map(r => [r.athlete.id, r.tab, r.reason]).sort(),
    [['k', 'kost', 'Mangler ny kostuge'], ['t', 'program', 'Programmet er udløbet']])
  assert.deepEqual(model.sendt.map(r => r.athlete.id).sort(), ['alt', 'gammel', 'ingen', 'k'])
  const begge = coachWeekModel({ day: MANDAG, athletes: [a('b', kost('2026-12-14'))], plans: { b: [uge('b1', '2026-12-14', 1)] }, calendarReady: true })
  assert.deepEqual(begge.nyUge.map(r => r.tab).sort(), ['kost', 'program'])
})

test('tryk åbner kost eller program', () => {
  const model = coachWeekModel({ day: MANDAG, athletes: [a('b', kost('2026-12-14'))], plans: { b: [uge('b1', '2026-12-14', 1)] }, calendarReady: true })
  const aabnet = []
  for (const row of model.nyUge) openCoachRow(row, { openProfile: (athlete, tab) => aabnet.push([athlete.id, tab]) })
  assert.deepEqual(aabnet.sort(), [['b', 'kost'], ['b', 'program']])
})

test('læsningen giver de sendte dage videre, og adapteren lægger dem på atleten', async () => {
  const rows = [...dage('2026-12-14').map(valid_from => ({ athlete_id: 'x', status: 'godkendt', valid_from })), { athlete_id: 'x', status: 'forslag', valid_from: MANDAG }]
  const q = { select: () => q, in: () => q, gte: () => q, order: () => q, range: () => Promise.resolve({ data: rows, error: null }) }
  const map = await laesKostKlienter({ from: () => q }, ['x'], MANDAG)
  assert.deepEqual(map.get('x').godkendte, dage('2026-12-14'))
  const f = fixture(1)
  const model = coachHomeModel({ ...f.source, kostKlienter: new Map([[f.ids[0], { sendtTil: '2026-12-20', kladde: false, godkendte: dage('2026-12-14') }]]) }, fixtureDay)
  assert.deepEqual(model.athletes.find(x => x.id === f.ids[0]).kostGodkendte, dage('2026-12-14'))
})
