import { planKg } from '../../planKg.mjs'
import { erAntagetSaet, hovedloeftFamilie, HOVEDLOEFT_FAMILIER } from '../../exerciseProgress.js'
import { antalOrd } from '../antalOrd.mjs'
import { plannedWeight } from '../u6/planWeight.mjs'
import { nextSetInSession } from '../../nextSet.js'
import { createMobilityPlan } from '../mobility/plan/mobilityPlanDom.mjs'
import { mobilityPlan } from '../mobility/plan/mobility-plan.mjs'
import { createSessionController, programStamp } from './sessionModel.mjs'
import { bindDialog, watchRest } from './sessionDom.mjs'
import { sessionStyle } from './sessionStyle.mjs'
import { byggeklodserCss } from '../../tema/byggeklodser.mjs'
import { lastSetLine, lastWeightByName } from './sessionHistory.mjs'
import { intensityLine, NO_WEIGHT_LINE } from './planIntensity.mjs'
import { sessionForslag } from './sessionForslag.mjs'
import { naesteSaetForslag } from './naesteSaetForslag.mjs'
import { sessionSummary } from './sessionSummary.mjs'
import { sessionComparisons } from './sessionComparison.mjs'
import { sessionComparisonContent } from './sessionComparisonContent.mjs'
import { stepWeight, stepReps } from '../../setLogDefaults.js'
import { createRestTimer } from './restTimer.mjs'
import { mountPlateCalculator } from './plader/plateView.mjs'
import { createOpvarmning } from './opvarmning/OpvarmningView.mjs'
import { coachWarmupSteps } from './opvarmning/coachWarmup.mjs'
import { createWarmupBlock } from './opvarmning/opvarmningBlokDom.mjs'
import { mountTempoView } from './tempo/tempoView.mjs'
import { createSetNote } from './noter/noteDom.mjs'
import { sessionPrescription } from './sessionPrescription.mjs'
import { parseInputNumber } from '../../inputValues.js'
import { sessionGroupsForDisplay } from './supersaet/supersetModel.mjs'
import { mountSupersetView } from './supersaet/supersetView.mjs'
import { mountExerciseHistory, closeExerciseHistory, sessionHistoryProps, historyElement } from './historik/exerciseHistoryDom.mjs'
import { sessionRecordReceipt } from './sessionRecordReceipt.mjs'
import { createExerciseHelp, closeExerciseHelp } from './exerciseHelpView.mjs'
import { createSessionOverview } from './sessionOverview.mjs'
import { calendarDay } from '../../calendarDate.js'
import { createSessionRating } from './afslut/sessionRatingDom.mjs'
import { hovedloeftUger, topSetAendring } from './fremgang/topSetFremgang.mjs'
import { createFremgangFold, createLoeftFremgang } from './fremgang/fremgangDom.mjs'
import { alleSaetForOevelse, lavAlleSaetKlaret } from './alleSaet/alleSaetKlaret.mjs'
import { koePost, fortrydIKoe } from './alleSaet/alleSaetKoe.mjs'

const present = v => v == null || v === '' ? 'Ikke angivet' : String(v)
const given = v => v != null && String(v).trim() !== ''
// Ordre 2980: sprungne sæt tælles for sig; kun bekræftede sæt er klaret.
export const netWaitText = n => `${n} sæt venter på net. ${n === 1 ? 'Det' : 'De'} er gemt på telefonen og sendes, når der er net igen.`
const countText = summary => summary.skipped > 0 ? `${summary.done} klaret · ${summary.skipped} sprunget over`
  : `${summary.done} af ${summary.total} sæt klaret`
const messages = { saving: 'Gemmer sættet. Vent på svar.', waiting: 'Afventer bekræftelse. Sættet er endnu ikke bekræftet gemt.',
  queued: 'Venter på net. Sættet ligger lokalt og er endnu ikke bekræftet gemt.', parked: 'Sættet kunne ikke synkroniseres. Kontakt din coach.',
  error: 'Sættet blev ikke gemt. Dine tal er bevaret. Prøv igen.' }

// This is the production DOM renderer, also imported by hermetic DOM tests.
// It owns only nodes under root, no storage, media, global listeners or writes.
// Ordre 1881: vises over forslaget, når coachens opvarmning ikke kunne hentes.
const COACH_WARMUP_FAILED = 'Coachens opvarmning kunne ikke hentes. Her er et forslag.'

export function mountSession(root, latest, { clock = globalThis, timers = typeof clock.setTimeout === 'function' ? clock : globalThis } = {}) {
  const doc = root.ownerDocument
  // Ordre 4234: "Alle sæt klaret" gemmer øvelsens manglende sæt med samme skriver som godkend (sessionOnly, telefonens
  // kø uden net). Et sæt, der har fået en række i mellemtiden, skrives ikke igen. Står passet på sættet, går det gennem
  // godkend (controller.approve), så passet følger det som et godkendt sæt, også i telefonens kø; ellers (fx et supersæt,
  // hvor næste sæt er en anden øvelse) gennem samme skriver direkte, bag de andre.
  // Ordre 4391 (Marc 17. dec.: "der er en fortryd og det tager lidt tid"): alle sæt godkendes i selve trykket og står
  // straks som klaret (passets kø fra ordre 3086 skriver dem i baggrunden). Fortryd står i 10 sekunder: usendte sæt
  // trækkes ud af køen, sendte slettes med passets "Fortryd spring over" eller i telefonens kø. Mens sletningen kører,
  // skjules sættene her, så passet straks står på øvelsen igen.
  const raa = latest, skjulte = new Map()
  const saetNoegle = saet => `${saet.exerciseId}_${saet.setNumber}`
  const skjultRaekke = l => { const h = l && skjulte.get(`${l.exercise_id}_${l.set_number}`)
    return !!h && (l.logged_at == null || !(Date.parse(l.logged_at) > h.t)) }
  latest = () => {
    const p = raa()
    if (!skjulte.size) return p
    for (const [key, h] of skjulte) {
      const borte = !(p.exerciseLogs || []).some(l => `${l?.exercise_id}_${l?.set_number}` === key && skjultRaekke(l)) && !(p.pendingSyncKeys || []).includes(key)
      if ((h.faerdig && borte) || Date.now() - h.t > 15000) skjulte.delete(key)
    }
    return skjulte.size ? { ...p, exerciseLogs: (p.exerciseLogs || []).filter(l => !skjultRaekke(l)),
      pendingSyncKeys: (p.pendingSyncKeys || []).filter(k => !skjulte.has(k)) } : p
  }
  const findes = saet => (latest().exerciseLogs || []).some(l => l && l.exercise_id === saet.exerciseId && l.set_number === saet.setNumber)
  const findesRaa = saet => (raa().exerciseLogs || []).some(l => l && l.exercise_id === saet.exerciseId && l.set_number === saet.setNumber && skjultRaekke(l))
  const kort = (ms = 100) => new Promise(r => globalThis.setTimeout(r, ms))
  let kaede = Promise.resolve()
  const alle = lavAlleSaetKlaret({ timers, onChange: () => { if (!dead) render() }, findes,
    gem(saet) {
      const s = dead ? null : controller.state(), key = saetNoegle(saet)
      if (s?.open && !s.summary && s.key === key && ['idle', 'error'].includes(s.phase)) {
        const godkendt = controller.approve(key, { ...saet.input, weight: saet.input.weight === '' ? '0' : saet.input.weight }, s.selection.stamp)
        kaede = godkendt.then(() => {}, () => {})
        return godkendt.then(async ok => {
          if (ok) return true
          // Et sæt i telefonens kø svarer ikke "gemt"; værten tegner køen ind lidt efter (React), så vent kort på den.
          for (let i = 0; i < 20 && !skjulte.has(key); i++) {
            if (findes(saet) || (raa().pendingSyncKeys || []).includes(key)) return true
            await kort()
          }
          return false
        })
      }
      const svar = kaede.then(() => findes(saet) ? true : raa().onLogSet(saet.ex, saet.setNumber, saet.totalSets, saet.reps, saet.plannedRpe, saet.input,
        { preserveMissingRpe: saet.plannedRpe == null, sessionOnly: true }))
      kaede = svar.then(() => {}, () => {})
      return svar
    },
    traek(saet) {
      const t = Date.now()
      for (const x of saet) skjulte.set(saetNoegle(x), { t, faerdig: false })
      // Planens tal og noten "Pas lavet" må ikke blive stående i felterne og følge et sæt, atleten selv logger bagefter.
      try { raa().setLogInputs?.(prev => { const n = { ...prev }; for (const x of saet) delete n[saetNoegle(x)]; return n }) } catch { /* Felterne falder tilbage til planen. */ }
      const stamp = controller.state().selection?.stamp
      const usendte = new Set(stamp ? controller.withdraw(saet.map(saetNoegle), stamp) : [])
      return saet.filter(x => usendte.has(saetNoegle(x)))
    },
    async slet(saet) {
      const key = saetNoegle(saet), athleteId = raa().athleteId
      try {
        for (let i = 0; i < 20 && !findesRaa(saet) && !koePost(athleteId, key); i++) await kort()
        const p = raa()
        if (findesRaa(saet) && typeof p.onUnskipSet === 'function') return (await p.onUnskipSet(saet.exerciseId, saet.setNumber)) !== false
        return koePost(athleteId, key) ? fortrydIKoe(athleteId, key, saet) : true
      } finally {
        const h = skjulte.get(key)
        if (h) h.faerdig = true
        if (!dead) render()
      }
    } })
  const rest = createRestTimer(doc, clock)
  let cleanBlocks = [], plateBar = 20
  const clearBlocks = () => { cleanBlocks.forEach(fn => fn()); cleanBlocks = [] }
  let dialog, frame, body, close, handle, unbind, stopTimer, lastPause, stepIdentity, announcement, errorStatus, dead = false, renderVersion = 0
  let overviewIdentity
  // Ordre 4228: fremgangen hentes én gang pr. atlet, først når folden åbnes.
  let fremgang = { athleteId: null, status: 'idle', lifts: [] }
  function fremgangFor(p) {
    if (fremgang.athleteId !== p.athleteId) fremgang = { athleteId: p.athleteId, status: 'idle', lifts: [] }
    return fremgang
  }
  function loadFremgang(p) {
    const state = fremgangFor(p)
    if (state.status !== 'idle') return
    state.status = 'loading'; render()
    Promise.resolve().then(() => p.readHovedloeftFremgang()).then(rows => rows, () => null).then(rows => {
      if (fremgang !== state) return
      if (Array.isArray(rows)) { state.lifts = hovedloeftUger(rows, { now: clock.Date.now() }); state.status = 'ready' }
      else state.status = 'error'
      if (!dead) render()
    })
  }
  // Ordre 4366: hvilket løfts fremgang står åben ved øvelsen (familiens nøgle), ellers null.
  let loeftVist = null
  // Ordre 2980: vurderingen af passet huskes pr. atlet og pas, så den overlever gentegning og lukning af dialogen.
  const ratings = new Map()
  function ratingFor(p, s) {
    const key = `${p.athleteId}:${s.session.id}`
    if (!ratings.has(key)) ratings.set(key, { status: 'idle', rating: null, note: '', savedNote: null })
    const state = ratings.get(key)
    // Ordre 3181: tallet skrives med den note, der står på tryktidspunktet. Skrives noten bagefter,
    // skrives den igen med samme tal, når feltet forlades (commitNote), så noten ikke tabes.
    const api = { state, skip() { state.status = 'skipped'; render(); return true },
      rate(value) {
        if (state.status === 'saving') return false
        const note = state.note
        state.rating = value; state.status = 'saving'; render()
        // Ordre 3372: 'koe' (VURDERING_I_KOE) betyder lagt i køen ved netfejl; sendes, når der er net igen.
        Promise.resolve().then(() => p.rateSession(s.session.id, value, note)).then(ok => ok === true ? 'saved' : ok === 'koe' ? 'queued' : 'failed', () => 'failed')
          .then(status => {
            const left = state.left; state.left = false; state.status = status
            // Ordre 3671: blev feltet forladt under gem, sendes en ændret note nu, én gang.
            if (status !== 'failed') { state.savedNote = note; if (left && api.commitNote()) return }
            if (!dead) render()
          })
        return true
      },
      commitNote() {
        state.left = state.status === 'saving'
        if (state.rating == null || state.status === 'saving' || state.status === 'skipped') return false
        if ((state.status === 'saved' || state.status === 'queued') && state.note === state.savedNote) return false
        return api.rate(state.rating)
      } }
    return api
  }
  // RPE-folden staar aaben fra naeste saet, naar atleten har givet RPE i passet; lukker atleten den, respekteres det.
  let rpeShown = false, rpeClosedByUser = false, rpeStamp
  const overviewScope = (p, s) => JSON.stringify([programStamp(p), s.selection?.sessionId,
    calendarDay(new Date(clock.Date.now())), p.readOnly === true])
  const el = (tag, text, attrs = {}) => {
    const node = doc.createElement(tag)
    if (text != null) node.textContent = String(text)
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value)
    return node
  }
  const style = el('style', sessionStyle + byggeklodserCss.pas), trigger = el('button', 'Start dagens pas', { type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' })
  const empty = el('p', '', { role: 'status' })
  root.classList.add('e2-session')
  root.append(style, trigger, empty)
  const controller = createSessionController(latest, render)
  trigger.addEventListener('click', start)
  function start() { if (!dead) controller.start() }
  function tearDown() {
    clearBlocks()
    stopTimer?.(); stopTimer = null; lastPause = undefined
    unbind?.(); unbind = null
    dialog?.remove(); dialog = null; stepIdentity = undefined
    overviewIdentity = undefined; rpeShown = false; rpeClosedByUser = false; rpeStamp = undefined
  }
  function render() {
    if (dead) return
    const version = ++renderVersion
    const p = latest(), s = controller.state()
    const overviewStamp = overviewScope(p, s), sameOverview = overviewStamp === overviewIdentity
    overviewIdentity = overviewStamp
    // A replaced rendering cannot submit old values or finish a replacement context.
    const active = () => !dead && version === renderVersion && controller.state().open &&
      controller.state().selection?.stamp === s.selection?.stamp
    const action = run => (...args) => active() ? run(...args) : false
    rest.update(s, p)
    root.hidden = p.enabled !== true
    trigger.disabled = !s.canStart
    trigger.textContent = s.selection ? 'Åbn dagens pas' : 'Start dagens pas'
    trigger.setAttribute('aria-expanded', String(s.open))
    empty.textContent = s.canStart ? '' : p.programError ? 'Programmet kunne ikke hentes.' : p.offlineSnapshotAt != null
      ? 'Programmet skal opdateres, før du kan registrere.' : s.day?.status === 'done' ? 'Ugens pas er klaret.' : 'Intet pas i dag.'
    if (!s.open) { tearDown(); return }
    if (!dialog) {
      dialog = el('dialog', null, { 'aria-label': 'Dagens pas' })
      frame = el('div', null, { class: 'frame' })
      handle = el('div', '━━━', { class: 'handle', 'aria-hidden': 'true' })
      close = el('button', 'Luk pas', { type: 'button' })
      body = el('div')
      announcement = el('p', '', { role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true', 'data-announce': '' })
      errorStatus = el('p', '', { role: 'alert', 'aria-atomic': 'true' })
      frame.append(handle, close, rest.node, announcement, body, errorStatus); dialog.append(frame); root.append(dialog)
      unbind = bindDialog({ dialog, handle, close, trigger, document: doc, dismiss: () => { if (!dead) controller.close() },
        dismissLayer: () => {
          if (loeftVist) { loeftVist = null; render(); body.querySelector('[data-loeft-fremgang-knap]')?.focus(); return true }
          const help = body.querySelector('[data-exercise-help]')
          if (help?.open && help.contains(doc.activeElement)) return closeExerciseHelp(body)
          return closeExerciseHistory(body, doc.activeElement) || closeExerciseHelp(body)
        } })
    }
    const nextStep = JSON.stringify([s.selection.stamp, s.key, s.summary]), stepChanged = nextStep !== stepIdentity
    stepIdentity = nextStep
    const summary = s.summary ? sessionSummary(s.session, s.logs, p, clock.Date.now()) : null
    announcement.textContent = summary ? countText(summary)
      : [`${s.done} af ${s.total} sæt bekræftet`, messages[s.phase]].filter(Boolean).join('. ')
    errorStatus.textContent = s.error
    if (s.skip.message) announcement.textContent += `. ${s.skip.message}`
    // Ordre 4155: sæt i telefonens kø står synligt, til serveren har dem.
    const netWait = s.waitingForNet > 0 && (summary || s.phase !== 'queued')
    if (netWait) announcement.textContent += `. ${netWaitText(s.waitingForNet)}`
    // Marc 3. nov.: opsummeringskortet viser selv antallet; statuslinjen bliver kun for skaermlaesere.
    announcement.setAttribute('data-summary', summary ? '1' : '0')
    // Ordre 2879: er der ingen besked, er tællingen kun for skærmlæsere; "Sæt N af M" ved knappen er den ene synlige tælling.
    announcement.setAttribute('data-count-only', !summary && !messages[s.phase] && !s.skip.message ? '1' : '0')
    const focused = doc.activeElement, fieldName = focused?.getAttribute('data-field')
    const position = fieldName ? [focused.selectionStart, focused.selectionEnd] : null
    const detailsOpen = [...body.querySelectorAll('details')].filter(n => n.open).map(n => n.getAttribute('data-detail'))
    if (rpeStamp !== s.selection.stamp) { rpeStamp = s.selection.stamp; rpeShown = false; rpeClosedByUser = false }
    const rpeNode = body.querySelector('[data-detail="rpe"]')
    if (rpeNode && rpeShown && !rpeNode.open) rpeClosedByUser = true
    else if (rpeNode?.open && !rpeShown) rpeClosedByUser = false
    const hadBodyFocus = body.contains(focused)
    const focusedDetail = focused?.tagName?.toLowerCase() === 'summary' ? focused.parentElement?.getAttribute('data-detail') : null
    const detailFocus = !sameOverview && (focusedDetail === 'overview' || focusedDetail?.startsWith('overview-')) ? null : focusedDetail
    const approveFocus = focused?.getAttribute('class') === 'approve'
    const helpDismissFocus = focused?.getAttribute('data-help-dismiss') != null
    const stepFocus = focused?.getAttribute('data-step')
    const overviewFocus = sameOverview ? focused?.getAttribute('data-overview-focus') : null
    const oldBar = body.querySelector('[data-e2-plader]')?.querySelector('select')
    if (oldBar) plateBar = Number(oldBar.value)
    clearBlocks()
    body.replaceChildren()
    const showHistory = (parent, ex, detail) => {
      const active = () => {
        const current = controller.state()
        return !dead && current.open && current.selection.stamp === s.selection.stamp
      }
      const read = () => sessionHistoryProps(latest(), ex, clock.Date.now())
      // An error/loading snapshot must not advertise stale values as the last set.
      const previous = !p.exerciseLogsError && !p.exerciseLogsLoading ? lastSetLine(p, ex.id, clock.Date.now(), ex.name) : null
      cleanBlocks.push(mountExerciseHistory(parent, { detail, previous, read, active,
        open: !stepChanged && detailsOpen.includes(detail), aboutOpen: !stepChanged && detailsOpen.includes(`${detail}-about`) }))
    }
    // Ordre 4162: coachens opvarmningsøvelser står samlet øverst; passet åbner på første arbejdssæt.
    const first = nextSetInSession(s.session, [])
    const dailyWarmup = !summary && s.next?.setNumber === 1 && s.next.exercise.id === first?.exercise.id
    // Ordre 4234: øverst kun før første arbejdssæt; derefter er opvarmningen klaret og står nederst i passet.
    const warmupBlock = !summary && s.session.opvarmning?.length ? createWarmupBlock(doc, { session: s.session, storage: p.storage,
      readOnly: p.readOnly === true, onChange: () => { if (active()) render() } }) : null
    if (warmupBlock && dailyWarmup) body.append(warmupBlock)
    if (dailyWarmup) {
      const warm = el('details', null, { class: 'card', 'data-detail': 'warmup' })
      const mobility = mobilityPlan({ enabled: true, session: s.session })
      warm.append(el('summary', s.session.opvarmning?.length ? 'Mobilitet og opvarmningssæt' : mobility.kind === 'ready' ? 'Opvarmning (5-10 min)' : 'Opvarmningssæt'))
      if (mobility.kind === 'ready') warm.append(createMobilityPlan(doc, { enabled: true, session: s.session }))
      else if (mobility.kind === 'error') warm.append(el('p', 'Opvarmningen kunne ikke vises. Bed din coach kontrollere planen.', { role: 'alert' }))
      if (p.coachWarmupFailed === true) warm.append(el('p', COACH_WARMUP_FAILED, { class: 'muted', role: 'status' }))
      warm.append(createOpvarmning(doc, { enabled: true, firstWorkSet: { weight: parseInputNumber(s.input.weight) },
        coachSteps: coachWarmupSteps(p.coachWarmupTemplates, s.next.exercise.name) }))
      body.append(warm)
    }
    // Ordre 4366: ved et hovedløft står "Fremgang" i overskriftens linje (flyder til højre, så sættet og
    // Godkend ikke rykker ned); ét tryk viser løftets top set og e1RM pr. uge lige under overskriften.
    const loeft = !summary && s.next && typeof p.readHovedloeftFremgang === 'function' && p.athleteId
      ? HOVEDLOEFT_FAMILIER.find(f => f.key === hovedloeftFamilie(s.next.exercise.name)) : null
    if (loeftVist && loeftVist !== loeft?.key) loeftVist = null
    if (loeft) {
      // Åben står "Tilbage" samme sted, så frem og tilbage er ét tryk på samme plet.
      const aaben = loeftVist === loeft.key
      const knap = el('button', aaben ? 'Tilbage' : 'Fremgang', { type: 'button', class: 'loeft-fremgang-knap', 'data-loeft-fremgang-knap': loeft.key,
        'aria-expanded': String(aaben), 'aria-label': aaben ? `Tilbage til sættet fra fremgang i ${loeft.label}` : `Fremgang i ${loeft.label}: top set og e1RM pr. uge` })
      knap.addEventListener('click', action(() => {
        loeftVist = loeftVist === loeft.key ? null : loeft.key
        if (loeftVist && fremgangFor(p).status === 'idle') loadFremgang(p)
        else render()
        body.querySelector(loeftVist ? '[data-loeft-fremgang] h2' : '[data-loeft-fremgang-knap]')?.focus()
      }))
      body.append(knap)
    }
    body.append(el('h1', summary ? 'Opsummering af passet' : s.next?.exercise.name || s.session.title || 'Dagens pas', { tabindex: '-1', 'data-heading': '' }))
    if (loeft && loeftVist === loeft.key) body.append(createLoeftFremgang(doc, { state: fremgangFor(p), key: loeft.key, label: loeft.label,
      onBack: action(() => { loeftVist = null; render(); body.querySelector('[data-loeft-fremgang-knap]')?.focus() }) }))
    const videoFocus = !summary && s.next && typeof p.videoFocusFor === 'function' ? p.videoFocusFor(s.next.exercise.name, clock.Date.now()) : null
    if (videoFocus) body.append(el('p', `Coachens fokus: ${videoFocus}`, { class: 'muted', 'data-video-fokus': '' }))
    if (!summary) body.append(createSessionOverview(doc, { p, s, now: clock.Date.now(),
      active: () => active() && overviewStamp === overviewScope(latest(), controller.state()),
      returnToLog: () => {
        const input = body.querySelector('[data-field="weight"]')
        if (input && !input.disabled) input.focus()
        else body.querySelector('[data-heading]')?.focus()
      } }))
    // Ordre 4228: top set og e1RM pr. hovedløft over uger, ét tryk fra passet.
    // Ordre 4234: folden står under registreringen, så det aktuelle sæt og godkend står øverst.
    const fremgangFold = typeof p.readHovedloeftFremgang === 'function' && p.athleteId
      ? createFremgangFold(doc, { state: fremgangFor(p), onOpen: () => { if (!dead) loadFremgang(p) } }) : null
    // Ordre 4228: efter et loget top set i et hovedløft står ændringen mod sidste gang i én linje.
    const aendring = !p.exerciseLogsError && !p.exerciseLogsLoading
      ? topSetAendring({ logs: s.logs, exercises: s.session.exercises, history: p.lastSetsByName, now: clock.Date.now() }) : null
    if (aendring) body.append(el('p', aendring.tekst, { class: 'top-set-aendring', role: 'status', 'data-top-set-aendring': aendring.familie }))
    const skipped = s.logs.filter(row => row.skipped && s.session.exercises.some(ex =>
      ex.id === row.exercise_id && row.set_number > 0 && row.set_number <= ex.sets))
    if (skipped.length) {
      const status = el('section', null, { class: 'card', 'aria-label': 'Sprunget over', 'data-session-skips': '' })
      for (const row of skipped) {
        const ex = s.session.exercises.find(ex => ex.id === row.exercise_id), key = `${ex.id}_${row.set_number}`
        status.append(el('p', `${ex.name} · Sæt ${row.set_number}: Sprunget over`))
        if (p.readOnly !== true && typeof p.onUnskipSet === 'function') {
          const undo = el('button', `Fortryd spring over: ${ex.name}, sæt ${row.set_number}`, { type: 'button' })
          undo.disabled = s.skip.busy || !!p.pendingSessionAction || !!p.exerciseLogsLoading || !!p.exerciseLogsError
          undo.addEventListener('click', action(() => controller.unskipSet(key, s.selection.stamp)))
          status.append(undo)
        }
      }
      body.append(status)
    }
    // Ordre 4234: hvad "Alle sæt klaret" loggede. Ordre 4391: Fortryd er en lille knap i de 10 sekunder.
    const alleBesked = () => {
      const id = alle.senesteId(), b = id == null ? null : alle.besked(id)
      if (!b) return null
      const box = el('section', null, { class: 'card alle-saet-besked', 'aria-label': 'Alle sæt klaret' })
      box.append(el('p', b.tekst, { role: 'status', 'data-alle-saet-besked': id }))
      if (b.fortrydbar && typeof raa().onUnskipSet === 'function') {
        const undo = el('button', 'Fortryd', { type: 'button', class: 'step alle-saet-fortryd', 'data-alle-saet-fortryd': id,
          'aria-label': `Fortryd alle sæt klaret: ${b.antal} sæt` })
        undo.addEventListener('click', () => { if (!dead) alle.fortryd(id) })
        box.append(undo)
      }
      return box
    }
    const receipt = sessionRecordReceipt(p, s)
    if (receipt) body.append(el('p', receipt.text, { role: 'status', 'data-rekord-fejring': receipt.key, class: 'record-receipt' }))
    if (summary) {
      const card = el('section', null, { class: 'card', 'aria-label': 'Opsummering', 'data-session-summary': '' })
      card.append(el('p', countText(summary)))
      if (s.waitingForNet > 0) card.append(el('p', netWaitText(s.waitingForNet), { role: 'status', 'data-venter-paa-net': '' }))
      const records = new Map()
      for (const item of p.sessionRecordReceipts || []) {
        const valid = sessionRecordReceipt(p, s, item)
        if (valid && valid.key !== receipt?.key) records.set(valid.key, valid)
      }
      if (records.size) {
        const fold = el('details', null, { 'data-detail': 'session-records' })
        fold.append(el('summary', 'Rekorder i dette pas'))
        for (const item of records.values()) fold.append(el('p', item.text, { 'data-session-record': item.key }))
        card.append(fold)
      }
      const complete = summary.exercises.filter(ex => ex.total > 0 && ex.missing === 0 && ex.skipped === 0)
      const skippedOnly = summary.exercises.filter(ex => ex.missing === 0 && ex.skipped > 0)
      const missing = summary.exercises.filter(ex => ex.missing > 0)
      if (complete.length) card.append(el('h2', 'Øvelser med alle sæt klaret'))
      for (const ex of complete) card.append(el('p', ex.name))
      if (skippedOnly.length) {
        card.append(el('h2', 'Øvelser med sprungne sæt'))
        for (const ex of skippedOnly) card.append(el('p', `${ex.name}: ${ex.skipped} sæt sprunget over`))
      }
      if (missing.length) {
        card.append(el('h2', 'Øvelser med sæt tilbage'))
        for (const ex of missing) card.append(el('p', `${ex.name}: ${ex.missing} sæt tilbage`))
      }
      for (const ex of summary.exercises.filter(ex => ex.total === 0)) card.append(el('p', `${ex.name}: ingen planlagte sæt`))
      if (summary.highestRpe != null) card.append(el('p', `Højeste RPE i dag: ${summary.highestRpe}`))
      const comparisons = sessionComparisons(s.session, p.exerciseLogs, p, clock.Date.now(), s.logs)
      const compared = new Set(comparisons.map(item => item.exerciseId))
      const heavy = summary.exercises.filter((ex, index) => ex.heaviest && !compared.has(s.session.exercises[index].id))
      if (heavy.length) {
        card.append(el('h2', 'Tungeste sæt i dag'))
        for (const ex of heavy) card.append(el('p', `${ex.name}: ${ex.heaviest}`))
      }
      const comparison = sessionComparisonContent((...args) => historyElement(doc, ...args), comparisons)
      if (comparison) card.append(comparison)
      body.append(card)
      const besked = alleBesked()
      if (besked) body.append(besked)
      // Ordre 2980: er sidste sæt godkendt eller sprunget over, slutter passet med én vurdering (1 til 5).
      const rateOf = typeof p.rateSession === 'function' && !s.next && p.readOnly !== true && s.session.id != null
        ? ratingFor(p, s) : null
      const rating = rateOf && rateOf.state.status !== 'skipped' && !(rateOf.state.status === 'idle' && s.session.athlete_rating != null)
        ? createSessionRating(doc, { state: rateOf.state, action,
          onRate: value => rateOf.rate(value), onNote: text => { rateOf.state.note = text }, onNoteCommit: () => rateOf.commitNote(), onSkip: () => rateOf.skip() }) : null
      if (rating) body.append(rating)
      if (s.next) {
        const resume = el('button', 'Fortsæt passet', { type: 'button' })
        resume.addEventListener('click', action(() => controller.resume())); body.append(resume)
      }
      // Ordre 2729: et pas afsluttet før tid kan lukkes med ét tryk; de usete sæt skrives som sprunget over.
      if (s.skip.showRest) {
        const rest = el('button', `Spring resten over (${s.skip.restCount} sæt)`, { type: 'button', 'data-session-skip-rest': '' })
        rest.disabled = !s.skip.canRest
        rest.addEventListener('click', action(() => controller.skipRest(s.selection.stamp))); body.append(rest)
      }
      if (s.skip.message) body.append(el('p', s.skip.message, { role: 'status' }))
    }
    const timer = el('p', '', { role: 'timer', 'aria-label': 'Pause mellem sæt', 'aria-live': 'off' })
    body.append(timer)
    // A rerender transfers the display subscriber and disposes the previous interval.
    stopTimer?.(); lastPause = p.restPause
    // Marc 3. nov.: one rest display only. When the rest timer shows, the planned pause line hides.
    // Ordre 2033f: har atleten skjult pausetimeren under Mig, vises hverken uret eller pauselinjen.
    stopTimer = watchRest(lastPause, n => { timer.textContent = n > 0 ? `Pause: ${n} ${antalOrd(n, 'sekund', 'sekunder')}` : ''; timer.hidden = !(n > 0) || !rest.node.hidden || p.restTimerHidden === true }, clock)
    if (s.next && !summary) {
      const n = s.next, ex = n.exercise, key = s.key
      // Ordre 2033f: saetlinjen faar plads til det lille film-link ved siden af teksten.
      const setLine = el('p', `Sæt ${n.setNumber} af ${n.totalSets}`, { class: 'muted' })
      const setRow = el('div', null, { class: 'set-row' })
      setRow.append(setLine); body.append(setRow)
      // Ordre 4155: mærket står under "Sæt N af M", så længe der er sæt i telefonens kø.
      const waiting = Math.max(s.waitingForNet || 0, s.phase === 'queued' ? 1 : 0)
      if (waiting) body.append(el('p', netWaitText(waiting), { class: 'hint', role: 'status', 'data-venter-paa-net': '' }))
      // Ordre 4234: "Alle sæt klaret" logger resten af øvelsen med planens tal; beskeden viser, hvad der logges.
      const mangler = p.readOnly === true || typeof p.onLogSet !== 'function' ? []
        : alleSaetForOevelse(ex, p.exerciseLogs, p.parsePlannedRpe)
      if (mangler.length && !alle.fortrydbar(ex.id) && !['gemmer', 'fortrydes'].includes(alle.status(ex.id))) {
        const knap = el('button', 'Alle sæt klaret', { type: 'button', class: 'alle-saet', 'data-alle-saet-klaret': ex.id,
          'aria-label': `Alle sæt klaret: ${ex.name}, ${mangler.length} sæt med planens tal` })
        knap.disabled = s.skip.busy || !['idle', 'error'].includes(s.phase) || !!p.pendingSessionAction || !!p.exerciseLogsLoading || !!p.exerciseLogsError
        knap.addEventListener('click', action(() => alle.tryk(ex, alleSaetForOevelse(ex, latest().exerciseLogs, latest().parsePlannedRpe))))
        setRow.append(knap)
      }
      const besked = alleBesked()
      if (besked) body.append(besked)
      // Ordre 4209: det netop loggede sæt og under det forslaget til næste sæt ud fra RPE; uden RPE intet.
      const naeste = sessionForslag(p, ex)?.kind === 'smerte' || typeof p.parsePlannedRpe !== 'function' ? null
        : naesteSaetForslag({ logs: s.logs, next: n, targetRpe: p.parsePlannedRpe(ex.intensity) })
      if (naeste) {
        const l = naeste.log, box = el('section', null, { class: 'card naeste-saet', 'aria-label': 'Forslag til næste sæt' })
        box.append(el('p', `Sæt ${l.set_number}: ${planKg(l.weight)} kg × ${l.reps_completed} · RPE ${planKg(naeste.fromRpe)}`, { class: 'muted', 'data-loget-saet': '' }),
          el('p', `Forslag til sæt ${naeste.setNumber}: ${planKg(naeste.weight)} kg`, { class: 'naeste-forslag', 'data-naeste-saet-forslag': '' }),
          el('p', `Ud fra RPE ${planKg(naeste.fromRpe)} mod planens RPE ${planKg(naeste.targetRpe)}, rundet til 2,5 kg.`, { class: 'hint' }))
        const busyNow = s.skip.busy || !['idle', 'error'].includes(s.phase)
        if (p.readOnly !== true && parseInputNumber(s.input.weight) !== naeste.weight) {
          const brug = el('button', `Brug ${planKg(naeste.weight)} kg`, { type: 'button', class: 'step', 'data-brug-forslag': '' })
          brug.disabled = busyNow
          brug.addEventListener('click', action(() => controller.edit(key, 'weight', String(naeste.weight), s.selection.stamp)))
          box.append(brug)
        }
        body.append(box)
      }
      const groupView = mountSupersetView(body, { enabled: true, exercises: s.session.exercises,
        compact: true, currentExerciseId: ex.id })
      cleanBlocks.push(() => groupView.dispose())
      // Keep the optional ramp before the plan so registration follows the compact plan directly.
      // Later exercises keep their own ramp. The first exercise shares the daily fold.
      if (n.setNumber === 1 && !dailyWarmup) {
        const warm = el('details', null, { class: 'card', 'data-detail': 'warmup' })
        warm.append(el('summary', 'Opvarmningssæt'), ...(p.coachWarmupFailed === true ? [el('p', COACH_WARMUP_FAILED, { class: 'muted', role: 'status' })] : []), createOpvarmning(doc, {
          enabled: true, firstWorkSet: { weight: parseInputNumber(s.input.weight) },
          coachSteps: coachWarmupSteps(p.coachWarmupTemplates, ex.name)
        }))
        body.append(warm)
      }
      const plan = el('section', null, { class: 'card plan-card', 'aria-label': 'Planlagt belastning' })
      if (!given(ex.reps)) plan.append(el('p', 'Gentagelser mangler i planen. Bed din coach rette øvelsen.', { role: 'alert' }))
      const prescription = [given(ex.reps) ? `${ex.reps} ${antalOrd(ex.reps, 'gentagelse', 'gentagelser')}` : null,
        given(ex.recommended_weight) ? `${planKg(ex.recommended_weight)} kg` : null,
        given(ex.intensity) ? intensityLine(ex.intensity) : null].filter(Boolean)
      if (prescription.length) plan.append(el('p', prescription.join(' · '), { class: 'plan' }))
      body.append(plan)
      const tempo = mountTempoView(plan, { enabled: true, ...sessionPrescription(ex), compact: true })
      cleanBlocks.push(() => tempo.dispose())
      showHistory(plan, ex, 'exercise-history-current')
      // Ordre 2093: appens forslag eller Marcs rolige smertelinje; uden data intet.
      const forslag = sessionForslag(p, ex)
      if (forslag) for (const line of forslag.lines) plan.append(el('p', line, forslag.kind === 'smerte'
        ? { class: 'muted', role: 'status', 'data-testid': 'smerte-besked', 'data-forslag': 'smerte' }
        : { class: 'muted', 'data-forslag': 'forslag' }))
      if (ex.note) plan.append(el('p', `Coachens fokus: ${ex.note}`))
      const help = createExerciseHelp(doc, ex.name)
      if (help) plan.append(help)
      if (p.readOnly !== true) {
        const form = el('form', null, { class: 'card registration-card', 'aria-label': 'Registrer sæt' }), fields = el('div', null, { class: 'fields' }), inputs = {}
        const busy = s.skip.busy || !['idle', 'error'].includes(s.phase)
        // Marc 3. nov.: same one-tap controls as the old Dagens pas, placed right at their field:
        // "−2,5 [vægt] +2,5", "−1 [reps] +1", and the RPE buttons directly under the RPE field.
        const set = action((name, value) => controller.edit(key, name, value, s.selection.stamp))
        // Read the live value at tap time, so repeated taps add up even before a rerender.
        const now = name => controller.state().input?.[name] ?? inputs[name].value
        const tap = (text, label, run, cls = 'step', id = label) => {
          const b = el('button', text, { type: 'button', class: cls, 'aria-label': label, 'data-step': id })
          b.disabled = busy; b.addEventListener('click', action(run)); return b
        }
        const stepButtons = {
          weight: [['−2,5', '2,5 kg mindre', v => stepWeight(v, -2.5), 'weight-down'], ['+2,5', '2,5 kg mere', v => stepWeight(v, 2.5), 'weight-up']],
          reps: [['−1', '1 gentagelse mindre', v => stepReps(v, -1), 'reps-down'], ['+1', '1 gentagelse mere', v => stepReps(v, 1), 'reps-up']]
        }
        for (const [name, label, mode] of [['weight', 'Vægt i kg', 'decimal'], ['reps', 'Gentagelser', 'numeric'], ['rpe', 'Oplevet RPE (valgfri)', 'decimal']]) {
          const lab = el('label', label), input = el('input', null, { type: 'text', inputmode: mode, 'data-field': name })
          // u8c: vægt og RPE vises med dansk komma; det gemte tal læses med parseInputNumber.
          input.value = name === 'reps' ? String(s.input[name]) : planKg(s.input[name]); input.disabled = busy
          input.addEventListener('input', action(() => controller.edit(key, name, input.value, s.selection.stamp)))
          inputs[name] = input
          if (stepButtons[name]) {
            // The input stays directly inside its own label; the buttons sit on either side of it.
            const [down, up] = stepButtons[name]
            const line = el('div', null, { class: 'stepper-line' })
            lab.append(input)
            line.append(tap(down[0], down[1], () => set(name, down[2](now(name))), 'step', down[3]), lab,
              tap(up[0], up[1], () => set(name, up[2](now(name))), 'step', up[3]))
            fields.append(line)
            if (name === 'weight' && s.asLast) fields.append(el('p', 'Som sidst: vægten fra sidste gang. Tjek den, før du trykker.', { class: 'as-last', 'data-as-last': 'true' }))
            if (name === 'weight' && !s.asLast && plannedWeight(ex) == null && lastWeightByName(p, ex.name) == null) fields.append(el('p', NO_WEIGHT_LINE, { class: 'hint', 'data-no-plan-weight': 'true' }))
            if (name === 'weight') {
              const plates = el('details', null, { 'data-detail': 'plates', class: 'plate-tool' })
              plates.append(el('summary', 'Skiver'))
              let disposePlates = null
              const toggle = () => {
                if (plates.open && !disposePlates) disposePlates = mountPlateCalculator(plates,
                  { weight: controller.state().input.weight, barWeightKg: plateBar })
                else if (!plates.open && disposePlates) {
                  plateBar = Number(plates.querySelector('select')?.value || 20)
                  disposePlates(); disposePlates = null
                }
              }
              // Enter in the read-only calculator must never approve the work set.
              plates.addEventListener('keydown', event => { if (event.key === 'Enter' && event.target?.tagName?.toLowerCase() === 'input') event.preventDefault() })
              plates.addEventListener('toggle', toggle)
              cleanBlocks.push(() => { plates.removeEventListener('toggle', toggle); disposePlates?.() })
              plates.open = !stepChanged && detailsOpen.includes('plates'); toggle()
              fields.append(plates)
            }
            continue
          } else {
            lab.append(input)
            const rpeRow = el('div', null, { class: 'rpe-row', role: 'group', 'aria-label': 'Vælg RPE' })
            for (const v of ['6', '6.5', '7', '7.5', '8', '8.5', '9', '9.5', '10']) {
              const shown = v.replace('.', ',')
              const b = tap(shown, `RPE ${shown}`, () => set('rpe', String(now('rpe')) === v ? '' : v), 'rpe', `rpe-${v}`)
              b.setAttribute('aria-pressed', String(String(s.input.rpe) === v)); rpeRow.append(b)
            }
            const rpe = el('details', null, { 'data-detail': 'rpe' })
            rpe.append(el('summary', given(s.input.rpe)
              ? `Oplevet anstrengelse (RPE): ${String(s.input.rpe).replace('.', ',')}`
              : 'Tilføj oplevet anstrengelse (RPE)'), lab, rpeRow,
            el('p', 'RPE er, hvor hårdt sættet føles, fra 0 til 10 (10 er maks). Det er valgfrit og kan stå tomt.', { class: 'hint' }))
            fields.append(rpe)
          }
        }
        form.append(el('h2', 'Dit sæt'), fields, el('p', 'Skriv 0 kg ved en øvelse uden ekstra vægt.', { class: 'hint' }))
        // Ordre 4391: den faste knap godkender altid næste sæt; Fortryd efter "Alle sæt klaret" står for sig (4244 er afløst).
        const approve = el('button', s.phase === 'queued' ? 'Venter på net' : busy ? 'Afventer svar' : s.approveLabel, { type: 'submit', class: 'approve' })
        approve.disabled = busy
        form.addEventListener('submit', e => {
          e.preventDefault()
          if (!active()) return false
          return controller.approve(key, { ...s.input, ...Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, v.value])) }, s.selection.stamp)
        })
        form.append(createSetNote(doc, { value: s.note, disabled: busy,
          onChange: action(value => controller.editNote(key, value, s.selection.stamp)) }), approve)
        // U11: film sættet direkte fra passet. Passet er en modal dialog i browserens øverste lag, så
        // intet kan ligge over den; passet lukkes først (sættene er gemt) og åbnes igen med ét tryk.
        // Ordre 1610v (Marc 17. nov.: "mangler en tydeligere måde"): knappen står ved øvelsen, lige
        // før registreringen, ikke under Godkend.
        // Ordre 2033f (Marc 23. nov.: "film dette set knappen er under alle set"): den store knap staar
        // kun ved oevelsens foerste saet, der ikke er registreret eller sprunget over. Ved de naeste saet
        // staar et lille link i saetlinjen, saa et andet saet stadig kan filmes uden ekstra skaerm.
        if (typeof p.onFilmSet === 'function') {
          const filmedBefore = (s.logs || []).some(l => l.exercise_id === ex.id)
          const film = el('button', 'Film sættet', filmedBefore
            ? { type: 'button', class: 'film-set-link', 'data-u11-film': '', 'aria-label': `Film sættet, sæt ${n.setNumber}` }
            : { type: 'button', class: 'film-set', 'data-u11-film': '' })
          // Ordre 4154: videosiden får sættet med, så øvelsen er valgt, og passet kan vise det sendte klip.
          film.addEventListener('click', action(() => { controller.close(); p.onFilmSet({ exerciseId: ex.id, exerciseName: ex.name, setNumber: n.setNumber }) }))
          if (filmedBefore) setRow.append(film)
          else body.append(film)
          const sendt = typeof p.filmSendt === 'function' ? p.filmSendt(ex.id) : ''
          if (sendt) body.append(el('p', sendt, { class: 'hint', role: 'status', 'data-film-sendt': '' }))
        }
        body.append(form)
        if (typeof p.onSkipSet === 'function' || typeof p.onSkipExercise === 'function') {
          const skip = el('section', null, { class: 'card', 'aria-label': 'Spring over', 'data-session-skip-actions': '' })
          const add = (label, enabled, run) => {
            const button = el('button', label, { type: 'button' })
            button.disabled = !enabled
            button.addEventListener('click', action(run)); skip.append(button)
          }
          if (typeof p.onSkipSet === 'function') add('Spring sættet over', s.skip.canSet,
            () => controller.skipSet(key, s.selection.stamp))
          if (typeof p.onSkipExercise === 'function') {
            if (s.skip.confirm) {
              skip.append(el('p', `Spring de ${s.skip.count} resterende sæt i ${ex.name} over? Allerede registrerede sæt bevares.`))
              add('Ja, spring resten af øvelsen over', s.skip.canExercise,
                () => controller.skipExercise(key, s.selection.stamp))
              add('Annuller spring over', true, () => controller.cancelSkip())
            } else add('Spring øvelsen over', s.skip.canExercise, () => controller.requestSkip(key, s.selection.stamp))
          }
          if (s.skip.message) skip.append(el('p', s.skip.message, { role: 'status' }))
          body.append(skip)
        }
      }
    }
    if (fremgangFold) body.append(fremgangFold)
    if (warmupBlock && !dailyWarmup) body.append(warmupBlock)
    if (!summary) {
      const finish = el('button', 'Afslut pas', { type: 'button' })
      finish.addEventListener('click', action(() => controller.finish())); body.append(finish)
    }
    const history = el('details', null, { class: 'card', 'data-detail': 'history' })
    history.append(el('summary', 'Hele passet og klarede sæt'))
    const grouping = sessionGroupsForDisplay(s.session.exercises)
    for (const [index, ex] of (s.session.exercises || []).entries()) {
      const group = grouping.groups.find(group => group.kind !== 'single' && group.members[0].exerciseId === ex.id)
      if (group) history.append(el('h2', group.label))
      history.append(el('h2', ex.name))
      if (given(ex.sets) && given(ex.reps)) history.append(el('p', `${ex.sets} × ${ex.reps}`))
      showHistory(history, ex, `exercise-history-${index}`)
      for (const log of s.logs.filter(l => l.exercise_id === ex.id).slice().sort((a, b) => a.set_number - b.set_number))
        history.append(el('p', `Sæt ${log.set_number}: ${log.skipped ? 'Sprunget over' : `${planKg(present(log.weight))} kg, ${present(log.reps_completed)} gent.${given(log.rpe_actual) && !erAntagetSaet(log) ? `, RPE ${planKg(log.rpe_actual)}` : ''}`}`))
    }
    body.append(history)
    // Ordre 2632 (Marc 3. nov.): RPE-tallene står åbne som standard, så RPE 8 koster ét tryk; atleten kan stadig folde dem sammen.
    const rpeAuto = !rpeClosedByUser
    for (const node of body.querySelectorAll('details')) {
      const detail = node.getAttribute('data-detail')
      const overview = detail === 'overview' || detail?.startsWith('overview-')
      node.open = (detail === 'rpe' && (given(s.input.rpe) || rpeAuto)) ||
        ((overview ? sameOverview : !stepChanged) && detailsOpen.includes(detail))
    }
    rpeShown = body.querySelector('[data-detail="rpe"]')?.open === true && !given(s.input.rpe)
    const replacement = fieldName ? body.querySelector(`[data-field="${fieldName}"]`) : null
    const stepReplacement = stepFocus ? body.querySelector(`[data-step="${stepFocus}"]`) : null
    const stepAvailable = node => {
      if (!node || node.disabled || node.hidden) return false
      let child = node, parent = node.parentElement
      while (parent && parent !== body) {
        if (parent.hidden || (parent.tagName?.toLowerCase() === 'details' && !parent.open && child.tagName?.toLowerCase() !== 'summary')) return false
        child = parent; parent = parent.parentElement
      }
      return true
    }
    const overviewReplacement = overviewFocus ? body.querySelector(`[data-overview-focus="${overviewFocus}"]`) : null
    if (stepAvailable(overviewReplacement)) overviewReplacement.focus()
    else if (stepChanged) body.querySelector('[data-heading]')?.focus()
    else if (replacement && !replacement.disabled) {
      replacement.focus(); if (position[0] != null && typeof replacement.setSelectionRange === 'function') replacement.setSelectionRange(...position)
    } else if (stepAvailable(stepReplacement)) stepReplacement.focus()
    else if (helpDismissFocus && stepAvailable(body.querySelector('[data-help-dismiss]'))) body.querySelector('[data-help-dismiss]').focus()
    else if (detailFocus) body.querySelector(`[data-detail="${detailFocus}"] summary`)?.focus()
    else if (approveFocus && !body.querySelector('.approve')?.disabled) body.querySelector('.approve')?.focus()
    else if (hadBodyFocus) body.querySelector('[data-heading]')?.focus()
  }
  render()
  return { update: () => { if (!dead) controller.refresh() }, controller,
    dispose() {
      if (dead) return
      dead = true; renderVersion++; controller.dispose()
      rest.dispose(); tearDown(); trigger.removeEventListener('click', start); root.replaceChildren(); root.classList.remove('e2-session')
    } }
}
