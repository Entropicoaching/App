// Ordre 3695: et halvt udfyldt pas lå kun i hukommelsen. Lukker atleten appen midt i passet,
// forsvandt tastede tal og et godkendt sæt, der ventede bag et sæt, som stadig blev gemt (3086).
// Kladden huskes på telefonen pr. atlet, pas og sæt, og ryddes, når sættet er gemt eller ligger i køen.
// Kladden sender aldrig noget selv; den fylder kun felterne, så atleten kan godkende igen.
const MAX_AGE_MS = 24 * 60 * 60 * 1000
const FIELDS = ['weight', 'reps', 'rpe', 'note']
const storageKey = athleteId => `entropi_pas_kladde_${athleteId}`

export function draftStorage(p) {
  if (p?.readOnly === true || !p?.athleteId) return null
  if (p.storage !== undefined) return p.storage || null
  try { return globalThis.localStorage || null } catch { return null }
}

export function readDrafts(storage, athleteId, now = Date.now()) {
  try {
    const all = JSON.parse(storage?.getItem(storageKey(athleteId)) || '{}')
    if (!all || typeof all !== 'object' || Array.isArray(all)) return {}
    return Object.fromEntries(Object.entries(all).filter(([, d]) =>
      d && typeof d === 'object' && Number.isFinite(d.at) && now - d.at < MAX_AGE_MS))
  } catch { return {} }
}

export function writeDrafts(storage, athleteId, drafts) {
  try {
    if (Object.keys(drafts).length) storage.setItem(storageKey(athleteId), JSON.stringify(drafts))
    else storage.removeItem(storageKey(athleteId))
  } catch { /* Uden lager huskes kladden kun i hukommelsen som før. */ }
}

export function saveDraft(storage, athleteId, key, fields, now = Date.now()) {
  if (!storage || !athleteId || !key) return
  const drafts = readDrafts(storage, athleteId, now), kept = drafts[key] || {}
  const given = Object.fromEntries(FIELDS.filter(f => fields?.[f] != null).map(f => [f, String(fields[f])]))
  drafts[key] = { ...kept, ...given, at: now }
  writeDrafts(storage, athleteId, drafts)
}

export function clearDrafts(storage, athleteId, keys) {
  if (!storage || !athleteId || !keys.length) return
  const drafts = readDrafts(storage, athleteId)
  if (!keys.some(key => drafts[key])) return
  for (const key of keys) delete drafts[key]
  writeDrafts(storage, athleteId, drafts)
}

export const draftFields = draft => draft
  ? Object.fromEntries(FIELDS.filter(f => draft[f] != null).map(f => [f, draft[f]])) : null

// Ordre 3737: kladden læstes, parsedes og skrev ved hvert tastetryk. Nu ligger den i hukommelsen,
// og lageret skrives højst hver DRAFT_DELAY_MS, samt altid ved pagehide, skjult side og dispose.
// state() skriver aldrig; lageret røres kun gennem set/clear.
export const DRAFT_DELAY_MS = 300

export function createDraftStore(storage, athleteId, { delay = DRAFT_DELAY_MS, now = Date.now } = {}) {
  let all = readDrafts(storage, athleteId, now()), dirty = false, timer = null, closed = false
  const hidden = () => { try { return globalThis.document?.visibilityState === 'hidden' } catch { return false } }
  function flush() {
    if (timer) { clearTimeout(timer); timer = null }
    if (!dirty) return
    dirty = false
    writeDrafts(storage, athleteId, all)
  }
  const onHide = () => flush()
  const onVisibility = () => { if (hidden()) flush() }
  const target = globalThis.window || globalThis
  try { target.addEventListener?.('pagehide', onHide); globalThis.document?.addEventListener?.('visibilitychange', onVisibility) } catch { /* ingen side */ }
  function touch(immediate) {
    dirty = true
    if (immediate) return flush()
    if (!timer && !closed) { timer = setTimeout(flush, delay); timer.unref?.() }
  }
  return {
    storage, athleteId, flush,
    get: key => all[key],
    set(key, fields) {
      if (!key) return
      const kept = all[key] || {}
      const given = Object.fromEntries(FIELDS.filter(f => fields?.[f] != null).map(f => [f, String(fields[f])]))
      all = { ...all, [key]: { ...kept, ...given, at: now() } }
      touch(false)
    },
    // quiet: kun hukommelsen (state()), lageret får det med næste skrivning.
    clear(keys, immediate = false, quiet = false) {
      const hit = keys.filter(key => all[key])
      if (!hit.length) return
      all = Object.fromEntries(Object.entries(all).filter(([key]) => !hit.includes(key)))
      if (!quiet) touch(immediate)
    },
    keys: () => Object.keys(all),
    close() {
      flush(); closed = true
      try { target.removeEventListener?.('pagehide', onHide); globalThis.document?.removeEventListener?.('visibilitychange', onVisibility) } catch { /* ingen side */ }
    },
  }
}
