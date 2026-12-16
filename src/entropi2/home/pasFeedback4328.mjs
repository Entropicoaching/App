// Ordre 4328 (Marc 12. dec.: "coach- og feedbacksiden udvikles"): coachens feedback på et pas.
// Ingen migration: messages har ingen kolonne til passet, så passets dato og titel står forrest i beskedens tekst,
// som atletens pasnote ("Note til <titel> ..."). Atleten ser samme tekst i Beskeder.
const MDR = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']
// Titlen står i parentes, så "·", "—" og ": " i titlen ikke flytter grænsen til teksten (kontrol 4328).
const FORM = /^Feedback på passet (\d{1,2})\. ([a-zæøå]{3}) (\d{4}) \((.+?)\): ([\s\S]+)$/

export const PAS_FEEDBACK_KATEGORI = 'besked'

export function pasFeedbackDatoTekst(dato) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dato || ''))
  return m ? `${Number(m[3])}. ${MDR[Number(m[2]) - 1]} ${m[1]}` : ''
}

export function pasFeedbackIndhold({ dato, titel, tekst }) {
  const datoTekst = pasFeedbackDatoTekst(dato), ren = String(tekst ?? '').trim()
  if (!datoTekst || !ren) return null
  return `Feedback på passet ${datoTekst} (${String(titel || 'Pas').trim()}): ${ren}`
}

export function laesPasFeedback(content) {
  const m = FORM.exec(String(content ?? ''))
  if (!m) return null
  const md = MDR.indexOf(m[2])
  if (md < 0) return null
  const dato = `${m[3]}-${String(md + 1).padStart(2, '0')}-${String(Number(m[1])).padStart(2, '0')}`
  return { dato, datoTekst: `${Number(m[1])}. ${m[2]} ${m[3]}`, titel: m[4], tekst: m[5] }
}

const tid = row => Date.parse(row?.created_at || '') || 0

// Coachens feedbackbeskeder til atleten, nyeste først.
export function pasFeedbackListe(messages, athleteId) {
  if (!Array.isArray(messages)) return []
  return messages
    .filter(m => m?.sender_role === 'coach' && (athleteId == null || m.athlete_id === athleteId))
    .map(m => { const f = laesPasFeedback(m.content); return f && { ...f, id: m.id, read_at: m.read_at ?? null, created_at: m.created_at } })
    .filter(Boolean)
    .sort((a, b) => tid(b) - tid(a))
}

// Hjem: den nyeste ulæste feedback (ét kort), ellers intet.
export function pasFeedbackPaaHjem(messages, athleteId, skjult) {
  return pasFeedbackListe(messages, athleteId).find(f => !f.read_at && !skjult?.has?.(f.id)) || null
}

const plus7 = start => { const t = Date.parse(`${start}T00:00:00Z`); return Number.isFinite(t) ? new Date(t + 7 * 864e5).toISOString().slice(0, 10) : null }

// Ugen med passet: ugen, hvis syv dage rummer datoen; ellers den eneste uge med et pas med den titel.
export function pasFeedbackUge(allWeeks, feedback) {
  if (!Array.isArray(allWeeks) || !feedback) return null
  const medTitel = allWeeks.filter(w => (w?.sessions || []).some(s => s?.title === feedback.titel))
  const iDato = medTitel.filter(w => typeof w.start_date === 'string' && w.start_date <= feedback.dato && feedback.dato < (plus7(w.start_date) || ''))
  const uge = iDato.length === 1 ? iDato[0] : medTitel.length === 1 ? medTitel[0] : null
  return uge?.id ?? null
}
