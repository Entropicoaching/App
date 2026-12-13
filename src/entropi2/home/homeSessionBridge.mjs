import { homeModel } from './homeModel.mjs'
import { gemFilmSaet, sendteSaet, sendtTekst } from '../session/filmSendt4154.mjs'

const stamp = p => JSON.stringify([p.athlete?.id, p.allWeeks, p.currentWeek])
// The reviewed controller has no select(sessionId) API. Its read-only week
// projection contains the exact selected source session; IDs and prescriptions
// are untouched. The original program and parent log callback remain owned by caller.
export function mountHomeSession(root, latest, {
  loadSession = () => import('../session/sessionView.mjs'), onLoadingChange = () => {},
  watchVideoCoach = watchVideoCoachClosed,
  filmStorage = () => { try { return root.ownerDocument?.defaultView?.localStorage ?? null } catch { return null } },
} = {}) {
  let selection = null, dead = false, view = null, pending = null, notice = null, stopWatch = null
  function choice(sessionId, weekId) {
    const p = latest(), model = homeModel({ ...p, now: p.getNow ? p.getNow() : p.now ?? new Date() })
    if (dead || p.enabled !== true || !p.athlete?.id || typeof p.onLogSet !== 'function' ||
        typeof p.setLogInputs !== 'function' || typeof p.parsePlannedRpe !== 'function' ||
        model.target?.week.id !== weekId || model.target?.session.id !== sessionId ||
        weekId !== p.currentWeek?.id || (model.target.week.athlete_id != null &&
        model.target.week.athlete_id !== p.athlete.id)) return null
    return { weekId, sessionId, today: model.today, stamp: stamp(p) }
  }
  const current = chosen => {
    const fresh = choice(chosen.sessionId, chosen.weekId)
    return fresh && fresh.today === chosen.today && fresh.stamp === chosen.stamp
  }
  function clearNotice() { notice?.remove(); notice = null }
  function stopLoading() {
    pending = null
    root.setAttribute('aria-busy', 'false')
    clearNotice()
    onLoadingChange(false)
  }
  function showNotice(text, action, run, role = 'status') {
    clearNotice()
    const doc = root.ownerDocument
    notice = doc.createElement('div')
    const message = doc.createElement('p'), button = doc.createElement('button')
    message.setAttribute('role', role); message.textContent = text
    button.setAttribute('type', 'button'); button.setAttribute('style', 'min-height:44px')
    button.textContent = action; button.addEventListener('click', run)
    notice.append(message, button); root.append(notice)
    return notice
  }
  function sessionProps() {
    const p = latest()
    const today = homeModel({ ...p, now: p.getNow ? p.getNow() : p.now ?? new Date() }).today
    // Every controller entry, including retained reopen/form events, rechecks
    // the calendar. Once expired, a choice requires a fresh Home start.
    if (selection && selection.today !== today) selection = null
    const week = p.allWeeks?.find(w => w.id === selection?.weekId)
    const session = week?.sessions.find(s => s.id === selection?.sessionId)
    // Runde 12: the dialog, the log basis and the parent's onLogSet must belong to the same
    // week. The parent's callback reads logs for p.currentWeek, so another week is never opened.
    const valid = !dead && p.enabled === true && !p.onHoliday && !p.programError &&
      p.offlineSnapshotAt == null && session && selection.stamp === stamp(p) &&
      week?.id === p.currentWeek?.id
    const scoped = valid ? { ...week, sessions: [session] } : null
    // Ordre 3079: "Film sættet" lukker passet, så videocoachen kan åbne; når videocoachen lukkes igen,
    // åbnes passet på ny på samme valg (det filmede sæt er stadig det første, der ikke er logget).
    // Forlod atleten Hjem imens (fx til Beskeder), åbnes intet.
    // Ordre 4154: sættet skrives til videosiden (øvelsen forvælges), og et sendt klip vises ved øvelsen.
    const film = valid && typeof p.onFilmSet === 'function' ? saet => {
      const again = { sessionId: selection.sessionId, weekId: selection.weekId }
      if (saet?.exerciseId) gemFilmSaet(filmStorage(), { ...saet, athleteId: p.athlete?.id, sessionId: again.sessionId })
      stopWatch?.()
      const reopen = () => { if (!dead && root.isConnected !== false) bridge.start(again.sessionId, again.weekId) }
      stopWatch = watchVideoCoach(root.ownerDocument, () => { stopWatch = null; reopen() },
        // Ordre 3449: kommer videocoachens chunk langsomt, ventes der videre, og atleten kan åbne passet selv.
        () => { if (!dead && !pending && !view?.controller.state().open) showNotice('Videoen er ved at åbne.', 'Åbn passet igen', () => { stopWatch?.(); stopWatch = null; reopen() }) })
      p.onFilmSet()
    } : p.onFilmSet
    const filmSendt = valid ? exerciseId => sendtTekst(sendteSaet(filmStorage(),
      { athleteId: p.athlete?.id, sessionId: selection.sessionId, exerciseId })) : undefined
    return { ...p, enabled: !!valid, onFilmSet: film, filmSendt, athleteId: p.athlete?.id,
      allWeeks: valid ? p.allWeeks.map(w => w === week ? scoped : w) : [], currentWeek: scoped }
  }
  const bridge = {
    start(sessionId, weekId) {
      if (dead || pending || view?.controller.state().open) return false
      const chosen = choice(sessionId, weekId)
      if (!chosen) return false
      selection = chosen
      clearNotice()
      if (view) { view.update(); return view.controller.start() }
      // Set the token before invoking the importer: even synchronous repeated
      // clicks cannot load twice. Every completion revalidates the original choice.
      const token = {}; pending = token
      root.setAttribute('aria-busy', 'true')
      showNotice('Indlæser passet…', 'Annuller', () => {
        if (pending === token) { selection = null; stopLoading() }
      })
      onLoadingChange(true)
      return Promise.resolve().then(() => loadSession()).then(module => {
        if (pending !== token || !current(chosen)) {
          if (pending === token) { selection = null; stopLoading() }
          return false
        }
        clearNotice()
        view = module.mountSession(root, sessionProps)
        const started = view.controller.start()
        stopLoading()
        return started
      }).catch(() => {
        if (pending !== token) return false
        const valid = current(chosen)
        view?.dispose(); view = null
        stopLoading()
        if (valid) {
          const errorNotice = showNotice('Passet kunne ikke indlæses. Prøv igen.', 'Prøv igen', () => {
            if (notice === errorNotice && !dead && !pending && current(chosen)) return bridge.start(sessionId, weekId)
          }, 'alert')
        }
        return false
      })
    },
    update() {
      if (selection && !view && !current(selection)) { selection = null; stopLoading() }
      view?.update()
    },
    dispose() { dead = true; selection = null; stopWatch?.(); stopWatch = null; stopLoading(); view?.dispose(); view = null },
  }
  return bridge
}

// Ordre 3079: kalder done, når videocoachens dialog har været åben og er lukket igen.
// Ordre 3449: uden dialog efter 15 s kaldes slow (knap "Åbn passet igen"), og vagten bliver ved til dialogen har været åben og lukket, eller i 10 min.
function watchVideoCoachClosed(doc, done, slow = () => {}) {
  const Observer = globalThis.MutationObserver
  if (!doc?.body || typeof Observer !== 'function') return () => {}
  const open = () => !!doc.querySelector('[role="dialog"][aria-label="VideoCoach"]')
  let seen = false, ended = false
  const finish = run => { if (ended) return; ended = true; observer.disconnect(); clearTimeout(slowTimer); clearTimeout(timer); if (run) done() }
  const observer = new Observer(() => { if (open()) seen = true; else if (seen) finish(true) })
  const slowTimer = setTimeout(() => { if (!seen && !ended) slow() }, 15000)
  const timer = setTimeout(() => finish(false), 600000)
  observer.observe(doc.body, { childList: true, subtree: true })
  return () => finish(false)
}
