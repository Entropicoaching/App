// Ordre 1683: coachens "Parathed i dag" viser dagstjekkets smerte (0 til 10) i stedet for ømheden
// (1 til 5), når atleten har skrevet smerte samme dag. Ét-tryks-energien gemmer gårsdagens ømhed
// som forslag, så ømheden kan modsige smerten; dagstjekket er det, atleten selv valgte i dag.
// Kun visning: readiness_logs og tracking_daily_v1 skrives ikke. Rækken er atletens seneste række
// i tracking_daily_v1 (læst sammen med readiness i dashboard/laesninger.js); kun samme dag tæller.
export function dayPainOn(row, athleteId, day) {
  if (!row || row.athlete_id !== athleteId || row.logged_date !== day) return null
  if (!Number.isInteger(row.pain) || row.pain < 0 || row.pain > 10) return null
  const location = typeof row.pain_location === 'string' && row.pain_location.trim() ? row.pain_location.trim().slice(0, 40) : null
  return { pain: row.pain, location }
}

// Ordre 2965: samme række og samme dag giver coachen resten af dagens tal som én linje under Parathed i dag:
// søvnkvalitet, vand, kost færdig (tracking_daily_v1) og sult (readiness_logs.hunger). Smerte står allerede i rækken
// og gentages ikke her. Kun tal, der findes og er gyldige; ellers null.
export function dayNumbersOn(row, readinessRow, athleteId, day) {
  const parts = []
  if (row && row.athlete_id === athleteId && row.logged_date === day) {
    if (Number.isInteger(row.sleep_quality) && row.sleep_quality >= 1 && row.sleep_quality <= 5) parts.push(`Søvnkvalitet ${row.sleep_quality}/5`)
    if (Number.isInteger(row.water_ml) && row.water_ml > 0 && row.water_ml <= 50000) parts.push(`Vand ${row.water_ml} ml`)
    if (typeof row.kost_done_at === 'string' && row.kost_done_at) parts.push('Kost færdig')
  }
  if (readinessRow && readinessRow.athlete_id === athleteId && readinessRow.logged_date === day
    && Number.isInteger(readinessRow.hunger) && readinessRow.hunger >= 1 && readinessRow.hunger <= 5) parts.push(`Sult ${readinessRow.hunger}/5`)
  return parts.length ? parts.join(' · ') : null
}
