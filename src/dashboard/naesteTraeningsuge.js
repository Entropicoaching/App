// Ordre 4384 (Marc 12. dec.: coach- og feedbacksiden udvikles; 4382 gav kosten samme vej): coachens Program tilbyder
// næste træningsuge, når ingen uge når mandagen efter i dag. Ugen laves med den eksisterende kopi (Kopiér seneste uge)
// af den seneste uge med øvelser, med start den mandag. Ren logik, så den kan prøves i node.
const DATO = /^\d{4}-\d{2}-\d{2}/
const MAANEDER = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']
const dagNr = iso => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / 86400000)
const iso = n => new Date(n * 86400000).toISOString().slice(0, 10)
const kort = n => { const d = iso(n); return `${Number(d.slice(8, 10))}. ${MAANEDER[Number(d.slice(5, 7)) - 1]}` }
const harOevelser = w => (w?.sessions ?? []).some(s => (s?.exercises ?? []).length > 0)

/** Næste træningsuge: mandagen efter i dag, eller i dag, hvis det er en mandag uden uge. Null, når intet mangler. */
export function naesteTraeningsugeValg(weeks, today) {
  if (!Array.isArray(weeks) || !weeks.length || !DATO.test(today ?? '')) return null
  // Uger uden dato afgøres af coachen selv (Sæt datoer), som på forsiden.
  if (weeks.some(w => !DATO.test(w?.start_date ?? ''))) return null
  const T = dagNr(today), ugedag = new Date(T * 86400000).getUTCDay()
  const daekker = M => weeks.some(w => dagNr(w.start_date) + 6 >= M)
  const M = ugedag === 1 && !daekker(T) ? T : T + ((8 - ugedag) % 7 || 7)
  if (daekker(M)) return null
  const kilde = weeks.filter(harOevelser)
    .sort((a, b) => b.start_date.localeCompare(a.start_date) || Number(b.week_number) - Number(a.week_number))[0]
  if (!kilde) return null
  const nr = Math.max(0, ...weeks.map(w => Number(w.week_number)).filter(Number.isFinite)) + 1
  return { start: iso(M), nr, kilde, tekst: `Man. ${kort(M)} til søn. ${kort(M + 6)} har ingen uge endnu.`,
    knap: `Lav uge ${nr} som kopi af uge ${kilde.week_number}` }
}
