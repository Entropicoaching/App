import { athleteQuestion, athleteAnswerContent, athleteSetContent, athleteVideoReceiptContent } from './athleteConversation.mjs'
import { createQuickReplyUsage } from './quickReplyUsage.mjs'
import { createOwnQuickReplies } from './ownQuickReplies.mjs'
import { threadFor, timestampContent } from './conversationModel.mjs'

const LOAD_ERROR = 'Samtalen kunne ikke hentes sikkert. Opdatér og prøv igen.'
const PENDING_KEY = 'entropi2:samtale-afsendelse:v1'

// Ordre 3614: en afsendelse med ukendt udfald gemmes lokalt med sit besked-id og sin kladde,
// så samme tekst efter genindlæsning sendes igen med samme id og ikke bliver en dublet.
function pendingStore(storage, s) {
  const key = `${PENDING_KEY}:${s.role}:${s.ownerId}:${s.athleteId}`
  const store = () => { try { return storage?.() || null } catch { return null } }
  return {
    read() {
      try {
        const v = JSON.parse(store()?.getItem(key) || 'null')
        return v && typeof v.id === 'string' && typeof v.content === 'string' && typeof v.draft === 'string' ? v : null
      } catch { return null }
    },
    write(row, draft) {
      try { store()?.setItem(key, JSON.stringify({ id: row.id, content: row.content, category: row.category, draft })) }
      catch { /* Uden lokal lagring gælder kun hukommelsen. */ }
    },
    clear(id) {
      try { const s = store(); if (s && (id === undefined || this.read()?.id === id)) s.removeItem(key) }
      catch { /* Uden lokal lagring er der intet at rydde. */ }
    },
  }
}

// pendingStorage (ordre 3614) er lageret for en ubekræftet afsendelse; uden det gælder kun hukommelsen.
export function createConversation({ enabled = false, adapters, storage, pendingStorage, uuid = () => globalThis.crypto.randomUUID() }) {
  let skjulTraening = false, active = true, generation = 0, busy = false, loading = false, error = '', fromAction = false, draft = '', operation = null
  // writes tæller bekræftede skrivninger (afsendelse, læst), så en ældre baggrundshentning ikke overskriver dem.
  let messages = [], analyses = [], submissions = new Map(), loaded = false, writes = 0
  // Ordre 3614: de seneste bekræftede rækker lægges oven på en manuel hentning, der læste serveren før dem.
  let confirmed = []
  const usage = createQuickReplyUsage(storage)
  const ownReplies = createOwnQuickReplies(storage)
  const listeners = new Set()
  const initial = enabled === true ? adapters.scope() : null
  const pending = pendingStore(initial ? pendingStorage : null, initial || {})
  const restored = pending?.read()
  if (restored) draft = restored.draft
  const record = (kind, row) => {
    writes++
    confirmed = [...confirmed.filter(c => c.n > writes - 50), { n: writes, kind, row }]
  }
  const overlay = (data, version) => {
    let m = data.messages, a = data.analyses
    for (const c of confirmed) {
      if (c.n <= version) continue
      if (c.kind === 'message') m = [...m.filter(row => row.id !== c.row.id), c.row]
      else a = a.some(row => row.id === c.row.id) ? a.map(row => row.id === c.row.id ? c.row : row) : [...a, c.row]
    }
    return { messages: m, analyses: a }
  }
  const guard = () => {
    if (!active || enabled !== true) throw Error('Samtalen er slået fra.')
    const s = adapters.scope()
    if (s.athleteId !== initial.athleteId || s.role !== initial.role || s.ownerId !== initial.ownerId)
      throw Error('Åbn samtalen igen for den valgte atlet.')
    return s
  }
  const setError = value => { error = value; fromAction = false }
  const delivered = () => !!operation && messages.some(row => row.id === operation.row.id)
  const snapshot = () => {
    let available = false
    try { guard(); available = true } catch { /* Never expose a previous scope's records or draft. */ }
    // U2: står beskeden allerede i tråden, vises den ikke også som "Sender…".
    const shown = operation && !(operation.status === 'pending' && delivered()) ? operation : null
    return { available, loaded: available && loaded, loading: available && loading, busy: available && busy,
      error: available ? error : enabled === true ? 'Samtalen er ikke længere tilgængelig.' : '',
      draft: available ? draft : '', skjulTraening: available && skjulTraening, role: initial?.role, athleteId: initial?.athleteId,
      thread: available ? threadFor(initial?.athleteId, messages, [...submissions.values(), ...analyses]) : [],
      operation: available && shown ? { ...shown, row: { ...shown.row } } : null }
  }
  const emit = () => { if (active) for (const fn of listeners) fn(snapshot()) }
  // U2: en afsendelse med ukendt udfald afgøres af næste hentning. Står rækken
  // i tråden, er beskeden sendt; den vises én gang, og "Prøv igen" sender intet nyt.
  function settle() {
    // Efter genindlæsning: står den gemte besked i tråden, er den sendt; kladden ryddes.
    if (restored && pending.read()?.id === restored.id && messages.some(row => row.id === restored.id)) {
      pending.clear(restored.id)
      if (!operation && draft === restored.draft) draft = ''
    }
    if (operation?.status !== 'error' || !delivered()) return
    pending.clear(operation.row.id)
    operation.status = 'sent'
    if (draft === operation.draft) draft = ''
    setError('')
  }
  // quiet: baggrundshentning (fokus, interval). Den viser ikke "Henter…", afbryder
  // aldrig en synlig hentning eller en afsendelse, og en netfejl skjuler ikke tråden.
  async function refresh({ quiet = false } = {}) {
    if (enabled !== true || !active) return false
    if (quiet === true && (loading || busy)) return false
    const token = ++generation, version = writes
    try {
      guard()
      if (quiet !== true) { loading = true; setError(''); emit() }
      const data = await adapters.load()
      guard()
      if (token !== generation) return false
      // En læsning eller afsendelse landede imens; det ældre svar må ikke overskrive den.
      if (quiet === true && version !== writes) return false
      // Ordre 3614: en manuel hentning vises, men bekræftede skrivninger fra imens bevares.
      const fresh = version !== writes ? overlay(data, version) : data
      messages = fresh.messages; analyses = fresh.analyses; loaded = true
      if (quiet === true && error === LOAD_ERROR) setError('')
      settle()
      return true
    } catch {
      if (active && token === generation && !(quiet === true && loaded)) setError(LOAD_ERROR)
      return false
    } finally { if (active && token === generation) { if (quiet !== true) loading = false; emit() } }
  }
  async function transmit() {
    if (busy || !operation || operation.status === 'sent') return false
    try {
      guard(); busy = true; setError(''); operation.status = 'pending'; emit()
      const saved = await adapters.send(operation.row)
      guard()
      messages = [...messages.filter(row => row.id !== saved.id), saved]
      record('message', saved)
      operation.status = 'sent'
      pending.clear(operation.row.id)
      if (draft === operation.draft) draft = ''
      // A failed refresh is a read error, never a failed send.
      await refresh()
      return true
    } catch (e) {
      if (active) { operation.status = 'error'; setError(e.message) }
      return false
    } finally { busy = false; emit() }
  }
  async function action(fn, failure) {
    // Ordre 3539: en handlingsfejl står, til en ny handling lykkes; en sende- eller hentefejl røres ikke.
    try { guard(); const result = await fn(); guard(); if (fromAction) setError(''); return result }
    catch (e) { if (active) { setError(failure || e.message); fromAction = true } return false }
    finally { emit() }
  }
  function send({ analysisId, seconds } = {}) {
    if (busy || operation?.status === 'error') return Promise.resolve(false)
    try {
      const s = guard()
      if (!draft.trim()) return Promise.resolve(false)
      let content = draft.trim(), category = 'besked'
      if (analysisId !== undefined) {
        const row = snapshot().thread.find(item => item.kind === 'video' && item.value.id === analysisId)?.value
        if (s.role !== 'coach') throw Error('Tidsfeedback kræver coachrollen.')
        content = timestampContent(row, seconds, draft); category = 'teknik'
      }
      // Samme tekst som en gemt, ubekræftet afsendelse genbruger dens id; 23505 på eget id tæller som gemt.
      const prior = pending.read()
      const id = prior && prior.content === content && prior.category === category ? prior.id : uuid()
      operation = { status: 'pending', draft, row: { id, athlete_id: s.athleteId,
        sender_role: s.role, content, category } }
      pending.write(operation.row, draft)
      return transmit()
    } catch (e) { setError(e.message); emit(); return Promise.resolve(false) }
  }
  function athleteSend(content) {
    try {
      const s = guard()
      if (s.role !== 'athlete' || !loaded || loading || busy || error
        || operation?.status === 'error' || draft.trim()) return Promise.resolve(false)
      draft = content()
      return send()
    } catch (e) { setError(e.message); emit(); return Promise.resolve(false) }
  }
  return {
    snapshot, refresh,
    subscribe(fn) { listeners.add(fn); fn(snapshot()); return () => listeners.delete(fn) },
    draft(text) {
      guard()
      if (busy || operation?.status === 'error') return false
      draft = String(text).slice(0, 10000); emit(); return true
    },
    send,
    answerQuestion(key, answer) {
      return athleteSend(() => {
        const question = athleteQuestion(snapshot().thread)
        if (!question || question.key !== key) throw Error('Spørgsmålet er ændret. Opdatér samtalen.')
        return athleteAnswerContent(question, answer)
      })
    },
    shareSet(set, note) { return athleteSend(() => athleteSetContent(set, note)) },
    acknowledgeVideo(key) { return athleteSend(() => athleteVideoReceiptContent(snapshot().thread, key)) },
    retry: transmit,
    // Do not discard an unknown outcome and silently allocate a new send identity.
    async seen(key) {
      return action(async () => {
        if (!loaded || loading) throw Error('Opdatér samtalen først.')
        const item = snapshot().thread.find(row => row.key === key)
        if (!item || !(initial.role === 'athlete' ? item.unreadAthlete : item.unreadCoach)) return true
        const saved = await adapters.seen(item)
        guard()
        record(item.kind === 'message' ? 'message' : 'analysis', saved)
        if (item.kind === 'message') messages = messages.map(row => row.id === saved.id ? saved : row)
        else analyses = analyses.map(row => row.id === saved.id ? saved : row)
        return true
      })
    },
    templates: () => {
      const s = guard()
      return s.role === 'coach' ? usage.order(adapters.templates(), s.ownerId) : []
    },
    ownQuickReplies(action, index, text) {
      const s = guard()
      if (s.role !== 'coach' || busy || operation?.status === 'error') throw Error('Hurtigsvar er ikke tilgængelige lige nu.')
      if (action === undefined) return ownReplies.list(s.ownerId)
      if (action === 'save') return ownReplies.save(s.ownerId, index, text)
      if (action === 'remove') return ownReplies.remove(s.ownerId, index)
      throw Error('Ukendt hurtigsvarhandling.')
    },
    selectTemplate(name) {
      const s = guard()
      if (s.role !== 'coach' || busy || operation?.status === 'error') return false
      const row = adapters.templates().find(row => row.name === name)
      guard()
      if (!row) return false
      draft = String(row.text).slice(0, 10000)
      // Count explicit use in the editor, never template reads or automatic sends.
      usage.record(name, s.ownerId)
      emit(); return true
    },
    upload: () => action(() => adapters.upload()),
    open: key => action(() => {
      const item = snapshot().thread.find(row => row.key === key && row.kind === 'video')
      if (!item) throw Error('Videoen findes ikke i denne samtale.')
      return adapters.open(item.value)
    }),
    submission: clientAnalysisId => action(async () => {
      const row = await adapters.submission(clientAnalysisId)
      guard(); submissions.set(row.id, row); return true
    }, 'Videoen kunne ikke klargøres. Prøv igen med den valgte video.'),
    // Ordre 2132: værten skjuler træningsknapperne for en kostklient; kun et sikkert svar sætter den.
    setSkjulTraening(value) { const next = value === true; if (next === skjulTraening) return; skjulTraening = next; emit() },
    dispose() { active = false; generation++; listeners.clear() },
  }
}
