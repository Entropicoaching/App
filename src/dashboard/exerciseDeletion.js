export const EXERCISE_UNDO_MS = 8_000

// Slet først efter fristen: lukkes fanen inden da, bliver øvelsen stående med logs og id.
// Fortryd stopper blot uret, så der intet genindsættes og intet kan tabes.
const entries = new Map()
const listeners = new Set()
let snapshot = []
// 2514: lukkes fanen inden fristen, advarer browseren, så coachen ved, at øvelsen ellers bliver stående.
const advar = e => { e.preventDefault(); e.returnValue = '' }
const vagt = () => { if (typeof window === 'undefined') return; window.removeEventListener('beforeunload', advar); if (entries.size) window.addEventListener('beforeunload', advar) }
const publish = () => { vagt(); snapshot = [...entries.values()].map(e => ({ id: e.id, name: e.name, expiresAt: e.expiresAt, deleting: e.deleting })); listeners.forEach(fn => fn()) }

export const exerciseDeletion = {
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
  getSnapshot: () => snapshot,
  isPending: id => entries.has(id),
  schedule({ id, name, remove, onDeleted, onUndone, onError }, { now = Date.now, later = setTimeout } = {}) {
    if (entries.has(id)) return
    const entry = { id, name, onUndone, expiresAt: now() + EXERCISE_UNDO_MS, deleting: false }
    entries.set(id, entry)
    entry.timer = later(async () => {
      entry.deleting = true
      publish()
      try { await remove(); entries.delete(id); publish(); onDeleted?.() } catch (error) { entries.delete(id); publish(); onError?.(error) }
    }, EXERCISE_UNDO_MS)
    publish()
  },
  undo(id, cancel = clearTimeout) {
    const entry = entries.get(id)
    if (!entry || entry.deleting) return false
    cancel(entry.timer)
    entries.delete(id)
    publish()
    entry.onUndone?.()
    return true
  },
}
