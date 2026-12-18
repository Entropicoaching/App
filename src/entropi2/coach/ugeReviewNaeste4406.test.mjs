// Ordre 4406: fra ugereview til justeret næste uge. Forslagsreglen, intet ændres uden coachens tryk, og send markerer
// reviewet som set og åbner næste atlet. Opdigtede atleter med syntetiske id'er og tal, ingen atletdata.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ugeReview, laesUgeReview, UGEREVIEW_DETECTOR } from './ugeReview.mjs'
import { UgeReviewEnAtlet, reviewNoegle } from './UgeReviewSkaerm4405.mjs'
import { forslagKg, forslagTopSets, forslagForUge, naesteUgeFor, naesteMandag, saetNaesteKontekst, naesteKontekst,
  rydNaesteKontekst, afslutNaesteUge, tagFortsaet, ForslagVedSiden, opsummeringLinjer, vedUgeGemt, TIL_ATLETER } from './ugeReviewNaeste4406.mjs'

const A = 'a4406000-0000-4000-8000-000000000001', B = 'a4406000-0000-4000-8000-000000000002'
const NU = new Date('2026-12-21T09:00:00Z')
const log = (name, day, weight, rpe, plan) => ({ athlete_id: A, exercise_id: 'e-' + name, set_number: 1, weight, reps_completed: 3,
  rpe_actual: rpe, rpe_planned: plan, skipped: false, note: null, logged_at: `${day}T10:00:00Z`, exercises: { name, sessions: { id: 's-' + day } } })
const review = (logs = [log('Squat', '2026-12-15', 145, 7, 8), log('Bænkpres', '2026-12-16', 100, 9, 8), log('Dødløft', '2026-12-18', 180, 8, 8)]) =>
  ugeReview({ athleteId: A, checkins: [{ athlete_id: A, week_start: '2026-12-14', sleep_hours: 7, energy: 4, stress: 2, pain: 1, comment: 'Fin uge', sent_at: '2026-12-20T18:00:00Z' }],
    weeks: [], logs, weights: [], meals: [], targets: null, planDays: [], messages: [], videos: [] }, '2026-12-16', NU)
const naeste = () => ({ id: 'w-naeste', athlete_id: A, start_date: '2026-12-21', week_number: 9, sessions: [
  { id: 's1', exercises: [{ id: 'x-squat', name: 'Squat', recommended_weight: 145 }, { id: 'x-bss', name: 'Bulgarian split squat', recommended_weight: 30 }] },
  { id: 's2', exercises: [{ id: 'x-baenk', name: 'Bænkpres', recommended_weight: 100 }, { id: 'x-baenk-let', name: 'Bænkpres', recommended_weight: 80 }] },
  { id: 's3', exercises: [{ id: 'x-doed', name: 'Dødløft', recommended_weight: 180 }] }] })

test('ugeReviewNaeste4406: forslagsreglen, RPE 1 under plan +2,5 kg, 1 over -2,5 kg, ellers samme', () => {
  assert.deepEqual(forslagKg({ kg: 145, rpe: 7, rpePlan: 8 }), { kg: 147.5, delta: 2.5 })
  assert.deepEqual(forslagKg({ kg: 100, rpe: 9, rpePlan: 8 }), { kg: 97.5, delta: -2.5 })
  assert.deepEqual(forslagKg({ kg: 180, rpe: 8, rpePlan: 8 }), { kg: 180, delta: 0 })
  assert.deepEqual(forslagKg({ kg: 180, rpe: 7.5, rpePlan: 8 }), { kg: 180, delta: 0 })
  assert.deepEqual(forslagKg({ kg: 180, rpe: 6, rpePlan: 8 }), { kg: 182.5, delta: 2.5 })
  assert.equal(forslagKg({ kg: 180, rpe: null, rpePlan: 8 }), null)
  assert.equal(forslagKg({ kg: 180, rpe: 8, rpePlan: null }), null)
  assert.equal(forslagKg({ kg: 0, rpe: 8, rpePlan: 8 }), null)
  // Reviewet bærer planens RPE fra exercise_logs.rpe_planned, og forslaget gælder kun hovedløft.
  const r = review([log('Squat', '2026-12-15', 145, 7, 8), log('Bænkpres', '2026-12-16', 100, 9, 8),
    log('Dødløft', '2026-12-18', 180, 8, 8), log('Bulgarian split squat', '2026-12-17', 40, 6, 8)])
  assert.equal(r.topSets.find(l => l.key === 'squat').denne.rpePlan, 8)
  const f = forslagTopSets(r)
  assert.deepEqual(f.map(x => [x.key, x.kg, x.delta]), [['squat', 147.5, 2.5], ['baenk', 97.5, -2.5], ['doedloeft', 180, 0]])
  const pr = forslagForUge(r, naeste())
  assert.deepEqual(Object.keys(pr).sort(), ['x-baenk', 'x-doed', 'x-squat'])
  assert.equal(pr['x-squat'].kg, 147.5)
  assert.equal(pr['x-bss'], undefined)
  assert.equal(pr['x-baenk-let'], undefined)
})

test('ugeReviewNaeste4406: læseren henter planens RPE, og næste uge er ugen efter den reviewede', async () => {
  let select = ''
  const q = { select: s => { if (/exercise_logs|rpe_actual/.test(s)) select = s; return q }, in: () => q, gte: () => q, lte: () => q, eq: () => q, is: () => q,
    limit: async () => ({ data: [], error: null }) }
  await laesUgeReview({ from: () => q }, { coachId: 'c', athleteIds: [A], uge: '2026-12-16' })
  assert.match(select, /rpe_planned/)
  const r = review()
  assert.equal(naesteMandag(r), '2026-12-21')
  assert.equal(naesteUgeFor([{ id: 'gl', start_date: '2026-12-14' }, naeste()], r).id, 'w-naeste')
  assert.equal(naesteUgeFor([{ id: 'gl', start_date: '2026-12-14' }], r), null)
})

test('ugeReviewNaeste4406: intet ændres uden coachens tryk; Brug gemmer forslaget på øvelsen', () => {
  const kald = []
  const gem = (...a) => kald.push(a)
  const uge = naeste(), foer = JSON.stringify(uge)
  const r = review()
  const pr = forslagForUge(r, uge)
  assert.equal(JSON.stringify(uge), foer)
  const el = ForslagVedSiden({ ex: uge.sessions[0].exercises[0], forslag: pr['x-squat'], saveRecommendedWeight: gem })
  const html = renderToStaticMarkup(el)
  assert.match(html, /Forslag 147,5 kg/)
  assert.match(html, /RPE 7 mod plan 8/)
  assert.equal(kald.length, 0)
  const knap = [].concat(el.props.children).flat().find(c => c?.props?.['data-ugereview-forslag-brug'])
  knap.props.onClick()
  assert.deepEqual(kald, [['x-squat', 147.5]])
  // Står vægten allerede på forslaget, er der intet at trykke på.
  const ens = ForslagVedSiden({ ex: { id: 'x-doed', name: 'Dødløft', recommended_weight: 180 }, forslag: pr['x-doed'], saveRecommendedWeight: gem })
  assert.doesNotMatch(renderToStaticMarkup(ens), /Brug/)
  assert.equal(ForslagVedSiden({ ex: uge.sessions[0].exercises[1], forslag: undefined, saveRecommendedWeight: gem }), null)
})

test('ugeReviewNaeste4406: review-skærmen har Justér næste uge nederst, og opsummeringen er lille', () => {
  const r = review()
  const html = renderToStaticMarkup(h(UgeReviewEnAtlet, { r, navn: 'Atlet A', ugeTekst: 'sidste uge', nr: 1, ialt: 2, button: {},
    onSet() {}, onNaeste() {}, onTilbage() {}, onJuster() {} }))
  const juster = html.indexOf('Justér næste uge')
  assert.ok(juster > html.indexOf('data-ugereview-sektion="vaegt"'), 'nederst efter sektionerne')
  assert.ok(juster > html.indexOf('Markér som set'))
  const linjer = opsummeringLinjer(r)
  assert.ok(linjer.length >= 2 && linjer.length <= 4, JSON.stringify(linjer))
  assert.ok(!/NaN|undefined|null/.test(linjer.join('\n')))
})

test('ugeReviewNaeste4406: send markerer reviewet som set og åbner næste atlet', async () => {
  const r = review()
  const skrevet = []
  const client = { from: tabel => ({ upsert: async (row, opt) => { skrevet.push({ tabel, row, opt }); return { error: null } } }) }
  const haendelser = []
  const gammel = globalThis.window
  globalThis.window = new EventTarget()
  window.addEventListener(TIL_ATLETER, () => haendelser.push('til-atleter'))
  try {
    saetNaesteKontekst({ client, coachId: 'c4406', r, tidligere: [], skjult: [], naeste: `${B}-2026-12-14` })
    assert.equal(naesteKontekst(B), null)
    assert.equal(naesteKontekst(A).r, r)
    // En sendt uge for en anden atlet gør intet.
    assert.equal(await vedUgeGemt({ detail: { athleteId: B } }), false)
    assert.equal(skrevet.length, 0)
    assert.equal(await vedUgeGemt({ detail: { athleteId: A } }), true)
    assert.equal(skrevet.length, 1)
    assert.equal(skrevet[0].tabel, 'coach_signal_actions')
    assert.equal(skrevet[0].row.detector, UGEREVIEW_DETECTOR)
    assert.deepEqual(JSON.parse(skrevet[0].row.signal_fingerprint).uger, ['2026-12-14'])
    assert.deepEqual(haendelser, ['til-atleter'])
    assert.equal(naesteKontekst(A), null)
    assert.deepEqual(tagFortsaet(), { aaben: true, aktuel: `${B}-2026-12-14`, skjult: [reviewNoegle(r)] })
    assert.equal(tagFortsaet(), null)
    // Fejler gemningen, bliver coachen på ugen, og intet markeres.
    const fejl = { from: () => ({ upsert: async () => ({ error: { message: 'nej' } }) }) }
    saetNaesteKontekst({ client: fejl, coachId: 'c4406', r, tidligere: [], skjult: [], naeste: null })
    assert.equal(await afslutNaesteUge(naesteKontekst(A)), false)
    assert.equal(naesteKontekst(A).r, r)
    assert.equal(tagFortsaet(), null)
    assert.deepEqual(haendelser, ['til-atleter'])
  } finally {
    rydNaesteKontekst()
    globalThis.window = gammel
  }
})

test('ugeReviewNaeste4406: koblet i forsiden, programvisningen og profilens hoved uden ny editor', () => {
  const kilde = f => readFileSync(new URL(f, import.meta.url), 'utf8')
  const coach = kilde('./CoachScreen.mjs'), program = kilde('../../dashboard/ProgramTab.jsx'), hoved = kilde('../../dashboard/ProfilHoved.jsx')
  assert.match(coach, /h\(UgeReviewForside, \{[^}]*openProfile/)
  assert.match(program, /<UgeReviewNaesteOpsummering /)
  assert.match(program, /<UgeReviewForslag4406 ex=\{ex\}/)
  assert.ok(program.indexOf('<UgeReviewNaesteOpsummering ') < program.indexOf('aria-label="Næste træningsuge"'), 'opsummeringen øverst')
  assert.match(hoved, /TIL_ATLETER/)
})
