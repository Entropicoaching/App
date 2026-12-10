// Ordre 3842 (3450 del 2): appen læser athletes med en fast kolonneliste uden notes.
// Efter 3450-migrationen kan anon og authenticated ikke læse athletes.notes; select('*') og .select()
// efter insert/update giver så 42501. Coachens noter hentes og gemmes via coach_athlete_notes_v1()
// og set_athlete_notes_v1(). Findes funktionerne ikke endnu, bruges den gamle vej, så koden kan gå
// live før migrationen. Modulet har ingen imports, så lukkede importgrafer ikke ændres.

// Alle kolonner i public.athletes undtagen notes (prod-skema 8. nov. + enkel_visning fra 3190).
// Nye kolonner på athletes skal både have grant select og stå her.
export const ATHLETE_COLUMNS = 'id, coach_id, name, email, age, sex, weight_class, bodyweight, height, activity, goal, status, squat, bench, deadlift, kcal_target, protein_target, created_at, training_squat, training_bench, training_deadlift, user_id, competition_date, hidden, vacation_until, snooze_until, onboarding_completed_at, enkel_visning'
// Samme liste uden enkel_visning: bruges kun, hvis databasen svarer, at en kolonne ikke findes (42703).
export const ATHLETE_COLUMNS_BASE = ATHLETE_COLUMNS.replace(', enkel_visning', '')

const manglerKolonne = error => error?.code === '42703' || error?.code === 'PGRST204'
// PostgREST svarer PGRST202, når funktionen ikke findes i skemaet; Postgres selv 42883.
export const manglerFunktion = error => error?.code === 'PGRST202' || error?.code === '42883' ||
  /could not find the function/i.test(String(error?.message || ''))

// Læser athletes med kolonnelisten; byg(query) lægger filtre og orden på. Mangler en kolonne, prøves basislisten.
export async function laesAtleter(client, byg) {
  const svar = await byg(client.from('athletes').select(ATHLETE_COLUMNS))
  if (!manglerKolonne(svar?.error)) return svar
  return byg(client.from('athletes').select(ATHLETE_COLUMNS_BASE))
}

// Lægger coachens noter ind på rækkerne (én eller en liste). Fejl giver rækkerne uændret.
export async function medCoachNoter(client, athletes) {
  const list = Array.isArray(athletes) ? athletes : athletes ? [athletes] : []
  const ids = list.map(a => a?.id).filter(id => typeof id === 'string' && id)
  if (!ids.length || typeof client?.from !== 'function') return athletes
  let noter = null
  try {
    if (typeof client.rpc === 'function') {
      const svar = await client.rpc('coach_athlete_notes_v1')
      if (!svar?.error && Array.isArray(svar?.data)) noter = new Map(svar.data.map(r => [r?.athlete_id, r?.notes ?? null]))
      else if (svar?.error && !manglerFunktion(svar.error)) return athletes
    }
    if (!noter) {
      // Gammel vej, før migrationen: notes læses direkte. Efter migrationen giver den 42501 og rækkerne uændret.
      const svar = await client.from('athletes').select('id, notes').in('id', ids)
      if (svar?.error || !Array.isArray(svar?.data)) return athletes
      noter = new Map(svar.data.map(r => [r?.id, r?.notes ?? null]))
    }
  } catch { return athletes }
  const merged = list.map(a => a && noter.has(a.id) ? { ...a, notes: noter.get(a.id) } : a)
  return Array.isArray(athletes) ? merged : merged[0]
}

// En række fra update/insert har ikke notes. Coachens noter (og mobilitetens notes_db) fra den viste række bevares.
export function medNoterFra(raekke, tidligere) {
  if (!raekke || typeof raekke !== 'object' || !tidligere || tidligere.id !== raekke.id) return raekke
  const ud = { ...raekke }
  for (const felt of ['notes', 'notes_db']) {
    if (!Object.prototype.hasOwnProperty.call(ud, felt) && Object.prototype.hasOwnProperty.call(tidligere, felt)) ud[felt] = tidligere[felt]
  }
  return ud
}
