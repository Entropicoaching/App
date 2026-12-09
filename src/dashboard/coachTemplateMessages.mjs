export const COACH_TEMPLATE_MESSAGES_ENABLED = false
const keyFor = coachId => {
  if (typeof coachId !== 'string' || !coachId.trim()) throw Error('Coach mangler.')
  return `entropi_coach_message_templates_v1:${encodeURIComponent(coachId)}`
}
const valid = t => t && typeof t.name === 'string' && t.name.trim() && t.name.length <= 100 &&
  typeof t.text === 'string' && t.text.trim() && t.text.length <= 10000
export function readCoachTemplates(storage, coachId) {
  const raw = storage.getItem(keyFor(coachId))
  if (raw === null) return []
  const rows = JSON.parse(raw)
  if (!Array.isArray(rows) || rows.length > 50 || !rows.every(valid)) throw Error('Ugyldige skabeloner.')
  return rows.map(t => ({ name: t.name, text: t.text }))
}
export function saveCoachTemplates(storage, coachId, rows) {
  if (!Array.isArray(rows) || rows.length > 50 || !rows.every(valid)) throw Error('Kontroller navn og tekst. Højst 50 skabeloner.')
  storage.setItem(keyFor(coachId), JSON.stringify(rows.map(t => ({ name: t.name.trim(), text: t.text }))))
}
export function fillCoachTemplate(text, athleteName) {
  return text.replace(/\{atlet\}/g, () => String(athleteName))
}
// Ordre 3593 (samme mønster som 3560): beskeden får sit id i klienten før første forsøg. Et genforsøg med samme
// modtager og tekst bruger samme id, og 23505 på id'et betyder, at første forsøg landede, så det tæller som sendt.
const coachIdLandet = error => error?.code === '23505'
  && /messages_pkey|\(id\)/.test(`${error?.message ?? ''} ${error?.details ?? ''}`)
// Only the explicit Send handler calls this function. No reads or writes on creation.
export function createCoachTemplateSender({ enabled = false, database, getScope, onSent = () => {} }) {
  let pending = false
  const ventende = new Map()
  return async ({ coachId, athleteId, text }) => {
    if (enabled !== true) throw Error('Funktionen er slået fra.')
    const scope = getScope()
    if (scope?.enabled !== true || !coachId || scope?.coachId !== coachId || !scope.athletes?.some(a => a.id === athleteId)) throw Error('Modtageren er ikke længere i din atletliste.')
    if (typeof text !== 'string' || !text.trim() || text.length > 10000) throw Error('Skriv en besked på højst 10000 tegn.')
    if (pending) return false
    pending = true
    try {
      const content = text.trim()
      let v = ventende.get(athleteId)
      if (!v || v.content !== content) {
        v = { content, id: globalThis.crypto?.randomUUID?.() }
        ventende.set(athleteId, v)
      }
      const row = { athlete_id: athleteId, sender_role: 'coach', content, category: 'besked' }
      const { error } = await database.from('messages').insert(v.id ? { id: v.id, ...row } : row)
      if (error && !(v.id && coachIdLandet(error))) throw error
      ventende.delete(athleteId)
      // A refresh failure must not invite a duplicate send of a persisted message.
      try { await onSent(athleteId) } catch { /* The sent message is already saved. */ }
      return true
    } finally { pending = false }
  }
}
