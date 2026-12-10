// Ordre 3842 (3450 del 2): appen læser athletes med en fast kolonneliste uden notes.
// Efter 3450-migrationen kan anon og authenticated ikke læse athletes.notes; select('*') og .select()
// efter insert/update giver så 42501. Coachens noter hentes med withCoachNotes (athlete/coachMobility.mjs)
// og gemmes via set_athlete_notes_v1 (coachNotes.mjs, coachMobility.mjs). Modulet har ingen imports.

// Alle kolonner i public.athletes undtagen notes (prod-skema 8. nov. + enkel_visning fra uge 50-pakken, kørt 8. dec.).
// Nye kolonner på athletes skal både have grant select og stå her. Listen står ordret i athlete/laesninger.js,
// dashboard/laesninger.js og dashboard/baselineLaesninger.js (lukkede testharnesser stubber nye imports) og
// URL-kodet i tidligStart.js; atletKolonner3842.test.mjs holder dem ens.
export const ATHLETE_COLUMNS = 'id, coach_id, name, email, age, sex, weight_class, bodyweight, height, activity, goal, status, squat, bench, deadlift, kcal_target, protein_target, created_at, training_squat, training_bench, training_deadlift, user_id, competition_date, hidden, vacation_until, snooze_until, onboarding_completed_at, enkel_visning'

// En række fra update/insert har ikke notes. Coachens noter (og mobilitetens notes_db) fra den viste række bevares.
export function medNoterFra(raekke, tidligere) {
  if (!raekke || typeof raekke !== 'object' || !tidligere || tidligere.id !== raekke.id) return raekke
  const ud = { ...raekke }
  for (const felt of ['notes', 'notes_db']) {
    if (!Object.prototype.hasOwnProperty.call(ud, felt) && Object.prototype.hasOwnProperty.call(tidligere, felt)) ud[felt] = tidligere[felt]
  }
  return ud
}
