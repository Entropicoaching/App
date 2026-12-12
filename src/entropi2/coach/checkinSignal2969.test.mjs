// Ordre 2969: Indbakken viser "Check-in uge NN" i atletens eksisterende række, når atleten har sendt check-in efter
// coachens sidste åbning. Ingen ny række, intet tal oveni, og intet vises, hvis tabellen mangler. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { productionFixture, day, athleteId } from './coachProductionFixture.mjs'
import { coachHomeModel } from './coachModel.mjs'
import { CoachView, saetCheckinGemt, CheckinFejl } from './CoachScreen.mjs'
import { ugeNummer, checkinTekst, checkinSignaler, hentCheckinSignaler, gemCheckinSet, CHECKIN_DETECTOR } from './checkinSignal.mjs'

const NOW = new Date('2026-12-06T10:00:00Z')
function fixture() {
  const p = productionFixture()
  const rows = [{ id: 'm-1', athlete_id: athleteId, sender_role: 'athlete', category: 'besked', read_by_coach: false, content: 'Syntetisk', created_at: `${day}T06:00:00Z` }]
  p.coachMorningData.messages = { state: 'ready', day, ids: [athleteId], rows }
  p.latestByTrack = { [athleteId]: { besked: rows[0] } }
  p.unreadByTrack = { [athleteId]: { besked: 1 } }
  return p
}
// En mock-klient, der svarer pr. tabel og husker skrivninger.
function klient({ checkins = [], marks = [], fejl = {} } = {}) {
  const log = []
  const svar = table => ({ data: table === 'weekly_checkin_v1' ? checkins : marks, error: fejl[table] ?? null })
  const kæde = table => { const q = { select: () => q, in: () => q, gte: () => q, eq: () => q, then: (ok, nej) => Promise.resolve(svar(table)).then(ok, nej) }; return q }
  return { log, from: table => ({ ...kæde(table), upsert: (row, opt) => { log.push([table, row, opt]); return Promise.resolve({ error: fejl.upsert ?? null }) } }) }
}

test('ugenummer er ISO-uge for ugens mandag, og ugyldige datoer giver intet', () => {
  assert.equal(ugeNummer('2026-11-30'), 49)
  assert.equal(ugeNummer('2026-12-28'), 53)
  assert.equal(ugeNummer('2027-01-04'), 1)
  assert.equal(ugeNummer('nej'), null)
  assert.equal(checkinTekst({ week_start: '2026-11-30' }), 'Check-in uge 49')
  assert.equal(checkinTekst(undefined), null)
})

test('kun check-ins nyere end markøren og højst 14 dage gamle vises, nyeste først', () => {
  const rows = [
    { athlete_id: 'a', week_start: '2026-11-23', sent_at: '2026-11-29T10:00:00Z' },
    { athlete_id: 'a', week_start: '2026-11-30', sent_at: '2026-12-04T10:00:00Z' },
    { athlete_id: 'b', week_start: '2026-11-30', sent_at: '2026-12-02T10:00:00Z' },
    { athlete_id: 'c', week_start: '2026-11-02', sent_at: '2026-11-08T10:00:00Z' },
    { athlete_id: 'd', week_start: '2026-11-30', sent_at: '2026-12-03T10:00:00Z' },
  ]
  const ud = checkinSignaler(rows, { b: '2026-12-03T00:00:00Z', d: '2026-12-01T00:00:00Z' }, NOW)
  assert.deepEqual(Object.keys(ud).sort(), ['a', 'd'])
  assert.equal(ud.a.week_start, '2026-11-30')
})

test('mangler tabellen eller fejler læsningen, vises intet; ellers læses signalerne', async () => {
  assert.equal(await hentCheckinSignaler(klient({ fejl: { weekly_checkin_v1: { code: '42P01' } } }), 'c1', ['a'], NOW), null)
  assert.equal(await hentCheckinSignaler(klient({ fejl: { coach_signal_actions: { code: '500' } } }), 'c1', ['a'], NOW), null)
  assert.equal(await hentCheckinSignaler({ from() { throw Error('nede') } }, 'c1', ['a'], NOW), null)
  assert.equal(await hentCheckinSignaler(null, 'c1', ['a'], NOW), null)
  const ok = await hentCheckinSignaler(klient({ checkins: [{ athlete_id: 'a', week_start: '2026-11-30', sent_at: '2026-12-04T10:00:00Z' }], marks: [] }), 'c1', ['a'], NOW)
  assert.equal(ok.a.week_start, '2026-11-30')
})

test('åbningen gemmes som coachens egen markør under egen detector', async () => {
  const k = klient()
  assert.equal(await gemCheckinSet(k, 'c1', 'a', NOW), true)
  const [table, row, opt] = k.log[0]
  assert.equal(table, 'coach_signal_actions')
  assert.equal(row.detector, CHECKIN_DETECTOR)
  assert.equal(row.acknowledged_at, NOW.toISOString())
  assert.equal(opt.onConflict, 'coach_id,athlete_id,detector')
  assert.equal(await gemCheckinSet(klient({ fejl: { upsert: { code: '42501' } } }), 'c1', 'a', NOW), false)
})

test('Indbakkens række får én kort linje, som åbner Oversigt, uden ny række eller nyt tal', () => {
  const p = { ...fixture(), tab: 'inbox' }, kald = []
  const uden = render(h(CoachView, p))
  const med = render(h(CoachView, { ...p, checkinSignaler: { [athleteId]: { week_start: '2026-11-30', sent_at: '2026-12-04T10:00:00Z' } },
    onCheckinSet: id => kald.push(['set', id]), openProfile: (...a) => kald.push(['profil', ...a]) }))
  assert.doesNotMatch(uden, /Check-in uge/)
  assert.match(med, /data-coach-checkin="synthetic-a"[^>]*>.*Check-in uge 49/)
  const antal = html => (html.match(/data-coach-action=/g) ?? []).length
  assert.equal(antal(med), antal(uden))
  assert.equal(med.match(/ulæst/g)?.length, uden.match(/ulæst/g)?.length)
  assert.equal(coachHomeModel(fixture(), day).inbox.length, 1)
})

test('uden Indbakke og uden signal står linjen ikke', () => {
  const signal = { [athleteId]: { week_start: '2026-11-30', sent_at: '2026-12-04T10:00:00Z' } }
  // Ordre 3942p: siden 3917/3919 viser forsiden check-in i dag som egen liste (data-coach-checkin-idag), ikke som Indbakkens række.
  const forside = render(h(CoachView, { ...fixture(), checkinSignaler: signal }))
  assert.match(forside, /data-coach-checkin-idag/)
  assert.doesNotMatch(forside, /data-coach-checkin-raekke/)
  assert.doesNotMatch(render(h(CoachView, { ...fixture(), tab: 'inbox', checkinSignaler: {} })), /Check-in uge/)
})

// Ordre 2990: en atlet, der kun har sendt check-in og ingen anden opgave har, må ikke forsvinde fra Indbakken.
test('check-in alene giver en linje uden egen opgave, og uden signal står intet', () => {
  const tom = { ...productionFixture(), tab: 'inbox' }
  const signal = { [athleteId]: { week_start: '2026-11-30', sent_at: '2026-12-04T10:00:00Z' } }
  const kald = []
  const med = render(h(CoachView, { ...tom, checkinSignaler: signal, openProfile: (...a) => kald.push(a) }))
  assert.match(med, /data-coach-checkin="synthetic-a"[^>]*>.*Check-in uge 49/)
  assert.doesNotMatch(med, /Intet venter på dig lige nu/)
  assert.doesNotMatch(med, /opgaver? i alt/)
  assert.match(render(h(CoachView, { ...tom, checkinSignaler: {} })), /Intet venter på dig lige nu/)
})

// Ordre 3004: check-in alene er en rigtig række (navn, Check-in uge NN, ventetid fra sent_at); tællerne er uændrede.
test('3004: kun check-in giver én række med ventetid, uden tal i tællerne', () => {
  const tom = { ...productionFixture(), tab: 'inbox' }
  const alene = render(h(CoachView, { ...tom, checkinSignaler: { [athleteId]: { week_start: '2026-11-30', sent_at: `${day}T06:00:00Z` } } }))
  assert.equal((alene.match(/data-coach-checkin-raekke/g) || []).length, 1)
  assert.match(alene, /Check-in uge 49(<!-- -->)? · (<!-- -->)?i dag/)
  assert.doesNotMatch(alene, /opgaver? i alt/)
  assert.doesNotMatch(alene, /Fra \d+ atl/)
})

test('3004: atlet med besked og check-in har stadig kun én række, med linjen', () => {
  const p = { ...fixture(), tab: 'inbox' }
  const ud = render(h(CoachView, { ...p, checkinSignaler: { [athleteId]: { week_start: '2026-11-30', sent_at: `${day}T06:00:00Z` } } }))
  assert.equal((ud.match(/data-coach-checkin-raekke/g) || []).length, 0)
  assert.equal((ud.match(/data-coach-checkin="/g) || []).length, 1)
  assert.match(ud, /1 opgave i alt/)
})

// Ordre 3430: falsk returværdi fra gemCheckinSet giver samme fejl som en kastet fejl, og coachen ser den.
test('3430: gemCheckinSet false og kastet fejl giver begge fejl, true giver ingen', async () => {
  const falsk = klient({ fejl: { upsert: { code: '42501' } } })
  assert.equal(await saetCheckinGemt(() => gemCheckinSet(falsk, 'c1', 'a', NOW)), false)
  assert.equal(await saetCheckinGemt(() => { throw new Error('net') }), false)
  assert.equal(await saetCheckinGemt(() => Promise.reject(new Error('net'))), false)
  assert.equal(await saetCheckinGemt(() => gemCheckinSet(klient(), 'c1', 'a', NOW)), true)
  assert.match(render(h(CheckinFejl, { vis: true })), /role="alert"[^>]*>Check-in blev ikke markeret som set/)
  assert.equal(render(h(CheckinFejl, { vis: false })), '')
})
