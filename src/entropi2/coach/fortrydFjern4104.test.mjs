// Ordre 4104: Fortryd efter Fjern og Fjern alle. Syntetiske data, falsk ur, ingen rigtig ventetid.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { productionFixture, day, athleteId } from './coachProductionFixture.mjs'
import { CoachView } from './CoachScreen.mjs'
import { coachHomeModel } from './coachModel.mjs'
import { summarizeCoachMessages } from '../../coachInboxState.js'
import { medFjernet, udenFjernede, indlaesFjernet, gemFjernet } from './coachFjern.mjs'
import { FORTRYD_MS, fortrydAaben, huskFoer, fortrydFjern, markerBeskederLaestMedId, checkinFoerMarkoer } from './fortrydFjern4104.mjs'
import { checkinSignaler } from './checkinSignal.mjs'

const besked = (id, created) => ({ id, athlete_id: athleteId, sender_role: 'athlete', read_by_coach: false, category: 'besked', content: 'Syntetisk', created_at: created })
const video = (id, created) => ({ id, athlete_id: athleteId, status: 'draft', source_mode: 'athlete_submission', created_at: created })
const props = (beskeder, videoer) => {
  const p = productionFixture()
  p.coachMorningData.messages.rows = beskeder
  Object.assign(p, summarizeCoachMessages(beskeder))
  p.coachMorningData.videos.rows = videoer
  return { ...p, tab: 'home', onFjern: () => {} }
}
const nu = new Date(`${day}T12:00:00Z`)
const hukommelse = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }

// Lille falsk database: messages med read_by_coach og coach_signal_actions med upsert.
function falskKlient(beskeder) {
  const log = { upserts: [] }
  const klient = { log, beskeder, from(tabel) {
    if (tabel === 'coach_signal_actions') return { upsert: async row => { log.upserts.push(row); return { error: null } } }
    const filtre = []
    const q = {
      select() { q.mode = 'select'; return q }, update(v) { q.mode = 'update'; q.v = v; return q },
      eq(k, v) { filtre.push(r => r[k] === v); return q }, or() { return q }, in(k, v) { filtre.push(r => v.includes(r[k])); return q },
      then(res, rej) {
        const ramt = beskeder.filter(r => filtre.every(f => f(r)))
        if (q.mode === 'update') ramt.forEach(r => Object.assign(r, q.v))
        return Promise.resolve({ data: q.mode === 'select' ? ramt.map(r => ({ id: r.id })) : null, error: null }).then(res, rej)
      },
    }
    return q
  } }
  return klient
}

test('fjern og fortryd én: rækken kommer tilbage, også efter genindlæsning', async () => {
  const p = props([besked('m1', `${day}T08:00:00Z`)], [video('v1', `${day}T09:00:00Z`)])
  const rows = coachHomeModel(p, nu).idag
  const lager = hukommelse()
  const foer = indlaesFjernet('coach-a', lager)
  const batch = { start: 0, foer: huskFoer(foer, rows), beskeder: [], checkins: {} }
  gemFjernet('coach-a', medFjernet(foer, rows), lager)
  assert.equal(udenFjernede(rows, indlaesFjernet('coach-a', lager)).length, 0)
  const efter = await fortrydFjern({ batch, fjernet: indlaesFjernet('coach-a', lager), coachId: 'coach-a', client: null, storage: lager })
  assert.equal(udenFjernede(rows, efter).length, rows.length)
  assert.equal(udenFjernede(rows, indlaesFjernet('coach-a', lager)).length, rows.length, 'genindlæsning viser dem')
})

test('fortryd rører ikke det, der blev fjernet tidligere', async () => {
  const p = props([besked('m1', `${day}T08:00:00Z`)], [video('v1', `${day}T09:00:00Z`)])
  const rows = coachHomeModel(p, nu).idag
  const tidligere = medFjernet({}, rows)
  const andet = { ...tidligere, 'anden:nøgle': '1|2|x' }
  const batch = { start: 0, foer: huskFoer(andet, rows), beskeder: [], checkins: {} }
  const nyt = medFjernet(andet, rows)
  const efter = await fortrydFjern({ batch, fjernet: nyt, coachId: 'c', client: null, storage: hukommelse() })
  assert.equal(efter['anden:nøgle'], '1|2|x')
  assert.equal(udenFjernede(rows, efter).length, 0, 'det der allerede var fjernet før, står stadig fjernet')
})

test('fjern alle og fortryd: beskeder markeres ulæste igen ved id, kun de fjernede', async () => {
  const bs = [besked('m1', `${day}T08:00:00Z`), besked('m2', `${day}T08:30:00Z`), { ...besked('m3', `${day}T08:40:00Z`), athlete_id: 'anden-atlet' }]
  const klient = falskKlient(bs)
  const ids = await markerBeskederLaestMedId(klient, athleteId, 'besked')
  assert.deepEqual(ids.sort(), ['m1', 'm2'])
  assert.deepEqual(bs.map(b => b.read_by_coach), [true, true, false])
  const p = props(bs.slice(0, 2), [])
  const rows = coachHomeModel(p, nu).idag
  const batch = { start: 0, foer: huskFoer({}, rows), beskeder: [Promise.resolve(ids)], checkins: {} }
  await fortrydFjern({ batch, fjernet: medFjernet({}, rows), coachId: 'c', client: klient, storage: hukommelse() })
  assert.deepEqual(bs.map(b => b.read_by_coach), [false, false, false])
})

test('en besked, der allerede var læst, bliver ikke ulæst af fortryd', async () => {
  const bs = [{ ...besked('gammel', `${day}T07:00:00Z`), read_by_coach: true }, besked('ny', `${day}T08:00:00Z`)]
  const klient = falskKlient(bs)
  const ids = await markerBeskederLaestMedId(klient, athleteId, 'besked')
  assert.deepEqual(ids, ['ny'])
  await fortrydFjern({ batch: { start: 0, foer: {}, beskeder: [Promise.resolve(ids)], checkins: {} }, fjernet: {}, coachId: 'c', client: klient, storage: hukommelse() })
  assert.deepEqual(bs.map(b => b.read_by_coach), [true, false])
})

test('check-in: fortryd sætter markøren lige før afsendelsen, så netop den vises igen', async () => {
  const signal = { week_start: '2026-12-07', sent_at: `${day}T07:00:00.000Z` }
  const klient = falskKlient([])
  await fortrydFjern({ batch: { start: 0, foer: {}, beskeder: [], checkins: { [athleteId]: signal } }, fjernet: {}, coachId: 'c', client: klient, storage: hukommelse() })
  assert.equal(klient.log.upserts.length, 1)
  const markoer = klient.log.upserts[0].acknowledged_at
  assert.equal(markoer, checkinFoerMarkoer(signal))
  const fundet = checkinSignaler([{ athlete_id: athleteId, ...signal }], { [athleteId]: markoer }, nu)
  assert.equal(fundet[athleteId]?.sent_at, signal.sent_at)
})

test('intet fortryd efter tiden er gået (falsk ur)', () => {
  const batch = { start: 1_000_000 }
  assert.equal(fortrydAaben(batch, 1_000_000), true)
  assert.equal(fortrydAaben(batch, 1_000_000 + FORTRYD_MS - 1), true)
  assert.equal(fortrydAaben(batch, 1_000_000 + FORTRYD_MS), false)
  assert.equal(fortrydAaben(null, 1), false)
  assert.equal(FORTRYD_MS, 8000)
})

test('linjen "Fjernet. Fortryd" vises kun med fortryd-prop', () => {
  const p = props([besked('m1', `${day}T08:00:00Z`)], [])
  assert.doesNotMatch(render(h(CoachView, p)), /data-coach-fortryd/)
  const med = render(h(CoachView, { ...p, fortryd: { onFortryd: () => {} } }))
  assert.match(med, /data-coach-fortryd="true"[^>]*>Fjernet\.<button[^>]*data-coach-fortryd-knap="true"[^>]*>Fortryd<\/button>/)
})
