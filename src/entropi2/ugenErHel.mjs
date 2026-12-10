import { addCalendarDays } from '../calendarDate.js'

// 3790 (3775 KONTROL FAIL): én regel for "ugen er hel", fælles for coachens Oversigt (naesteUgeStatus), Programs
// statuslinje (ugeStatusLinje) og atletens Hjem (naesteUgeKlar). Reglen er 3780's halvKopi, flyttet hertil uændret.
// copyProgramWeeks lægger pas og øvelser i kildens rækkefølge og stopper ved første fejl. En halv kopi er derfor ugen
// lige efter kilden (uge nr. +1, start +7 dage, samme blok og noter) med pas og øvelser som et strengt forstykke af kildens.
// Ingen kolonne markerer en kopi (ingen migration), så en uge uden sådan en kilde tæller som hel.
const DATO = /^\d{4}-\d{2}-\d{2}/
const sammeFelter = (a, b, felter) => felter.every(f => (a?.[f] ?? null) === (b?.[f] ?? null))

export function halvKopi(week, weeks) {
  if (!DATO.test(week?.start_date ?? '') || !Array.isArray(weeks)) return false
  const kilde = weeks.find(w => Number(w?.week_number) === Number(week.week_number) - 1)
  if (!kilde || !DATO.test(kilde.start_date ?? '')) return false
  if (addCalendarDays(kilde.start_date.slice(0, 10), 7) !== week.start_date.slice(0, 10)) return false
  if (!sammeFelter(week, kilde, ['block_name', 'coach_note', 'block_description'])) return false
  const pas = week.sessions ?? [], kildePas = kilde.sessions ?? []
  if (pas.length > kildePas.length) return false
  let mangler = pas.length < kildePas.length
  for (const [i, s] of pas.entries()) {
    const k = kildePas[i], ovs = s.exercises ?? [], kildeOvs = k.exercises ?? []
    if (!sammeFelter(s, k, ['title', 'session_order', 'weekday']) || ovs.length > kildeOvs.length) return false
    if (!ovs.every((e, j) => sammeFelter(e, kildeOvs[j], ['name', 'sets', 'intensity', 'note', 'exercise_order']))) return false
    // Kun det sidste kopierede pas kan mangle øvelser; et tidligere kort pas er coachens egen rettelse.
    if (ovs.length < kildeOvs.length) {
      if (i !== pas.length - 1) return false
      mangler = true
    }
  }
  return mangler
}

export const ugenErHel = (week, weeks) => !halvKopi(week, weeks)
