// Ordre 4405: coachens review-skærm, én atlet på én skærm. Tre opdigtede atleter (fuld uge, smerte, ingen check-in);
// syntetiske id'er og tal, ingen atletdata.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ugeReview, klarTilReview } from './ugeReview.mjs'
import { skaermSektioner, vigtigsteTegn, reviewHandling, synlige, naesteNoegle, reviewNoegle, UgeReviewEnAtlet,
  SEKTIONER, SEKTION_LINJER } from './UgeReviewSkaerm4405.mjs'

const A = 'a4405000-0000-4000-8000-000000000001', B = 'a4405000-0000-4000-8000-000000000002', C = 'a4405000-0000-4000-8000-000000000003'
const NU = new Date('2026-12-21T09:00:00Z') // mandag efter ugen 14.-20. dec.
const log = (id, name, day, weight, reps, session) => ({ athlete_id: id, exercise_id: 'e-' + name, set_number: 1, weight, reps_completed: reps,
  rpe_actual: 8, skipped: false, note: null, logged_at: `${day}T10:00:00Z`, exercises: { name, sessions: { id: session ?? 's-' + day } } })
const vej = (id, day, weight) => ({ athlete_id: id, weight, logged_at: day, created_at: `${day}T06:00:00Z` })

function atlet(id, { checkin = true, pain = 1, comment = 'God uge, squat føltes let', pas = 4 } = {}) {
  const sessions = ['s1', 's2', 's3', 's4']
  return {
    athleteId: id,
    checkins: checkin ? [{ athlete_id: id, week_start: '2026-12-14', sleep_hours: 7.5, energy: 4, stress: 2, pain, comment, sent_at: '2026-12-20T18:00:00Z' }] : [],
    weeks: [{ id: 'w-' + id, athlete_id: id, start_date: '2026-12-14', sessions: sessions.map(s => ({ id: s })) }],
    logs: [log(id, 'Squat', '2026-12-08', 140, 3), log(id, 'Bænkpres', '2026-12-10', 102.5, 3), log(id, 'Dødløft', '2026-12-11', 180, 3),
      log(id, 'Squat', '2026-12-15', 145, 3, 's1'), log(id, 'Bænkpres', '2026-12-17', 100, 3, 's2'), log(id, 'Dødløft', '2026-12-18', 180, 2, 's3'),
      ...(pas === 4 ? [log(id, 'Front squat', '2026-12-19', 110, 3, 's4')] : [])],
    weights: [vej(id, '2026-12-08', 82.4), vej(id, '2026-12-10', 82.2), vej(id, '2026-12-12', 82.0), vej(id, '2026-12-15', 81.8), vej(id, '2026-12-17', 81.6), vej(id, '2026-12-19', 81.4)],
    meals: [{ athlete_id: id, date: '2026-12-15', meal: 'frokost', kcal: 2800, protein: 180 }],
    targets: { id, kcal_target: 2900, protein_target: 190 }, planDays: [], messages: [], videos: [],
  }
}
const fuld = () => ugeReview(atlet(A), '2026-12-16', NU)
const smerte = () => ugeReview(atlet(B, { pain: 6, comment: 'Knæet gør ondt', pas: 3 }), '2026-12-16', NU)
const ingen = () => ugeReview({ ...atlet(C, { checkin: false }), meals: [] }, '2026-12-16', NU)
const tre = () => [fuld(), smerte(), ingen()]

test('ugeReviewSkaerm4405: rækkefølge check-in, træning, vægt, kost; atletens ord først; højst 4 linjer', () => {
  const s = skaermSektioner(fuld())
  assert.deepEqual(s.map(x => x.key), SEKTIONER)
  assert.equal(s[0].linjer[0], '"God uge, squat føltes let"')
  assert.match(s[0].linjer[1], /^Søvn 7,5 t · energi 4 · stress 2 · smerte 1\/10$/)
  assert.equal(s[1].linjer[0], '4 af 4 pas gennemført')
  assert.match(s[1].linjer.join('\n'), /Squat 145 kg × 3 ↑ \+5 kg/)
  assert.match(s[1].linjer.join('\n'), /Bænkpres 100 kg × 3 ↓ −2,5 kg/)
  assert.match(s[2].linjer[0], /^Snit 81,6 kg · −0,6 kg mod ugen før$/)
  for (const x of s) assert.ok(x.linjer.length <= SEKTION_LINJER, `${x.key} har ${x.linjer.length} linjer`)
  // Fire top sets (squat, bænk, dødløft, front squat) plus pas: det fjerde ligger bag Detaljer, ikke i linjerne.
  assert.equal(s[1].linjer.length, 4)
  assert.ok(s[1].detaljer.some(l => /e1RM/.test(l)))
  // Ingen oplysning to gange på skærmen.
  const alle = s.flatMap(x => [...x.linjer, ...x.detaljer])
  assert.equal(new Set(alle).size, alle.length)
  assert.ok(!/NaN|undefined|null/.test(alle.join('\n')))
})

test('ugeReviewSkaerm4405: skærmen tegner sektionerne i rækkefølge med Markér som set og Næste atlet nederst', () => {
  const html = renderToStaticMarkup(h(UgeReviewEnAtlet, { r: fuld(), navn: 'Atlet A', ugeTekst: 'sidste uge', nr: 1, ialt: 3, button: {},
    onSet() {}, onNaeste() {}, onTilbage() {} }))
  const pos = SEKTIONER.map(k => html.indexOf(`data-ugereview-sektion="${k}"`))
  assert.ok(pos.every(p => p > 0), JSON.stringify(pos))
  assert.deepEqual([...pos].sort((a, b) => a - b), pos)
  assert.ok(html.indexOf('Markér som set') > pos[3] && html.indexOf('Næste atlet') > html.indexOf('Markér som set'))
  assert.match(html, /1 af 3/)
})

test('ugeReviewSkaerm4405: kost kun når der er kost; ingen check-in står én gang', () => {
  const s = skaermSektioner(ingen())
  assert.deepEqual(s.map(x => x.key), ['checkin', 'traening', 'vaegt'])
  assert.deepEqual(s[0].linjer, ['Ingen check-in for ugen.'])
})

test('ugeReviewSkaerm4405: ét tegn pr. række, vigtigste først', () => {
  assert.deepEqual(vigtigsteTegn(smerte()), { art: 'smerte', tekst: 'smerte 6/10' })
  assert.deepEqual(vigtigsteTegn(ugeReview(atlet(B, { pas: 3 }), '2026-12-16', NU)), { art: 'misset', tekst: '1 pas misset' })
  assert.deepEqual(vigtigsteTegn(fuld(), 81), { art: 'vaegt', tekst: 'vægt 0,6 kg over klassen' })
  assert.deepEqual(vigtigsteTegn(fuld(), 83), { art: 'roligt', tekst: 'intet at bemærke' })
  assert.equal(vigtigsteTegn(ingen()).art, 'ingen-checkin')
  // Vægtklassen står som linje i vægtsektionen.
  assert.match(skaermSektioner(fuld(), 81)[2].linjer[1], /^Klasse 81 kg · 0,6 kg over$/)
})

test('ugeReviewSkaerm4405: næste atlet går gennem alle i træk og rundt', () => {
  const klar = tre()
  let t = { aaben: false, aktuel: null, skjult: [] }
  t = reviewHandling(t, { type: 'aabn-liste' }, klar)
  t = reviewHandling(t, { type: 'vaelg', noegle: reviewNoegle(klar[0]) }, klar)
  const sete = [t.aktuel]
  for (let i = 0; i < 3; i++) { t = reviewHandling(t, { type: 'naeste' }, klar); sete.push(t.aktuel) }
  assert.deepEqual(sete, [...klar.map(reviewNoegle), reviewNoegle(klar[0])])
})

test('ugeReviewSkaerm4405: Markér som set fjerner atleten fra tallet og går til næste', () => {
  const klar = klarTilReview(tre(), {})
  assert.equal(klar.length, 3)
  let t = reviewHandling({ aaben: true, aktuel: null, skjult: [] }, { type: 'vaelg', noegle: reviewNoegle(klar[1]) }, klar)
  t = reviewHandling(t, { type: 'set', noegle: reviewNoegle(klar[1]) }, klar)
  assert.equal(synlige(klar, t.skjult).length, 2)
  assert.equal(t.aktuel, reviewNoegle(klar[2]))
  t = reviewHandling(t, { type: 'set', noegle: reviewNoegle(klar[2]) }, klar)
  assert.equal(t.aktuel, reviewNoegle(klar[0]))
  t = reviewHandling(t, { type: 'set', noegle: reviewNoegle(klar[0]) }, klar)
  assert.equal(synlige(klar, t.skjult).length, 0)
  assert.equal(t.aktuel, null)
  // Efter genlæsning tæller set-markeringen også i 4404's liste.
  assert.equal(klarTilReview(tre(), { [B]: ['2026-12-14'] }).length, 2)
  assert.equal(naesteNoegle([], null), null)
})

test('ugeReviewSkaerm4405: forsiden har linjen "Klar til review" øverst, før "Kræver dig i dag", og ikke 4404-listen', async () => {
  const { readFileSync } = await import('node:fs')
  const kilde = readFileSync(new URL('./CoachScreen.mjs', import.meta.url), 'utf8')
  const linje = kilde.indexOf('h(UgeReviewForside'), kraever = kilde.indexOf("h('h2', null, 'Kræver dig i dag')")
  assert.ok(linje > 0 && kraever > 0 && linje < kraever, `${linje} < ${kraever}`)
  assert.equal(kilde.includes('h(UgeReviewListe'), false)
})

test('ugeReviewSkaerm4405: kost uden mål viser kun snittet, aldrig "af mangler"', () => {
  const r = ugeReview({ ...atlet(A), targets: { id: A, kcal_target: null, protein_target: null } }, '2026-12-16', NU)
  const kost = skaermSektioner(r).find(s => s.key === 'kost')
  assert.equal(kost.linjer[1], '2800 kcal · 180 g protein · intet mål')
  assert.equal(skaermSektioner(fuld()).find(s => s.key === 'kost').linjer[1], '2800 af 2900 kcal · 180 af 190 g protein')
})
