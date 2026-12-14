// Ordre 4202 (Marc 14. dec.: "simpel visning er en kæmpe tekstvæg, det skal gøres synligt og overskueligt for løfteren"):
// hver øvelse er et kort med navn, kg som største tal, sæt × gentagelser som felter, RPE som mærke med forklaring ved tryk,
// pause med ur, top set fremhævet, sæt som bokse man kan krydse af, forklaringen kun første gang og opvarmningen foldet.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createDocument, elements } from '../onboarding/firstVisitDom.mjs'
import '../session/opvarmning/opvarmningBlok.mjs'
import { fremhaevning, kortData, planlagteSaet } from './enkelPas.mjs'

const { createElement: h, act } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const { createRoot } = await import('react-dom/client')
const { default: EnkelUge } = await import('./EnkelUge.mjs')
const { default: ProgramEnkel } = await import('./ProgramEnkel.mjs')

const rpe = v => { const m = /^RPE\s*(\d+(?:[.,]\d+)?)$/i.exec(String(v ?? '').trim()); return m ? Number(m[1].replace(',', '.')) : null }
const squat = { id: 'synthetic-e1', name: 'Squat', sets: 4, reps: '4-6', intensity: 'RPE 8', recommended_weight: 80 }
const baenk = { id: 'synthetic-e2', name: 'Bænkpres', sets: 3, reps: '8', intensity: 'RPE 7', recommended_weight: 60 }
const roning = { id: 'synthetic-e3', name: 'Roning', sets: 3, reps: '10', intensity: '' }
const session = { id: 'synthetic-s1', title: 'Dag 1', exercises: [squat, baenk, roning] }
const week = { id: 'synthetic-w', sessions: [session] }
const tekst = html => html.replace(/<span[^>]*data-enkel-plan-tekst[^>]*>[^<]*<\/span>/g, '')
const vis = extra => renderToStaticMarkup(h(EnkelUge, { week, exerciseLogs: [], parsePlannedRpe: rpe, gem: () => true, onRet: () => {}, ...extra }))
const kort = (html, id) => { const a = html.indexOf(`data-enkel-kort="${id}"`); const b = html.indexOf('data-enkel-kort=', a + 10); return html.slice(a, b < 0 ? undefined : b) }

test('4202: hver øvelse er et kort med kg som største tal og sæt × gentagelser som felter', () => {
  const html = vis()
  assert.equal((html.match(/data-enkel-kort=/g) || []).length, 3)
  const k = kort(html, 'synthetic-e1')
  assert.match(k, /data-enkel-kg=""[^>]*font-size:34px[^>]*>80<span[^>]*>kg<\/span>/)
  assert.match(k, /data-enkel-maengde/)
  assert.match(k, />4<\/span><span[^>]*>sæt<\/span>/)
  assert.match(k, />4-6<\/span><span[^>]*>gentagelser<\/span>/)
  assert.doesNotMatch(tekst(k), /4 sæt × 4-6 gentagelser · 80 kg/, 'ingen løbende tekstlinje')
})

test('4202: RPE er et lille mærke; forklaringen kommer først ved tryk', () => {
  const k = tekst(kort(vis(), 'synthetic-e1'))
  assert.match(k, /<button[^>]*data-enkel-rpe=""[^>]*aria-expanded="false"[^>]*>RPE 8/)
  assert.doesNotMatch(k, /stop med 2 gentagelser tilbage/)
  assert.doesNotMatch(k, /data-enkel-rpe-forklaring/)
})

test('4202: pausen står som lille ur med tid uden "(standard)"', () => {
  const k = tekst(kort(vis(), 'synthetic-e1'))
  assert.match(k, /data-enkel-pause=""[^>]*><span aria-hidden="true">⏱ <\/span>\d/)
  assert.doesNotMatch(k, /Pause:|\(standard\)/)
})

test('4202: skærmlæsere får stadig hele planlinjen', () => {
  assert.match(vis(), /data-enkel-plan-tekst="">Squat: 4 sæt × 4-6 gentagelser · 80 kg · RPE 8 \(stop med 2 gentagelser tilbage\)\. Pause: 2 min\. \(standard\)</)
})

test('4202: top set og tungeste sæt fremhæves, kun når programmet har det', () => {
  const top = [{ id: 'a', name: 'Squat top set', sets: 1, reps: '3', recommended_weight: 120 }, { id: 'b', name: 'Squat back-off', sets: 3, reps: '5', recommended_weight: 100 }]
  assert.deepEqual([...fremhaevning(top)], [['a', 'Top set']])
  const tung = [{ id: 'c', name: 'Squat', sets: 1, reps: '3', recommended_weight: 120 }, { id: 'd', name: 'Squat', sets: 3, reps: '5', recommended_weight: 100 }]
  assert.deepEqual([...fremhaevning(tung)], [['c', 'Tungeste sæt']])
  assert.equal(fremhaevning(session.exercises).size, 0, 'almindelige øvelser fremhæves ikke')
  const html = vis({ week: { sessions: [{ id: 's2', title: 'Top', exercises: top }] } })
  assert.match(kort(html, 'a'), /data-enkel-fremhaevet="Top set"/)
  assert.match(kort(html, 'a'), /data-enkel-top=""[^>]*>Top set</)
  assert.doesNotMatch(kort(html, 'b'), /data-enkel-fremhaevet/)
})

test('4202: sæt som bokse; loggede sæt er krydset af, AMRAP har ingen bokse', () => {
  const html = vis({ exerciseLogs: [{ exercise_id: 'synthetic-e1', set_number: 1 }, { exercise_id: 'synthetic-e1', set_number: 2, skipped: true }] })
  const k = kort(html, 'synthetic-e1')
  assert.equal((k.match(/data-enkel-saet="/g) || []).length, 4)
  assert.match(k, /data-enkel-saet="1" data-tilstand="lavet"/)
  assert.match(k, /data-enkel-saet="2" data-tilstand="sprunget"/)
  assert.match(k, /data-enkel-saet="3" data-tilstand="tom"/)
  const amrap = vis({ week: { sessions: [{ id: 's3', exercises: [{ id: 'x', name: 'Armbøjninger', sets: 1, reps: 'AMRAP' }] }] } })
  assert.doesNotMatch(amrap, /data-enkel-saet=/)
  assert.equal(kortData({ sets: 1, reps: 'AMRAP' }).reps, 'max')
  assert.match(vis({ readOnly: true }), /data-enkel-saet="1"[^>]*disabled=""/)
})

test('4202: forklaringen står første gang; bagefter kun bag et lille i', () => {
  const foerste = { getItem: () => null, setItem() {} }
  assert.match(vis({ forklaringLager: foerste }), /data-enkel-pas-forklaring/)
  const set = { getItem: k => (k === 'entropi-enkel-pas-forklaring-4202' ? '1' : null), setItem() {} }
  const html = vis({ forklaringLager: set })
  assert.doesNotMatch(html, /data-enkel-pas-forklaring/)
  assert.match(html, /<button[^>]*data-enkel-info=""[^>]*aria-label="Hvad gør Pas lavet\?"[^>]*>i<\/button>/)
  assert.match(html, /data-enkel-pas-lavet/)
})

test('4202: opvarmningen er foldet sammen med én linje "Opvarmning · 3 øvelser"', () => {
  const opv = [{ id: 'w1', name: 'Opvarmning: Cat-cow', sets: 1, reps: '10' }, { id: 'w2', name: 'Opvarmning: Goblet squat', sets: 2, reps: '8' },
    { id: 'w3', name: 'Opvarmning: Glute bridge', sets: 2, reps: '12' }]
  const uge = { id: 'w', sessions: [{ id: 's', title: 'Pas', exercises: [...opv, squat, baenk, roning] }] }
  const storage = { getItem: k => (k === 'entropi_enkel_visning:synthetic-a' ? '1' : null), setItem() {}, removeItem() {} }
  const html = renderToStaticMarkup(h(ProgramEnkel, { Fuld: () => null, storage, sessionStorage: storage,
    props: { athlete: { id: 'synthetic-a' }, currentWeek: uge, allWeeks: [uge], exerciseLogs: [], logSet: async () => {}, getNow: () => new Date('2026-12-02T09:00:00+01:00') } }))
  assert.match(html, /<details data-enkel-opvarmning=""[^>]*><summary[^>]*>Opvarmning · 3 øvelser<\/summary>/)
  assert.doesNotMatch(html, /<details[^>]*open/)
})

// Med den rigtige ReactDOM: et tryk på en boks gemmer præcis det sæt, "Pas lavet" ville gemme; et nyt tryk inden for
// fortrydtiden fortryder; "Pas lavet" gemmer derefter kun de sæt, der mangler, uden dubletter.
async function monter(props, fn) {
  const priorWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const priorAct = Object.getOwnPropertyDescriptor(globalThis, 'IS_REACT_ACT_ENVIRONMENT')
  const doc = createDocument(), host = doc.createElement('div')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: doc.defaultView })
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { configurable: true, value: true })
  const root = createRoot(host)
  try {
    await act(async () => root.render(h(EnkelUge, props)))
    await fn(host)
  } finally {
    await act(async () => root.unmount())
    if (priorWindow) Object.defineProperty(globalThis, 'window', priorWindow); else delete globalThis.window
    if (priorAct) Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', priorAct); else delete globalThis.IS_REACT_ACT_ENVIRONMENT
  }
}
const tryk = async (host, attr, vaerdi = '') => {
  const target = elements(host).find(n => n.tagName === 'BUTTON' && n.getAttribute(attr) === String(vaerdi))
  if (!target || target.disabled) throw Error(`Mangler aktiv knap ${attr}=${vaerdi}`)
  const event = { type: 'click', target, button: 0, bubbles: true, defaultPrevented: false, preventDefault() { this.defaultPrevented = true }, stopPropagation() {} }
  await act(async () => { host.events.get('click:capture')?.(event); host.events.get('click:bubble')(event) })
}

test('4202: én boks gemmer samme sæt som Pas lavet; nyt tryk fortryder; Pas lavet tager kun resten', async () => {
  const gemt = [], ventende = []
  const timers = { setTimeout: cb => { ventende.push(cb); return ventende.length }, clearTimeout: id => { ventende[id - 1] = null } }
  const koer = async () => { const cbs = ventende.splice(0); await act(async () => { for (const cb of cbs) cb?.() ; await new Promise(r => setTimeout(r, 0)) }) }
  const uge = { sessions: [{ id: 'synthetic-s1', title: 'Dag 1', exercises: [squat] }] }
  await monter({ week: uge, exerciseLogs: [], parsePlannedRpe: rpe, gem: s => { gemt.push(s); return true }, timers }, async host => {
    const boks = n => elements(host).find(el => el.getAttribute('data-enkel-saet') === String(n))
    await tryk(host, 'data-enkel-saet', 2)
    assert.equal(boks(2).getAttribute('data-tilstand'), 'venter')
    await tryk(host, 'data-enkel-saet', 2)
    assert.equal(boks(2).getAttribute('data-tilstand'), 'tom', 'nyt tryk fortryder')
    await koer()
    assert.equal(gemt.length, 0)
    await tryk(host, 'data-enkel-saet', 1)
    await koer()
    assert.equal(boks(1).getAttribute('data-tilstand'), 'lavet')
    assert.deepEqual(gemt.map(s => [s.exerciseId, s.setNumber]), [['synthetic-e1', 1]])
    assert.deepEqual(gemt[0], planlagteSaet(uge.sessions[0], [], rpe)[0], 'samme sæt og samme tal som Pas lavet')
    await tryk(host, 'data-enkel-pas-lavet')
    await koer()
    assert.deepEqual(gemt.map(s => s.setNumber), [1, 2, 3, 4], 'Pas lavet gemmer kun de tre manglende')
    assert.ok(elements(host).some(el => el.getAttribute('data-enkel-lavet') !== null))
  })
})
