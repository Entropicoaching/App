// Ordre 4199: varigt signal, når ugens check-in er nået frem. Hjem (HomeSession) lytter og tegner igen, så
// påmindelsen "Ugens check-in mangler" forsvinder, og vejningen fra check-in står i Hjems vægt med det samme,
// uden at værten (AthleteView) henter vægten igen. Ingen toast: signalet ændrer det, Hjem viser, til næste hentning.
const lyttere = new Set()
const vejninger = new Map()

export function meldCheckinSendt({ athleteId, weekStart, weight } = {}) {
  if (typeof athleteId !== 'string' || !athleteId) return
  const vejning = weight && /^\d{4}-\d{2}-\d{2}$/.test(weight.day ?? '') && Number(weight.kg) > 0
    ? { athlete_id: athleteId, logged_at: weight.day, weight: Number(weight.kg), checkin: true } : null
  if (vejning) vejninger.set(`${athleteId}:${vejning.logged_at}`, vejning)
  for (const lyt of [...lyttere]) { try { lyt({ athleteId, weekStart, vejning }) } catch { /* en lytter stopper ikke de andre */ } }
}

export function lytCheckinSendt(lyt) {
  if (typeof lyt !== 'function') return () => {}
  lyttere.add(lyt)
  return () => { lyttere.delete(lyt) }
}

// Værtens vægtliste plus check-in'ets vejninger. Kun så længe værten har samme liste som da signalet kom (base);
// har værten hentet eller gemt vægt siden, er dens liste sandheden, og vejningen fra check-in er med i den.
export function medCheckinVaegt(weightLogs, athleteId, base) {
  if (!Array.isArray(weightLogs) || weightLogs !== base || typeof athleteId !== 'string') return weightLogs
  const egne = [...vejninger.values()].filter(row => row.athlete_id === athleteId)
  if (!egne.length) return weightLogs
  const dage = new Set(egne.map(row => row.logged_at))
  const own = row => row?.athlete_id == null || row.athlete_id === athleteId
  return [...weightLogs.filter(row => !(own(row) && dage.has(String(row?.logged_at ?? '').slice(0, 10)))), ...egne]
}

// Kun til prøver.
export function glemCheckinSignal() { vejninger.clear(); lyttere.clear() }
