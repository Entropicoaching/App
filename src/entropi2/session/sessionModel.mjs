import { findDagensPas, nextSetInSession, sessionSetTotal, sessionLoggedCount } from '../../nextSet.js'
import { inputInteger, parseInputNumber, optionalInput } from '../../inputValues.js'
import { fixedRepsEntry } from '../../fixedRepsEntry.js'
import { parseRepsPrescription } from '../../repsPrescription.js'
import { noteValue, withSetNote } from './noter/noteModel.mjs'
import { calcWarmupSets } from '../../warmup.js'
import { plannedWeight } from '../u6/planWeight.mjs'
import { lastWeightByName } from './sessionHistory.mjs'
import { sessionForslag } from './sessionForslag.mjs'

// Existing weeks are the program: fetchProgram reads weeks/sessions/exercises.
// Include prescriptions, order and comments so a retained click cannot write an old plan.
const plan = week => [week?.id, week?.athlete_id, week?.program_id, week?.block_id,
  (week?.sessions || []).map(s => [s.id, s.title, s.session_order,
    (s.exercises || []).map(e => [e.id, e.name, e.exercise_order, e.sets, e.reps,
      e.intensity, e.recommended_weight, e.note, e.tempo, e.restSeconds])])]
export function programStamp(p) {
  if (p.enabled !== true || !p.athleteId || p.programError || p.offlineSnapshotAt != null || !p.currentWeek?.id) return null
  const week = p.allWeeks?.find(w => w.id === p.currentWeek.id)
  if (!week || JSON.stringify(plan(week)) !== JSON.stringify(plan(p.currentWeek))) return null
  if (week.athlete_id != null && week.athlete_id !== p.athleteId) return null
  return JSON.stringify([p.athleteId, (p.allWeeks || []).map(plan), week.id])
}
export const setKey = n => n ? `${n.exercise.id}_${n.setNumber}` : null
export const rowFor = (p, key) => (p.exerciseLogs || []).find(l =>
  `${l.exercise_id}_${l.set_number}` === key && (l.athlete_id == null || l.athlete_id === p.athleteId))
const parked = (p, key) => (p.parkedSets || []).some(s => `${s.exerciseId}_${s.setNumber}` === key)
const queued = (p, key) => (p.pendingSyncKeys || []).includes(key)
export function sessionInput(input = {}) {
  const weight = parseInputNumber(input.weight), reps = inputInteger(input.reps)
  const rpe = optionalInput(input.rpe) ? null : parseInputNumber(input.rpe)
  if (weight == null || reps == null || reps < 1 || (!optionalInput(input.rpe) && (rpe == null || rpe > 10))) return null
  return { ...input, weight: String(weight), reps: String(reps), rpe: rpe == null ? '' : String(rpe),
    rpe_source: rpe == null ? null : 'athlete' }
}
// Only earlier confirmed sets of this exact program exercise can supply a pair.
// RPE and notes describe an effort; they are never copied into another set.
export function setSuggestion(p, n, logs = p.exerciseLogs || []) {
  if (p.enabled !== true || !p.athleteId || !n) return { weight: '', reps: '', label: null }
  const previous = (p.exerciseLogsError || p.exerciseLogsLoading ? [] : logs).filter(row => row.exercise_id === n.exercise.id &&
    Number.isInteger(row.set_number) && row.set_number > 0 && row.set_number < n.setNumber &&
    !row.skipped && !row._optimistic && (row.athlete_id == null || row.athlete_id === p.athleteId) &&
    !queued(p, `${row.exercise_id}_${row.set_number}`) && !parked(p, `${row.exercise_id}_${row.set_number}`))
    .sort((a, b) => b.set_number - a.set_number)
    .map(row => sessionInput({ weight: row.weight, reps: row.reps_completed, rpe: '' })).find(Boolean)
  // U11: et interval som "4-6" udfylder det laveste tal, som det gamle dagens-pas-kort gjorde.
  // Ellers gav første tryk på Godkendt en fejl i hvert første sæt. Tekst som AMRAP kræver stadig indtastning.
  const range = parseRepsPrescription(n.exercise.reps)
  if (previous) return { weight: previous.weight, reps: previous.reps, label: 'Som sidste sæt' }
  // Ordre 3839: uden planvægt og uden appens forslag får første sæt sidste gangs vægt; reps følger kun planen.
  const last = plannedWeight(n.exercise) == null && !sessionForslag(p, n.exercise) ? lastWeightByName(p, n.exercise.name) : null
  return last != null ? { weight: last, reps: fixedRepsEntry(n.exercise.reps) ?? (range.type === 'range' && range.min > 0 ? String(range.min) : ''), label: 'Som sidst' }
    : { weight: n.exercise.recommended_weight ?? '', reps: fixedRepsEntry(n.exercise.reps) ?? (range.type === 'range' && range.min > 0 ? String(range.min) : ''), label: 'Som planlagt' }
}
export function quickSetLabel(input, suggestion) {
  const entered = sessionInput(input), proposed = sessionInput({ ...suggestion, rpe: '' })
  return entered && proposed && entered.weight === proposed.weight && entered.reps === proposed.reps
    ? suggestion.label : 'Godkendt'
}
export function defaults(p, n, suggestion = setSuggestion(p, n), edited = new Set()) {
  const key = setKey(n), pending = queued(p, key) ? rowFor(p, key) : null
  // Reloaded queue overlays carry the approved values; never show plan defaults
  // as if they were the values waiting to reach the server.
  const input = { ...(pending ? { weight: pending.weight, reps: pending.reps_completed,
    rpe: pending.rpe_actual ?? '', note: pending.note ?? '' } : {}), ...(p.logInputs?.[key] || {}) }
  const given = v => v != null && String(v).trim() !== ''
  // Host placeholders may be empty, but a field cleared here is an explicit edit.
  return { ...input, weight: edited.has('weight') || given(input.weight) ? input.weight : suggestion.weight,
    reps: edited.has('reps') || given(input.reps) ? input.reps : suggestion.reps, rpe: input.rpe ?? '' }
}
export function warmup(n, input) {
  const w = parseInputNumber(input?.weight)
  // The existing formula distributes integer increments. Keep extreme finite
  // user input out of its decrement loop once centi-kg arithmetic is unsafe.
  return w == null || !n || !Number.isSafeInteger(Math.round(w * 100)) ? [] : calcWarmupSets(w, n.exercise.reps, n.exercise.name)
}

export function createSessionController(latest, changed = () => {}) {
  let selection = null, open = false, finished = false, error = '', dead = false, lifetime = 0
  const writes = new Map(), notes = new Map(), edits = new Map()
  // Ordre 3086: sæt gemmes i baggrunden, ét ad gangen og i den rækkefølge, atleten trykkede.
  let chain = Promise.resolve(), order = 0, queueLength = 0
  let feelingScope = null, feelingDraft = {}, skipConfirm = null, skipWrite = null
  // Ordre 3645: indtil passet har set én gyldig læsning af sæt-loggen, er en tom liste ikke "intet logget".
  // Godkendt ville ellers sende sæt 1 igen, og skriveren overskriver serverens sæt 1 (lookupFirst).
  // Senere genhentninger beholder den kendte liste, så de bremser ikke næste sæt.
  let logsKnown = null, logsWait = ''
  function logsReady(p) {
    const stamp = programStamp(p)
    if (stamp && !p.exerciseLogsLoading && !p.exerciseLogsError) {
      logsKnown = stamp
      if (logsWait && error === logsWait) error = ''
      logsWait = ''
    }
    return stamp != null && logsKnown === stamp
  }
  function confirmed(p) {
    return (p.exerciseLogs || []).filter(l => !l._optimistic &&
      !queued(p, `${l.exercise_id}_${l.set_number}`) && !parked(p, `${l.exercise_id}_${l.set_number}`) &&
      (l.athlete_id == null || l.athlete_id === p.athleteId) &&
      writes.get(`${programStamp(p)}:${l.exercise_id}_${l.set_number}`)?.phase !== 'saving')
  }
  // A cancelled set returns to not done; the approved numbers stay in its fields.
  function cancel(write) {
    if (writes.get(`${write.stamp}:${write.key}`) === write) writes.delete(`${write.stamp}:${write.key}`)
    write.phase = 'cancelled'
    if (dead) return
    const { weight, reps, rpe = '', note } = write.input
    try { latest().setLogInputs?.(prev => ({ ...prev, [write.key]: { ...(prev?.[write.key] || {}), weight, reps, rpe, ...(note != null ? { note } : {}) } })) } catch { /* Fields fall back to the plan. */ }
    changed()
  }
  function saving(p) {
    const stamp = programStamp(p)
    return [...writes.values()].filter(w => w.phase === 'saving' && w.row && w.stamp === stamp).map(w => w.row)
  }
  // Ordre 4155: et sæt i telefonens kø er klaret for atleten, så næste sæt kan logges uden net.
  // Det er stadig ikke bekræftet: done, vurdering og opsummering tæller kun serverens rækker.
  function lastWaiting(session, net) {
    let last = null
    for (const ex of session.exercises || []) for (let setNumber = 1; setNumber <= (ex.sets || 0); setNumber++)
      if (net.some(l => l.exercise_id === ex.id && l.set_number === setNumber)) last = { exercise: ex, setNumber, totalSets: ex.sets }
    return last
  }
  function waitingForNet(p, session) {
    if (!session) return []
    const stamp = programStamp(p), own = l => l.athlete_id == null || l.athlete_id === p.athleteId
    // Spring over uden net venter som før på sin egen bekræftelse (skipBusy).
    const out = (p.exerciseLogs || []).filter(l => own(l) && !l.skipped && queued(p, `${l.exercise_id}_${l.set_number}`))
    for (const w of writes.values()) if (w.phase === 'queued' && w.row && w.stamp === stamp && queued(p, w.key) &&
      !out.some(l => l.exercise_id === w.row.exercise_id && l.set_number === w.row.set_number)) out.push(w.row)
    return out.filter(l => session.exercises.some(ex => ex.id === l.exercise_id && l.set_number >= 1 && l.set_number <= (ex.sets || 0)))
  }
  function resolve(p) {
    if (dead || !selection || selection.stamp !== programStamp(p)) return null
    return p.allWeeks.find(w => w.id === selection.weekId)?.sessions?.find(s => s.id === selection.sessionId) || null
  }
  function status(p, key) {
    const entry = writes.get(`${programStamp(p)}:${key}`)
    if (entry?.phase === 'saving') return 'saving'
    // Ordre 3814: et parkeret sæt er en skrivefejl. Godkend og Spring over prøver igen.
    if (parked(p, key) || entry?.phase === 'parked') return 'error'
    if (queued(p, key)) return 'queued'
    const row = rowFor(p, key)
    if (row && !row._optimistic) {
      // Ordre 3670: værtens række har bekræftet sættet, så posten er brugt. Forsvinder rækken senere
      // (coach sletter, fortryd fra Program), er sættet frit igen i stedet for at stå som "waiting".
      if (entry) writes.delete(`${programStamp(p)}:${key}`)
      return 'saved'
    }
    if (entry?.phase === 'queued') return 'queued'
    if (row?._optimistic) return 'waiting'
    if (entry?.phase === 'error' || (entry && p.setConfirm?.[key] === 'error')) return 'error'
    return entry ? 'waiting' : 'idle'
  }
  // Void handlers confirm nothing. Only current host rows/queue own the result.
  function skipBusy(p) {
    if (!skipWrite || skipWrite.stamp !== programStamp(p)) return false
    if (skipWrite.phase === 'saving') return true
    if (skipWrite.phase === 'error') return false
    // Ordre 3814: et parkeret spring venter ikke længere; pladsen står som fejl og kan prøves igen.
    if (skipWrite.keys.some(key => parked(p, key))) { skipWrite = null; return false }
    if (p.exerciseLogsLoading || p.exerciseLogsError) return true
    const matched = skipWrite.keys.every(key => skipWrite.undo
      ? !rowFor(p, key) && !queued(p, key) && !parked(p, key)
      : rowFor(p, key)?.skipped === true && status(p, key) === 'saved')
    if (!matched) return true
    // Confirmation belongs to this operation, not to all future rows on its keys.
    skipWrite = null
    return false
  }
  function skipAllowed(p, s) {
    return p.readOnly !== true && !p.onHoliday && !p.programLoading &&
      !p.exerciseLogsLoading && !p.exerciseLogsError && !p.pendingSessionAction &&
      s.open && !s.summary && !!s.next && !skipBusy(p) &&
      !rowFor(p, s.key) && ['idle', 'error'].includes(s.phase) &&
      ![...writes.values()].some(w => w.phase === 'saving')
  }
  function remaining(p, ex) {
    return Array.from({ length: ex.sets || 0 }, (_, i) => `${ex.id}_${i + 1}`).filter(key => !rowFor(p, key))
  }
  function exerciseReady(p, s) {
    // A queued delete without a row is still occupied. The existing host must
    // not include that slot in its remaining-set selection.
    return remaining(p, s.next.exercise).every(key => ['idle', 'error'].includes(status(p, key)))
  }
  const confirmation = (p, s) => JSON.stringify([s.selection?.stamp, s.key, s.next ? remaining(p, s.next.exercise) : []])
  async function writeSkip(expected, stamp, kind) {
    const p = latest(), s = state(), undo = kind === 'undo'
    const ex = undo ? s.session?.exercises.find(ex =>
      Array.from({ length: ex.sets || 0 }, (_, i) => `${ex.id}_${i + 1}`).includes(expected)) : s.next?.exercise
    const row = rowFor(p, expected)
    if (dead || !s.open || stamp !== s.selection?.stamp || !ex || p.readOnly === true ||
        p.onHoliday || p.programLoading || p.exerciseLogsLoading || p.exerciseLogsError ||
        p.pendingSessionAction || skipBusy(p) || [...writes.values()].some(w => w.phase === 'saving')) return false
    if (undo ? !row?.skipped || status(p, expected) !== 'saved'
      : !skipAllowed(p, s) || expected !== s.key || (kind === 'exercise' &&
        (skipConfirm !== confirmation(p, s) || !exerciseReady(p, s)))) return false
    const callback = undo ? p.onUnskipSet : kind === 'exercise' ? p.onSkipExercise : p.onSkipSet
    if (typeof callback !== 'function' || (!undo && typeof p.parsePlannedRpe !== 'function')) return false
    const keys = undo || kind === 'set' ? [expected] : remaining(p, ex)
    const write = { stamp, keys, undo, phase: 'saving' }, startedIn = lifetime
    skipWrite = write; skipConfirm = null; error = ''; changed()
    const valid = () => !dead && lifetime === startedIn && resolve(latest()) &&
      state().open && state().selection?.stamp === stamp && latest().readOnly !== true &&
      !latest().onHoliday && !latest().programLoading && !latest().exerciseLogsLoading &&
      !latest().exerciseLogsError && !latest().pendingSessionAction &&
      (undo || (!state().summary && state().key === expected)) &&
      (kind !== 'exercise' || JSON.stringify(remaining(latest(), ex)) === JSON.stringify(keys)) &&
      keys.every(key => undo ? rowFor(latest(), key)?.skipped && status(latest(), key) === 'saved'
        : !rowFor(latest(), key) && ['idle', 'error'].includes(status(latest(), key)))
    try {
      const planned = undo || kind === 'exercise' ? null : p.parsePlannedRpe(ex.intensity)
      if (!valid()) { if (skipWrite === write) skipWrite = null; if (!dead) changed(); return false }
      const current = latest()
      const result = await (undo ? current.onUnskipSet(ex.id, row.set_number)
        : kind === 'exercise' ? current.onSkipExercise(ex)
          : current.onSkipSet(ex.id, s.next.setNumber, planned))
      // Ordre 3814: et spring, værten parkerede, er en fejl som false.
      write.phase = result === false || keys.some(key => parked(latest(), key)) ? 'error' : 'settled'
    } catch { write.phase = 'error' }
    if (dead || lifetime !== startedIn || !resolve(latest()) || skipWrite !== write) return false
    if (write.phase === 'error') error = 'Handlingen kunne ikke bekræftes. Kontrollér sættene og prøv igen.'
    changed()
    return !skipBusy(latest()) && write.phase !== 'error'
  }
  // Ordre 2729 (Marc 30. nov.: "få hele appen og kosten op og kører"): fra opsummeringen kan
  // atleten springe resten over. Samme rækker som "Spring øvelsen over", én øvelse ad gangen.
  const restExercises = (p, session) => (session?.exercises || []).filter(ex => remaining(p, ex).length > 0)
  const restKeys = (p, session) => restExercises(p, session).flatMap(ex => remaining(p, ex))
  // Kun når mindst ét sæt er bekræftet og der er sæt tilbage.
  const restOffered = (p, s) => !!s.session && s.open && s.summary && p.readOnly !== true &&
    typeof p.onSkipExercise === 'function' && restKeys(p, s.session).length > 0 &&
    s.logs.some(row => !row.skipped && s.session.exercises.some(ex =>
      ex.id === row.exercise_id && row.set_number > 0 && row.set_number <= ex.sets))
  function restAllowed(p, s) {
    return restOffered(p, s) && !p.onHoliday && !p.programLoading &&
      !p.exerciseLogsLoading && !p.exerciseLogsError && !p.pendingSessionAction &&
      !skipBusy(p) && restKeys(p, s.session).every(key => ['idle', 'error'].includes(status(p, key))) &&
      ![...writes.values()].some(w => w.phase === 'saving')
  }
  async function writeRest(stamp) {
    const p = latest(), s = state()
    if (dead || stamp !== s.selection?.stamp || !restAllowed(p, s)) return false
    const keys = restKeys(p, s.session), exercises = restExercises(p, s.session)
    const write = { stamp, keys, undo: false, phase: 'saving' }, startedIn = lifetime
    skipWrite = write; skipConfirm = null; error = ''; changed()
    const valid = () => !dead && lifetime === startedIn && skipWrite === write && resolve(latest()) &&
      state().open && state().summary && state().selection?.stamp === stamp
    try {
      for (const ex of exercises) {
        if (!valid()) break
        const result = await latest().onSkipExercise(ex)
        if (result === false) { write.phase = 'error'; break }
      }
      if (write.phase === 'saving') write.phase = valid() ? 'settled' : 'error'
    } catch { write.phase = 'error' }
    if (dead || lifetime !== startedIn || !resolve(latest()) || skipWrite !== write) return false
    if (write.phase === 'error') error = 'Handlingen kunne ikke bekræftes. Kontrollér sættene og prøv igen.'
    changed()
    return !skipBusy(latest()) && write.phase !== 'error'
  }
  function state() {
    const p = latest(), session = resolve(p), logs = confirmed(p)
    logsReady(p)
    const day = !dead && programStamp(p) ? findDagensPas(p.allWeeks, p.currentWeek, logs) : null
    // Ordre 3086: et godkendt sæt, der stadig gemmes, står som klaret, så næste sæt kan trykkes straks.
    // Er det passets sidste sæt, venter passet på svaret som før (opsummeringen tæller kun bekræftede sæt).
    const ahead = saving(p), net = waitingForNet(p, session), handled = [...logs, ...net], withAhead = [...handled, ...ahead]
    // Som ved et sæt der gemmes: er passets sidste sæt kun i køen, venter passet på det (opsummeringen kræver bekræftede sæt).
    const next = session ? nextSetInSession(session, withAhead) || nextSetInSession(session, handled) || lastWaiting(session, net) : null
    const key = setKey(next), phase = key ? status(p, key) : 'idle'
    const suggestion = setSuggestion(p, next, withAhead)
    const input = defaults(p, next, suggestion, edits.get(`${selection?.stamp}:${key}`))
    // Completion is optional and local. Queued/parked/optimistic rows cannot unlock it.
    const canFeel = !!session && !next && sessionSetTotal(session) > 0 &&
      session.exercises.every(ex => Array.from({ length: ex.sets || 0 }, (_, i) =>
        status(p, `${ex.id}_${i + 1}`) === 'saved').every(Boolean)) &&
      logs.some(row => !row.skipped && session.exercises.some(ex =>
        ex.id === row.exercise_id && row.set_number > 0 && row.set_number <= ex.sets))
    const scope = canFeel ? JSON.stringify([selection.stamp, session.id]) : null
    const skipBlocked = skipBusy(p)
    const base = { open: open && !!session, summary: !!session && (finished || (!next && sessionSetTotal(session) > 0)), next, key, phase }
    const skip = { busy: skipBlocked, confirm: skipConfirm === confirmation(p, { selection, key, next }),
      canSet: skipAllowed(p, base) && typeof p.onSkipSet === 'function',
      canExercise: skipAllowed(p, base) && typeof p.onSkipExercise === 'function' && exerciseReady(p, base),
      count: next ? remaining(p, next.exercise).length : 0,
      showRest: restOffered(p, { ...base, session, logs }),
      canRest: !!session && restAllowed(p, { ...base, session, logs }),
      restCount: session ? restKeys(p, session).length : 0,
      message: skipBlocked ? skipWrite.phase === 'saving' ? 'Behandler spring over. Vent på svar.'
        : skipWrite.keys.some(k => queued(p, k)) ? 'Spring over venter på net. Ikke bekræftet gemt.'
        : 'Afventer bekræftelse af spring over. Kontrollér sættene før du fortsætter.' : '' }
    return { open: open && !!session, selection, session, next, key, phase, error, skip,
      saving: ahead.map(row => `${row.exercise_id}_${row.set_number}`), waitingForNet: net.length,
      feeling: scope ? { scope, draft: scope === feelingScope ? { ...feelingDraft } : {} } : null,
      summary: !!session && (finished || (!next && sessionSetTotal(session) > 0)),
      canStart: !!session || !!day?.next, day, input, approveLabel: quickSetLabel(input, suggestion), asLast: suggestion.label === 'Som sidst' && String(parseInputNumber(input.weight)) === String(parseInputNumber(suggestion.weight)),
      note: noteValue(notes.get(`${selection?.stamp}:${key}`) ?? { text: input.note }),
      done: sessionLoggedCount(session, (logs || []).filter(row => !row.skipped)), total: sessionSetTotal(session), logs }
  }
  return {
    state,
    // Terminal revocation precedes view teardown; retained methods cannot reopen it.
    dispose() { dead = true; lifetime++; selection = null; open = false; finished = false; error = ''; feelingScope = null; feelingDraft = {}; skipConfirm = null; skipWrite = null },
    refresh() {
      if (dead) return
      if (selection && !resolve(latest())) { lifetime++; selection = null; open = false; finished = false; error = ''; feelingScope = null; feelingDraft = {}; skipConfirm = null; skipWrite = null }
      changed()
    },
    start() {
      if (dead) return false
      const p = latest(), stamp = programStamp(p)
      if (!stamp) return false
      const session = resolve(p) || findDagensPas(p.allWeeks, p.currentWeek, confirmed(p))?.session
      if (!session || sessionSetTotal(session) === 0) return false
      if (selection?.stamp !== stamp) lifetime++
      selection = { stamp, weekId: p.currentWeek.id, sessionId: session.id }
      open = true; error = ''; changed(); return true
    },
    close() { if (dead) return; open = false; skipConfirm = null; changed() },
    requestSkip(expected, stamp) {
      const s = state()
      if (!s.skip.canExercise || expected !== s.key || stamp !== s.selection?.stamp) return false
      skipConfirm = confirmation(latest(), s); changed(); return true
    },
    cancelSkip() { if (dead) return; skipConfirm = null; changed() },
    skipSet: (expected, stamp) => writeSkip(expected, stamp, 'set'),
    skipExercise: (expected, stamp) => writeSkip(expected, stamp, 'exercise'),
    unskipSet: (expected, stamp) => writeSkip(expected, stamp, 'undo'),
    skipRest: stamp => writeRest(stamp),
    // Ordre 4391: Fortryd efter "Alle sæt klaret" trækker sættene ud af passets kø. Et sæt, der ikke er sendt
    // endnu, sendes aldrig (svaret er dets nøgle); et sendt sæt skrives færdigt og slettes bagefter af værten.
    withdraw(keys, stamp) {
      const unsent = []
      for (const key of keys || []) {
        const id = `${stamp}:${key}`, write = writes.get(id)
        if (!write) continue
        writes.delete(id)
        if (write.phase === 'saving' && !write.sent) { write.phase = 'cancelled'; unsent.push(key) }
      }
      changed()
      return unsent
    },
    finish() {
      if (!state().open) return false
      if (!finished) { finished = true; error = ''; changed() }
      return true
    },
    resume() {
      if (!state().open || !finished) return false
      finished = false; changed(); return true
    },
    edit(expected, name, value, stamp) {
      const p = latest(), s = state()
      if (p.readOnly === true || skipBusy(p) || !s.open || s.summary || stamp !== selection.stamp || s.key !== expected || !['weight', 'reps', 'rpe'].includes(name) || !['idle', 'error'].includes(s.phase)) return
      const id = `${stamp}:${expected}`
      if (!edits.has(id)) edits.set(id, new Set())
      edits.get(id).add(name)
      p.setLogInputs(prev => ({ ...prev, [expected]: { ...(prev[expected] || {}), [name]: value } }))
    },
    editFeeling(scope, draft) {
      const s = state()
      if (!s.open || !s.feeling || s.feeling.scope !== scope) return false
      // Keep invalid input visible for validation, never pass it to onLogSet.
      feelingScope = scope
      feelingDraft = { rpe: draft?.rpe ?? '', energy: draft?.energy ?? '', note: draft?.note ?? '' }
      return true
    },
    editNote(expected, value, stamp) {
      const s = state()
      if (latest().readOnly === true || skipBusy(latest()) || !s.open || s.summary || stamp !== selection.stamp || s.key !== expected || !['idle', 'error'].includes(s.phase)) return false
      notes.set(`${stamp}:${expected}`, noteValue(value))
      return true
    },
    async approve(expected, values, stamp) {
      const p = latest(), s = state()
      if (p.readOnly === true || skipBusy(p) || !s.open || s.summary || stamp !== selection.stamp || !s.next || s.key !== expected || !['idle', 'error'].includes(s.phase)) return false
      if (!logsReady(p)) {
        error = logsWait = p.exerciseLogsError ? 'Dine sæt kunne ikke hentes. Hent dem igen, før du godkender.'
          : 'Dine sæt hentes stadig. Prøv igen om et øjeblik.'
        // En afvist læsning (fx ordre 3106) sætter ingen status; trykket starter en ny, så passet ikke står låst.
        try { p.onRetryExerciseLogs?.() } catch { /* Beskeden står, og næste tryk prøver igen. */ }
        changed(); return false
      }
      const input = sessionInput(notes.has(`${stamp}:${expected}`) ? withSetNote(values, s.note) : values)
      if (!input) { error = 'Skriv vægt og hele gentagelser over 0. RPE er valgfri fra 0 til 10.'; changed(); return false }
      if (typeof p.onLogSet !== 'function' || typeof p.parsePlannedRpe !== 'function') {
        error = 'Registrering er ikke tilgængelig.'; changed(); return false
      }
      const id = `${selection.stamp}:${s.key}`, startedIn = lifetime, n = s.next
      const write = { key: s.key, stamp, seq: ++order, phase: 'saving', input,
        row: { exercise_id: n.exercise.id, set_number: n.setNumber, athlete_id: p.athleteId,
          weight: input.weight, reps_completed: input.reps, skipped: false } }
      const before = chain, waits = queueLength > 0
      let release
      chain = new Promise(done => { release = done }); queueLength++
      writes.set(id, write); error = ''
      let storageFailed = false, deletePending = false
      // The athlete approved this exact set of this plan, and nothing has saved or rolled it back since.
      const sendable = () => { const current = latest(), row = rowFor(current, expected)
        return write.phase === 'saving' && writes.get(id) === write && current.readOnly !== true &&
          programStamp(current) === stamp && (!row || row._optimistic || parked(current, expected)) && !queued(current, expected) &&
          typeof current.onLogSet === 'function' && typeof current.parsePlannedRpe === 'function' }
      // A first write is revoked by its own notification as before. A set that waited was already shown as done:
      // closing or unmounting the view must not drop it, only a plan, owner or read-only change does.
      const live = () => waits || (!dead && lifetime === startedIn && !!resolve(latest()) &&
        state().open && !state().summary && state().selection?.stamp === stamp)
      try {
        changed()
        // An earlier set is still being saved: this one waits its turn in the background.
        if (waits) await before
        // Re-read after notifications and waiting: no retained exercise or callback crosses a plan change.
        const current = latest()
        if (!sendable() || !live()) { cancel(write); return false }
        try {
          const plannedRpe = current.parsePlannedRpe(n.exercise.intensity)
          // A supplied parser may synchronously invalidate/dispose this view too.
          if (!sendable() || !live()) { cancel(write); return false }
          write.sent = true
          const result = await current.onLogSet(n.exercise, n.setNumber, n.totalSets,
            Number(input.reps), plannedRpe, input, { preserveMissingRpe: true, sessionOnly: true })
          // The pinned callback resolves undefined on both success and handled error.
          // Never infer success from resolution, an optimistic row, or setConfirm=saved.
          write.phase = ['saved', 'queued', 'parked', 'error'].includes(result?.phase) ? result.phase : result === false ? 'error' : 'settled'
          storageFailed = result?.storageFailed
          deletePending = result?.deletePending === true
        } catch {
          write.phase = 'error'
        }
        // A set that is not confirmed saved rolls back every later set waiting behind it.
        // Ordre 4155: et sæt i køen er gemt på telefonen; sættene bag det går i køen efter det, i samme rækkefølge.
        if (!['saved', 'queued'].includes(write.phase)) for (const later of [...writes.values()])
          if (later.phase === 'saving' && later.stamp === stamp && later.seq > write.seq) cancel(later)
      } finally { queueLength--; release() }
      // The host still owns an already-started write; only its stale UI response is revoked.
      if (dead || lifetime !== startedIn || !resolve(latest())) return false
      if (deletePending) error = 'Vent et øjeblik, sættet slettes stadig.'
      else if (storageFailed) error = 'Sættet kunne ikke gemmes lokalt. Behold passet åbent og prøv igen, når der er net.'
      changed()
      return programStamp(latest()) === stamp && status(latest(), expected) === 'saved'
    },
  }
}
