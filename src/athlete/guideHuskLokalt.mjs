// Ordre 2654: guiden huskes lokalt pr. bruger-id, naar serveren ikke kan gemme
// (complete_athlete_onboarding_v1 eller kolonnen findes ikke live). Serverens
// felt (onboarding_completed_at) vinder, naar det er sat. Ingen navne gemmes.
const PREFIX = 'entropi:guide-set:'

function nogle(userId) {
  const ok = (typeof userId === 'string' && userId.trim() && userId.length <= 200) ||
    (Number.isSafeInteger(userId) && userId > 0)
  return ok ? `${PREFIX}${encodeURIComponent(userId)}` : null
}

const lager = supplied => supplied === undefined ? globalThis.localStorage : supplied

export function erGuideHuskt(userId, supplied) {
  const key = nogle(userId)
  if (!key) return false
  try { return lager(supplied)?.getItem(key) === '1' } catch { return false }
}

export function huskGuide(userId, supplied) {
  const key = nogle(userId)
  if (!key) return false
  try {
    const s = lager(supplied)
    if (!s) return false
    s.setItem(key, '1')
    return true
  } catch { return false }
}

// Serveren vinder: sat felt = gennemfoert. Ellers goer det lokale flag.
export function guideGennemfoert(athlete, userId, supplied) {
  if (athlete?.onboarding_completed_at != null) return true
  return erGuideHuskt(userId, supplied)
}
