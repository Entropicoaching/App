// Ordre 3190 (Marc 7. dec.: "hvor man kun ser sit program i overview og så antager den bare man har løftet de vægte der stod").
// Enkel visning: valget under Mig, ugens pas som liste, "Pas lavet" gemmer planens sæt med den almindelige skriver,
// fortryd i 10 s, kun RPE uden opfundne kg, og ugens check-in åbner stadig efter sidste pas.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { writes, resetFake } from '../../appRev2Fakes.mjs'

// Den rigtige sætskriver importeres; kun tjenestegrænsen er falsk (som i appRev2.test.js).
registerHooks({ resolve(specifier, context, next) {
  if (/(?:^|\/)supabase(?:\.js)?$/.test(specifier) || specifier.endsWith('/progressionState.js'))
    return { url: new URL('../../appRev2Fakes.mjs', import.meta.url).href, shortCircuit: true }
  if (specifier.startsWith('.') && context.parentURL && !/\.[a-z]+$/i.test(specifier)) {
    const url = new URL(specifier + '.js', context.parentURL)
    if (existsSync(url)) return { url: url.href, shortCircuit: true }
  }
  return next(specifier, context)
} })
const { createElement: h } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const { isEnkelVisning, setEnkelVisning, sendRetSignal, markerEnkelProgram, ENKEL_PROGRAM_GLOBAL } = await import('../../enkelVisning.js')
const { EnkelVisningValg } = await import('../profile/EnkelVisningValg.mjs')
const { ProfilePage } = await import('../profile/ProfilePage.mjs')
const { default: EnkelUge } = await import('./EnkelUge.mjs')
const { default: ProgramEnkel } = await import('./ProgramEnkel.mjs')
const { lavPasLavet, planlagteSaet, planLinje, planReps, pasStatus, homeGem, programGem } = await import('./enkelPas.mjs')
const { lavSaetSkrivning } = await import('../../athlete/saetSkrivning.js')
const { parsePlannedRpe } = await import('../../athlete/ugeHjaelp.js')
const { programUge, checkinVisning } = await import('../home/checkinAabnerUge.mjs')

const ATLET = 'synthetic-a'
const memory = () => {
  const map = new Map()
  return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k), map }
}
const squat = { id: 'e1', name: 'Squat', sets: 2, reps: '5', intensity: 'RPE 8', recommended_weight: 80 }
const baenk = { id: 'e2', name: 'Bænkpres', sets: 3, reps: '6-8', intensity: '@7', recommended_weight: null }
const uge = { id: 'w1', athlete_id: ATLET, start_date: '2026-11-30', sessions: [
  { id: 's1', title: 'Pas 1', weekday: 0, exercises: [squat] },
  { id: 's2', title: 'Pas 2', weekday: 3, exercises: [baenk] },
] }
const noop = () => {}
const fakeTimers = () => {
  const jobs = new Map(); let next = 1
  return { setTimeout(fn, ms) { const id = next++; jobs.set(id, { fn, ms }); return id }, clearTimeout(id) { jobs.delete(id) },
    run() { const all = [...jobs.values()]; jobs.clear(); all.forEach(j => j.fn()) }, jobs }
}
const vent = () => new Promise(resolve => setImmediate(resolve))
async function settle() { for (let i = 0; i < 20; i++) await vent() }

// Den rigtige logSet bag Dagens pas' skriver (logDagensPasSet), med de logs atleten allerede har.
function skriver(exerciseLogs = [], extra = {}) {
  let logs = [...exerciseLogs]
  const handlers = lavSaetSkrivning({ athlete: { id: ATLET }, allWeeks: [uge], currentWeek: uge, exerciseLogs, logInputs: {},
    setExerciseLogs: fn => { logs = fn(logs) }, setLogInputs: noop, setLastLoggedSet: noop, setRestPause: noop,
    setSetConfirm: noop, setPendingSyncCount: noop, setWriteRef: { current: {} }, fetchExerciseLogs: noop, showFlash: noop, ...extra })
  return { handlers, logs: () => logs }
}
const saetSkrevet = () => writes.filter(w => w.table === 'exercise_logs' && w.kind === 'insert').map(w => w.payload)

test('3190: til og fra under Mig, slået fra som standard og husket pr. atlet', () => {
  const storage = memory()
  assert.equal(isEnkelVisning(ATLET, storage), false)
  const fra = renderToStaticMarkup(h(EnkelVisningValg, { athleteId: ATLET, storage }))
  assert.match(fra, /Vis kun mit program/)
  assert.match(fra, /<input type="checkbox"(?:(?!checked)[^>])*\/>/)
  setEnkelVisning(ATLET, true, storage)
  assert.equal(isEnkelVisning(ATLET, storage), true)
  assert.equal(isEnkelVisning('anden', storage), false)
  assert.match(renderToStaticMarkup(h(EnkelVisningValg, { athleteId: ATLET, storage })), /<input type="checkbox"[^>]*checked=""/)
  setEnkelVisning(ATLET, false, storage)
  assert.equal(isEnkelVisning(ATLET, storage), false)
  const mig = renderToStaticMarkup(h(ProfilePage, { enabled: true, ownerId: 'u', athlete: { id: ATLET, user_id: 'u', name: 'Testatlet' },
    onClose() {}, client: { from() { assert.fail('render må ikke læse') } } }))
  assert.match(mig, /data-enkel-visning-valg/)
  assert.match(mig, /Pausetimer i dagens pas/)
})

test('3190: listen viser ugens pas med planens tal og én "Pas lavet" pr. pas, uden sætfelter', () => {
  assert.equal(planLinje(squat, parsePlannedRpe), '2 sæt × 5 gentagelser · 80 kg · RPE 8 (stop med 2 gentagelser tilbage)')
  assert.equal(planLinje(baenk, parsePlannedRpe), '3 sæt × 6-8 gentagelser · vælg selv vægten · RPE 7 (stop med 3 gentagelser tilbage)')
  assert.equal(planLinje({ sets: 3, reps: '10', intensity: '70 %' }, parsePlannedRpe), '3 sæt × 10 gentagelser · vælg selv vægten · 70 %')
  assert.equal(planReps('6-8'), 6)
  const html = renderToStaticMarkup(h(EnkelUge, { week: uge, exerciseLogs: [], parsePlannedRpe, gem: () => {} }))
  assert.match(html, /Ugens program/)
  assert.match(html, /Mandag · Pas 1/); assert.match(html, /Torsdag · Pas 2/)
  assert.match(html, /2 sæt × 5 gentagelser · 80 kg · RPE 8 \(stop med 2 gentagelser tilbage\)/)
  assert.equal(html.match(/data-enkel-pas-lavet/g).length, 2)
  // Ordre 3843: pausens tekst vises nu; der er stadig intet ur eller nogen knap til pause.
  assert.doesNotMatch(html, /<input|Start pause|Stop pause|Godkendt|RPE-vælger/)
  const lavet = renderToStaticMarkup(h(EnkelUge, { week: uge, parsePlannedRpe, gem: () => {},
    exerciseLogs: [{ exercise_id: 'e1', set_number: 1 }, { exercise_id: 'e1', set_number: 2 }] }))
  assert.equal(lavet.match(/data-enkel-pas-lavet/g).length, 1)
  assert.match(lavet, /Pas lavet ✓/)
  assert.doesNotMatch(renderToStaticMarkup(h(EnkelUge, { week: uge, exerciseLogs: [], parsePlannedRpe, gem: () => {}, readOnly: true })), /data-enkel-pas-lavet/)
})

test('3190: "Pas lavet" gemmer alle manglende sæt med planens vægt, reps og RPE gennem den almindelige skriver', async () => {
  resetFake({ data: { id: 'row' }, error: null })
  const allerede = [{ id: 'r0', athlete_id: ATLET, exercise_id: 'e1', set_number: 1, weight: 80, reps_completed: 5, logged_at: '2026-11-30T10:00:00Z' }]
  const { handlers } = skriver(allerede)
  const timers = fakeTimers()
  const ctl = lavPasLavet({ gem: homeGem(handlers.logDagensPasSet), timers })
  const saet = planlagteSaet(uge.sessions[0], allerede, parsePlannedRpe)
  assert.deepEqual(saet.map(s => [s.exerciseId, s.setNumber]), [['e1', 2]])
  assert.equal(ctl.tryk('s1', saet), true)
  assert.equal(ctl.status('s1'), 'venter')
  assert.equal(ctl.tryk('s1', saet), false, 'et dobbelttryk gemmer ikke to gange')
  await settle()
  assert.equal(saetSkrevet().length, 0, 'intet gemmes, mens Fortryd står')
  assert.equal([...timers.jobs.values()][0].ms, 10000)
  timers.run()
  await settle()
  const rows = saetSkrevet()
  assert.equal(rows.length, 1)
  assert.deepEqual([rows[0].exercise_id, rows[0].set_number, rows[0].weight, rows[0].reps_completed, rows[0].rpe_actual, rows[0].rpe_planned, rows[0].skipped],
    ['e1', 2, 80, 5, 8, 8, false])
  assert.equal(ctl.status('s1'), 'gemt')
})

test('3190: Program-fanens Log-skriver gemmer de samme rækker', async () => {
  resetFake({ data: { id: 'row' }, error: null })
  const { handlers } = skriver([])
  const timers = fakeTimers()
  const ctl = lavPasLavet({ gem: programGem(handlers.logSet), timers })
  ctl.tryk('s1', planlagteSaet(uge.sessions[0], [], parsePlannedRpe))
  timers.run(); await settle()
  assert.deepEqual(saetSkrevet().map(r => [r.set_number, r.weight, r.reps_completed, r.rpe_actual]), [[1, 80, 5, 8], [2, 80, 5, 8]])
})

test('3190: Fortryd inden for 10 s gemmer intet; et skift af fane gemmer straks', async () => {
  resetFake({ data: { id: 'row' }, error: null })
  const { handlers } = skriver([])
  const timers = fakeTimers()
  const ctl = lavPasLavet({ gem: homeGem(handlers.logDagensPasSet), timers })
  ctl.tryk('s1', planlagteSaet(uge.sessions[0], [], parsePlannedRpe))
  assert.equal(ctl.fortryd('s1'), true)
  assert.equal(timers.jobs.size, 0)
  timers.run(); await settle()
  assert.equal(saetSkrevet().length, 0)
  assert.equal(ctl.status('s1'), null)
  ctl.tryk('s1', planlagteSaet(uge.sessions[0], [], parsePlannedRpe))
  await ctl.flush(); await settle()
  assert.equal(saetSkrevet().length, 2)
  assert.equal(ctl.fortryd('s1'), false)
})

test('3190: kun RPE og ingen kg gemmer reps og RPE som planlagt uden opfundne kg', async () => {
  resetFake({ data: { id: 'row' }, error: null })
  // Sidste log og appens forslag findes, men bruges ikke: kun planen tæller.
  const { handlers } = skriver([], { lastLogByExerciseName: { bænkpres: { weight: 100, reps_completed: 8 } } })
  const timers = fakeTimers()
  const ctl = lavPasLavet({ gem: homeGem(handlers.logDagensPasSet), timers })
  const saet = planlagteSaet(uge.sessions[1], [], parsePlannedRpe)
  // 3255: Pas lavet sætter den faste note, så sættet kan ses som antaget.
  assert.deepEqual(saet[0].input, { weight: '', reps: '6', rpe: '7', note: 'Pas lavet' })
  ctl.tryk('s2', saet); timers.run(); await settle()
  const rows = saetSkrevet()
  assert.equal(rows.length, 3)
  for (const r of rows) {
    assert.equal(r.weight, 0, 'ingen kg i planen giver ingen kg, som et sæt uden vægt i dag')
    assert.equal(r.reps_completed, 6)
    assert.equal(r.rpe_actual, 7); assert.equal(r.rpe_planned, 7)
    assert.equal(r.note, 'Pas lavet', '3255: rækken i exercise_logs bærer markøren')
  }
})

test('3190: ugens check-in åbner efter sidste pas, også når passene er gemt med "Pas lavet"', async () => {
  resetFake({ data: { id: 'row' }, error: null })
  const { handlers } = skriver([])
  const timers = fakeTimers()
  const ctl = lavPasLavet({ gem: homeGem(handlers.logDagensPasSet), timers })
  const tid = { s1: '2026-11-30T10:00:00Z', s2: '2026-12-03T10:00:00Z' }
  const logs = []
  for (const session of uge.sessions) {
    ctl.tryk(session.id, planlagteSaet(session, logs, parsePlannedRpe)); timers.run(); await settle()
    // Serverens rækker, som Hjem læser dem igen (fetchExerciseLogs).
    for (const r of saetSkrevet().splice(0)) logs.push({ ...r, logged_at: tid[session.id] })
    writes.length = 0
    const foer = programUge({ enabled: true, athleteId: ATLET, allWeeks: [uge], exerciseLogs: logs, now: new Date('2026-12-03T15:00:00Z') })
    assert.equal(checkinVisning({ uge: foer, sendt: false, lukket: false }), session.id === 's2' ? 'aaben' : null)
  }
  assert.equal(pasStatus(uge.sessions[1], logs).lavet, true)
  // Hjem viser stadig check-in-kortet i enkel visning: betingelsen står før listen og er uændret.
  const src = readFileSync(new URL('../home/HomeSession.mjs', import.meta.url), 'utf8')
  assert.match(src, /checkinKanVises\(props\) &&\s*h\(HomeCheckinAabner/)
  assert.ok(src.indexOf('h(HomeCheckinAabner') < src.indexOf('enkel ? h(EnkelUge'))
})

test('3190: Program viser listen, "Ret" åbner den almindelige visning, og slået fra er alt som før', () => {
  const storage = memory(), retLager = memory()
  const Fuld = () => h('p', null, 'ALMINDELIG PROGRAM')
  const props = { athlete: { id: ATLET }, allWeeks: [uge], currentWeek: uge, exerciseLogs: [], parsePlannedRpe, logSet: noop,
    setProgOpenSession: noop, setViewingWeekIdx: noop }
  assert.match(renderToStaticMarkup(h(ProgramEnkel, { Fuld, props, storage, sessionStorage: retLager })), /ALMINDELIG PROGRAM/)
  setEnkelVisning(ATLET, true, storage)
  const enkel = renderToStaticMarkup(h(ProgramEnkel, { Fuld, props, storage, sessionStorage: retLager }))
  assert.doesNotMatch(enkel, /ALMINDELIG PROGRAM/)
  assert.match(enkel, /data-enkel-pas-lavet/); assert.match(enkel, /data-enkel-ret/)
  assert.match(renderToStaticMarkup(h(ProgramEnkel, { Fuld, props: { ...props, readOnly: true }, storage, sessionStorage: retLager })), /ALMINDELIG PROGRAM/)
  // "Ret" fra Hjem: signalet åbner den almindelige visning én gang.
  sendRetSignal('s2', retLager)
  const ret = renderToStaticMarkup(h(ProgramEnkel, { Fuld, props, storage, sessionStorage: retLager }))
  assert.match(ret, /ALMINDELIG PROGRAM/); assert.match(ret, /Tilbage til enkel visning/)
  assert.doesNotMatch(renderToStaticMarkup(h(ProgramEnkel, { Fuld, props, storage, sessionStorage: retLager })), /ALMINDELIG PROGRAM/)
})

test('3190: koblet i HomeSession, ProgramTab og Mig; låste AthleteView og Dashboard er urørte', () => {
  const home = readFileSync(new URL('../home/HomeSession.mjs', import.meta.url), 'utf8')
  assert.match(home, /props\.readOnly !== true && props\.coachOwnTraining !== true &&\s*typeof props\.onLogSet === 'function' && isEnkelVisning\(props\.athlete, props\.storage\)/) // 3370b: hele rækken, så coachens valg (enkel_visning) tæller
  assert.match(home, /import\('\.\.\/enkel\/EnkelUge\.mjs'\)/, 'listen hentes lazy, så bundlegrænsen holder')
  const program = readFileSync(new URL('../../athlete/ProgramTab.jsx', import.meta.url), 'utf8')
  assert.match(program, /import\('\.\.\/entropi2\/enkel\/ProgramEnkel\.mjs'\)/, 'Program henter listen lazy; ingen ny statisk import i de lukkede lister')
  assert.match(program, /return ProgramTabFuld\(props\)/, 'slået fra: samme træ og samme hooks som før')
  assert.doesNotMatch(program.slice(program.indexOf('// Ordre 3190'), program.indexOf('function ProgramTabFuld(')), /localStorage|getItem/, 'slået fra: ingen lager-IO')
  // Program læser samme hukommelse, som Hjem sætter.
  assert.equal(program.match(/ENKEL_PROGRAM_GLOBAL = '([^']+)'/)[1], ENKEL_PROGRAM_GLOBAL)
  markerEnkelProgram('x', true); assert.equal(globalThis[ENKEL_PROGRAM_GLOBAL].x, true)
  markerEnkelProgram('x', false); assert.equal(globalThis[ENKEL_PROGRAM_GLOBAL].x, false)
  assert.match(home, /markerEnkelProgram\(athleteId, enkel\)/)
  assert.match(readFileSync(new URL('../../athlete/RestPauseFooter.jsx', import.meta.url), 'utf8'), /isEnkelVisning\(athleteId\)\) return null/)
  for (const locked of ['../../AthleteView.jsx', '../../Dashboard.jsx'])
    assert.doesNotMatch(readFileSync(new URL(locked, import.meta.url), 'utf8'), /enkelVisning|EnkelUge|ProgramEnkel/)
})
