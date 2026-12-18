// Ordre 4408: atletens fremgangsrapport med coachens kommentar. Kun opdigtede prøvedata og prøve-id'er.
// Coachen ser rapporten, skriver en kommentar (højst 500 tegn) og sender; atleten ser kun sendte rapporter, på Hjem som
// én linje og under Fremgang, med kommentaren; "Gem som billede" laver en PNG.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import HomeSession from '../home/HomeSession.mjs'
import Analysis from '../analysis/Analysis.mjs'
import { sessionRecordFixture } from '../session/sessionRecordFixture.mjs'
import { sessionReactDocument } from '../session/sessionQuickSetReactDom.mjs'
import { CoachMaanedsRapport, AtletRapporter, RapportVisning } from './RapportVisning.mjs'
import { sendRapport, laesSendteRapporter, forrigeMaaned, hjemLinjeTekst, KOMMENTAR_MAX, hentRapportGrundlag } from './fremgangsRapport.mjs'
import { skalTemaes } from '../../tema/varmTema.mjs'
import { lavRapportCanvas, gemRapportBillede, rapportAfsnit, billedNavn } from './rapportBillede.mjs'

const ATLET = 'proeve-atlet-4408'
const rapport = { periode: { fra: '2026-11-01', til: '2026-11-30', label: 'november 2026' }, forrige: { fra: '2026-10-01', til: '2026-10-31' },
  loeft: [{ key: 'squat', label: 'Squat', tekst: 'Squat: top set 150 kg × 2, e1RM 160 kg (+10 kg og e1RM +6 kg mod måneden før)' }],
  vaegt: { tekst: 'Vægt: 80,1 kg ved start og 80 kg ved slut, 0,1 kg lavere end ved start' },
  pas: { tekst: 'Pas logget: 4 af 4 planlagte' }, kost: { tekst: 'Kost logget 2 af 30 dage' },
  hoejdepunkter: [{ type: 'rekord', tekst: 'Ny rekord i squat: e1RM 160 kg' }], mangler: [] }
const sendt = { id: 'r-nov', athlete_id: ATLET, periode_fra: '2026-11-01', periode_til: '2026-11-30', label: 'november 2026',
  data: rapport, kommentar: 'Stærk måned, hold fast i søvnen.', sendt_at: '2026-12-18T10:00:00Z' }

function hukommelse() {
  const m = new Map()
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }
}

async function monter(t, element) {
  const doc = sessionReactDocument(), host = doc.createElement('div')
  doc.body.append(host)
  const replacements = { window: doc.defaultView, IS_REACT_ACT_ENVIRONMENT: true, setInterval() { return 1 }, clearInterval() {} }
  const originals = Object.fromEntries(Object.keys(replacements).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  for (const [key, value] of Object.entries(replacements)) Object.defineProperty(globalThis, key, { configurable: true, value })
  const root = createRoot(host)
  t.after(async () => {
    await act(async () => root.unmount())
    for (const [key, value] of Object.entries(originals)) {
      if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key]
    }
  })
  const vent = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise(r => setImmediate(r)) })
  await act(async () => { root.render(element) })
  await vent()
  const klik = async el => { await act(async () => { host.dispatch('click', { type: 'click', target: el, button: 0, bubbles: true, stopPropagation() {} }) }); await vent() }
  const knap = tekst => host.querySelectorAll('button').find(b => b.textContent === tekst)
  return { host, doc, klik, knap, vent }
}

// En falsk Supabase-klient, der efterligner reglen: atleten får kun rækker med sendt_at.
function falskKlient(rows) {
  const kald = []
  const kaede = (tabel, filtre = []) => ({
    select: () => kaede(tabel, filtre), eq: (k, v) => kaede(tabel, [...filtre, r => r[k] === v]),
    not: (k, op, v) => kaede(tabel, [...filtre, r => r[k] != null]), order: () => kaede(tabel, filtre),
    limit: () => Promise.resolve({ data: rows.filter(r => r.sendt_at && filtre.every(f => f(r))), error: null }),
    insert: row => { kald.push(row); return { select: () => Promise.resolve({ data: [{ id: 'ny', ...row }], error: null }) } },
  })
  return { kald, from: tabel => { kald.push(tabel); return kaede(tabel) } }
}

test('4408 data: sendRapport gemmer tal og kommentar (højst 500 tegn), læsning giver kun sendte', async () => {
  const k = falskKlient([sendt, { ...sendt, id: 'kladde', sendt_at: null }])
  const svar = await sendRapport({ client: k, athleteId: ATLET, rapport, kommentar: `  ${'x'.repeat(KOMMENTAR_MAX + 20)}  ` })
  const row = k.kald.find(x => typeof x === 'object')
  assert.equal(svar.row.id, 'ny')
  assert.equal(row.athlete_id, ATLET)
  assert.equal(row.kommentar.length, KOMMENTAR_MAX)
  assert.deepEqual([row.periode_fra, row.periode_til, row.label], ['2026-11-01', '2026-11-30', 'november 2026'])
  assert.equal(row.data, rapport)
  assert.ok(row.sendt_at)
  assert.ok(k.kald.includes('fremgangsrapport_v1'))
  assert.deepEqual((await laesSendteRapporter({ client: k, athleteId: ATLET })).map(r => r.id), ['r-nov'])
  assert.equal(forrigeMaaned('2026-12-18'), '2026-11')
  assert.equal(forrigeMaaned('2027-01-03'), '2026-12')
  assert.equal(hjemLinjeTekst(sendt), 'Din rapport for november er klar')
  assert.equal(await hentRapportGrundlag({ client: k, athleteId: ATLET, maaned: '2027-05', today: '2026-12-18' }), null)
})

test('4408 billede: rapporten tegnes på canvas med kommentaren og gemmes som PNG', async () => {
  const tekster = [], klikket = []
  const ctx = { font: '', fillStyle: '', measureText: s => ({ width: s.length * 16 }), fillText: s => tekster.push(s), fillRect() {} }
  const canvas = { getContext: () => ctx, toBlob: (cb, type) => cb({ type, size: 1234 }) }
  ctx.canvas = canvas
  const doc = { body: { append() {} }, createElement: navn => navn === 'canvas' ? canvas
    : { click() { klikket.push(this.download) }, remove() {} } }
  assert.deepEqual(rapportAfsnit(sendt).map(a => a.titel), ['Højdepunkter', 'Løft', 'Vægt', 'Logning', 'Coachens kommentar'])
  const c = lavRapportCanvas(sendt, doc)
  assert.equal(c.width, 1080)
  assert.ok(c.height > 400, `højden ${c.height}`)
  assert.ok(tekster.includes('november 2026'))
  assert.ok(tekster.some(s => s.includes('hold fast i søvnen')), 'kommentaren står på billedet')
  assert.ok(tekster.some(s => s.includes('Ny rekord i squat')))
  const origCreate = URL.createObjectURL, origRevoke = URL.revokeObjectURL
  URL.createObjectURL = () => 'blob:proeve'; URL.revokeObjectURL = () => {}
  try {
    const blob = await gemRapportBillede(sendt, doc)
    assert.equal(blob.type, 'image/png')
    assert.deepEqual(klikket, [billedNavn(sendt)])
    assert.equal(billedNavn(sendt), 'fremgangsrapport-2026-11.png')
  } finally { URL.createObjectURL = origCreate; URL.revokeObjectURL = origRevoke }
  assert.equal(lavRapportCanvas(sendt, { createElement: () => ({ getContext: () => null }) }), null, 'uden canvas intet billede')
  // Canvas forstår ikke var(); det varme tema må ikke skrive billedets farver om (ellers usynlig tekst i PNG'en).
  assert.equal(skalTemaes('C:/app/src/entropi2/rapport/rapportBillede.mjs'), false)
  assert.equal(skalTemaes('C:/app/src/entropi2/rapport/RapportVisning.mjs'), true)
})

test('4408 coach: Månedsrapport viser rapporten, kommentarfelt på højst 500 tegn og sender til atleten', async t => {
  const hentet = [], sendte = []
  const { host, klik, knap, vent } = await monter(t, h(CoachMaanedsRapport, { athlete: { id: ATLET, name: 'Prøveatlet' }, client: {},
    today: '2026-12-18', hent: async a => { hentet.push(a); return rapport }, send: async a => { sendte.push(a); return { row: { id: 'x' } } } }))
  assert.equal(hentet.length, 0, 'intet hentes før tryk')
  await klik(knap('Månedsrapport'))
  assert.deepEqual(hentet.map(a => [a.athleteId, a.maaned]), [[ATLET, '2026-11']])
  assert.match(host.textContent, /Ny rekord i squat/)
  const felt = host.querySelectorAll('textarea')[0]
  assert.equal(String(felt.getAttribute('maxLength') ?? felt.maxLength), '500')
  const feltProps = felt[Object.keys(felt).find(k => k.startsWith('__reactProps'))]
  await act(async () => { feltProps.onChange({ target: { value: 'Flot arbejde i november.' } }) }); await vent()
  assert.match(host.textContent, /Flot arbejde i november\./, 'kommentaren vises i forhåndsvisningen')
  assert.match(host.textContent, /24 af 500 tegn/)
  await klik(knap('Send til atleten'))
  assert.deepEqual(sendte.map(a => [a.athleteId, a.kommentar, a.rapport]), [[ATLET, 'Flot arbejde i november.', rapport]])
  assert.match(host.textContent, /Rapporten for november 2026 er sendt til atleten\./)
  assert.equal(knap('Send til atleten'), undefined)
})

test('4408 atlet Hjem: linjen står kun ved en sendt rapport, åbner rapporten med kommentaren og forsvinder når set', async t => {
  const f = sessionRecordFixture(t)
  const storage = hukommelse()
  const laeste = []
  const props = { ...f.p, storage, readHomeRecordHistory: async () => ({ status: 'ready', complete: true, athleteId: f.p.athlete.id, rows: [] }),
    readHomeRpeLastTime: async () => false, readCoachWarmupTemplates: async () => [],
    rapportLaes: async a => { laeste.push(a.athleteId); return [{ ...sendt, athlete_id: f.p.athlete.id }] } }
  const { host, klik, knap } = await monter(t, h(HomeSession, props))
  assert.deepEqual(laeste, [f.p.athlete.id])
  const linje = knap('Din rapport for november er klar')
  assert.ok(linje, 'linjen står på Hjem')
  await klik(linje)
  assert.match(host.textContent, /Coachens kommentar/)
  assert.match(host.textContent, /Stærk måned, hold fast i søvnen\./)
  assert.ok(knap('Gem som billede'))
  await klik(knap('Luk rapporten'))
  assert.equal(knap('Din rapport for november er klar'), undefined, 'set rapport står ikke igen')
})

test('4408 atlet: uden sendte rapporter ingen linje; coachens forhåndsvisning læser ikke', async t => {
  const f = sessionRecordFixture(t)
  const laeste = []
  const base = { ...f.p, storage: hukommelse(), readHomeRecordHistory: async () => ({ status: 'ready', complete: true, athleteId: f.p.athlete.id, rows: [] }),
    readHomeRpeLastTime: async () => false, readCoachWarmupTemplates: async () => [] }
  // Klienten efterligner RLS: kladden (sendt_at null) gives aldrig til atleten.
  const k = falskKlient([{ ...sendt, athlete_id: f.p.athlete.id, sendt_at: null }])
  const { host } = await monter(t, h('div', null,
    h(HomeSession, { ...base, rapportClient: k }),
    h(HomeSession, { ...base, readOnly: true, rapportLaes: async a => { laeste.push(a); return [sendt] } })))
  assert.doesNotMatch(host.textContent, /Din rapport for/)
  assert.deepEqual(laeste, [])
})

test('4408 Fremgang: "Dine rapporter" viser den nyeste med kommentar, ældre foldet', async t => {
  const aeldre = { ...sendt, id: 'r-okt', label: 'oktober 2026', periode_fra: '2026-10-01', kommentar: 'God start.' }
  const { host } = await monter(t, h(AtletRapporter, { client: {}, athleteId: ATLET, laes: async () => [sendt, aeldre] }))
  assert.match(host.textContent, /Dine rapporter/)
  assert.match(host.textContent, /Stærk måned, hold fast i søvnen\./)
  assert.match(host.textContent, /Rapport for oktober 2026/)
  const tekst = host.textContent
  assert.ok(tekst.indexOf('Højdepunkter') < tekst.indexOf('Løft') && tekst.indexOf('Løft') < tekst.indexOf('Vægt') &&
    tekst.indexOf('Vægt') < tekst.indexOf('Logning') && tekst.indexOf('Logning') < tekst.indexOf('Coachens kommentar'), 'rækkefølgen')
})

test('4408 Fremgang: Analysis viser rapporterne for atleten, ikke i coachens forhåndsvisning', async t => {
  const laeste = []
  const base = { entropi2: true, athlete: { id: ATLET, name: 'Prøveatlet' }, u3Client: {}, now: new Date('2026-12-18T12:00:00Z'),
    rapportLaes: async a => { laeste.push(a.athleteId); return [sendt] } }
  const { host } = await monter(t, h('div', null, h(Analysis, base), h(Analysis, { ...base, readOnly: true })))
  assert.deepEqual(laeste, [ATLET])
  assert.equal(host.querySelectorAll('[data-4408-fremgang-rapporter]').length, 1)
  assert.match(host.textContent, /Stærk måned/)
})

test('4408 visning: uden data intet, manglende data står foldet', async t => {
  const { host } = await monter(t, h('div', null, h(RapportVisning, { row: null }),
    h(RapportVisning, { row: { ...sendt, data: { ...rapport, mangler: ['Ingen programuger i perioden, så pas kan ikke tælles'] } } })))
  assert.equal(host.querySelectorAll('[data-4408-rapport]').length, 1)
  assert.match(host.textContent, /Data der mangler \(1\)/)
})

test('4408 data: hentRapportGrundlag samler logs, uger, vægt pr. dag og kost til maanedsRapport for sidste måned', async () => {
  const { lavRapport } = await import('./fremgangsRapport.mjs')
  const tabeller = {
    exercise_logs: [{ id: 1, exercise_id: 'sq', set_number: 1, weight: 140, reps_completed: 3, logged_at: '2026-11-10T16:00:00Z', exercises: { name: 'Squat' } }],
    weeks: [{ start_date: '2026-11-09', sessions: [{ id: 's', session_order: 1, exercises: [{ id: 'sq', name: 'Squat', sets: 1, exercise_order: 1 }] }] }],
    weight_logs: [['2026-11-01', 80], ['2026-11-03', 80.4], ['2026-11-26', 79.8], ['2026-11-29', 79.6]]
      .map(([d, w]) => ({ athlete_id: ATLET, weight: w, logged_at: d, created_at: `${d}T07:00:00Z` })),
    meal_logs: [{ date: '2026-11-02', meal: 'Havregrød' }],
  }
  const filtre = []
  const client = { from: t => { const q = { select: () => q, eq: (k, v) => { filtre.push([t, 'eq', k, v]); return q },
    gte: (k, v) => { filtre.push([t, 'gte', k, v]); return q }, lte: (k, v) => { filtre.push([t, 'lte', k, v]); return q },
    gt: () => q, order: () => q, limit: () => q, range: () => q, then: (res, rej) => Promise.resolve({ data: tabeller[t], error: null }).then(res, rej) }
  return q } }
  const r = await lavRapport({ client, athleteId: ATLET, maaned: '2026-11', today: '2026-12-18' })
  assert.equal(r.periode.label, 'november 2026')
  assert.equal(r.loeft[0].top.weight, 140)
  assert.equal(r.pas.tekst, 'Pas logget: 1 af 1 planlagte')
  assert.deepEqual([r.vaegt.start, r.vaegt.slut], [80.2, 79.7])
  assert.equal(r.kost.tekst, 'Kost logget 1 af 30 dage')
  assert.ok(filtre.some(f => f[0] === 'weight_logs' && f[1] === 'gte' && f[3] === '2026-10-01'), 'vægt fra måneden før')
  assert.ok(filtre.every(f => f[1] !== 'eq' || f[3] === ATLET && f[2] === 'athlete_id' || f[2] === 'skipped'))
  const fejl = { from: () => { const q = { select: () => q, eq: () => q, gte: () => q, lte: () => q, gt: () => q, order: () => q, limit: () => q,
    then: (res, rej) => Promise.resolve({ data: null, error: { message: 'nej' } }).then(res, rej) }; return q } }
  assert.equal(await lavRapport({ client: fejl, athleteId: ATLET, maaned: '2026-11', today: '2026-12-18' }), null)
})
