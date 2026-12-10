import { FOCUS_LIFTS, FOCUS_NEEDS } from './mobilityFocus.mjs'

export const DEFAULT_COACH_MOBILITY = false
const start = '\n[HARA-MOBILITY-V1]\n'
const end = '\n[/HARA-MOBILITY-V1]'
const validId = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 200
export function coachCatalog(lift, library = {}) {
  const keys = lift === 'Dødløft' ? ['Dødløft — Konventionel', 'Dødløft — Sumo'] : [lift]
  if (!FOCUS_LIFTS.includes(lift)) return []
  return keys.flatMap(key => Array.isArray(library?.[key]) ? library[key] : [])
    .flatMap(slot => Array.isArray(slot?.options) ? slot.options : [])
    .filter((ex, i, all) => validId(ex?.id) && typeof ex.name === 'string' && all.findIndex(other => other?.id === ex.id) === i)
}
export function validCoachChoices(choices, library) {
  return choices && typeof choices === 'object' && !Array.isArray(choices) &&
    Object.keys(choices).length <= 3 && Object.entries(choices).every(([lift, choice]) =>
      FOCUS_LIFTS.includes(lift) && choice && FOCUS_NEEDS[lift].includes(choice.need) &&
      Array.isArray(choice.ids) && choice.ids.length <= 3 && new Set(choice.ids).size === choice.ids.length &&
      choice.ids.every(id => typeof id === 'string' && coachCatalog(lift, library).some(ex => ex.id === id)))
}
function splitNotes(notes) {
  if (notes != null && typeof notes !== 'string') throw Error('Ugyldigt notefelt.')
  const text = notes ?? ''
  const a = text.indexOf(start), b = text.indexOf(end)
  if (a === -1 && b === -1) return { text, data: null }
  if (a < 0 || b < a || text.indexOf(start, a + start.length) !== -1 || text.indexOf(end, b + end.length) !== -1) throw Error('Ugyldigt mobilitetsvalg i notefeltet.')
  return { text: text.slice(0, a) + text.slice(b + end.length), data: JSON.parse(text.slice(a + start.length, b)) }
}
export function readCoachChoices(enabled, athleteId, notes, library) {
  if (enabled !== true) return { choices: {}, error: null }
  try {
    if (!validId(athleteId)) throw Error('Atlet mangler.')
    const { data } = splitNotes(notes)
    if (data === null) return { choices: {}, error: null }
    if (data.version !== 1 || data.athleteId !== athleteId || !validCoachChoices(data.choices, library)) throw Error('Ugyldigt mobilitetsvalg.')
    return { choices: data.choices, error: null }
  } catch { return { choices: {}, error: 'Coachens mobilitetsvalg kunne ikke læses.' } }
}
export function coachNotes(athleteId, notes, choices, library) {
  if (!validId(athleteId) || !validCoachChoices(choices, library)) throw Error('Vælg gyldigt fokus og højst tre biblioteksøvelser pr. løft.')
  const existing = readCoachChoices(true, athleteId, notes, library)
  if (existing.error) throw Error(existing.error)
  const { text } = splitNotes(notes)
  return Object.keys(choices).length ? text + start + JSON.stringify({ version: 1, athleteId, choices }) + end : text
}
// Existing athletes.notes text transport. Compare the old field to avoid overwriting a concurrent edit.
// No local storage, no new table, column or remote dependency.
export async function saveCoachChoices({ enabled, client, coachId, athlete, choices, library, noteText }) {
  if (enabled !== true) return { error: 'Mobilitetsvalg er slået fra.' }
  try {
    if (!validId(coachId) || !validId(athlete?.id) || athlete.coach_id !== coachId) throw Error('Atleten tilhører ikke denne coach.')
    if (readCoachChoices(true, athlete.id, athlete.notes, library).error) throw Error('notes')
    if (noteText !== undefined && (typeof noteText !== 'string' || noteText.includes('[HARA-MOBILITY-V1]') || noteText.includes('[/HARA-MOBILITY-V1]'))) throw Error('notes')
    const notes = coachNotes(athlete.id, noteText === undefined ? athlete.notes : noteText, choices, library)
    // Ordre 3842: set_athlete_notes_v1 gemmer med samme sammenligning; findes den ikke endnu, bruges den gamle vej.
    const gemt = typeof client.rpc === 'function'
      ? await client.rpc('set_athlete_notes_v1', { p_athlete_id: athlete.id, p_expected: athlete.notes ?? null, p_notes: notes })
      : null
    const mangler = gemt?.error && (gemt.error.code === 'PGRST202' || gemt.error.code === '42883' || /could not find the function/i.test(String(gemt.error.message || '')))
    if (gemt && !mangler) {
      if (gemt.error || gemt.data !== notes) throw Error('save')
      const ud = { ...athlete, notes }
      delete ud.notes_db
      return { athlete: ud, error: null }
    }
    let query = client.from('athletes').update({ notes }).eq('id', athlete.id).eq('coach_id', coachId)
    query = athlete.notes == null ? query.is('notes', null) : query.eq('notes', athlete.notes)
    const { data, error } = await query.select('*').single()
    if (error || !data || data.id !== athlete.id || data.coach_id !== coachId || data.notes !== notes) throw Error('save')
    return { athlete: data, error: null }
  } catch { return { error: 'Valget blev ikke gemt. Genindlæs profilen og prøv igen.' } }
}

export function visibleCoachNotes(notes) {
  try { return splitNotes(notes).text } catch { return '' }
}
export async function saveCoachNoteText(args) {
  const result = readCoachChoices(args.enabled, args.athlete?.id, args.athlete?.notes, args.library)
  if (result.error) return { error: result.error }
  return saveCoachChoices({ ...args, choices: result.choices })
}

// Ordre 2993: coachens mobilitetsvalg ligger i coach_mobility_choices_v1 (én række pr. atlet).
// Markøren i athletes.notes er reserve: den læses, når tabellen intet har, og skrives med bagefter, men ryddes ikke.
// Læsningen lægger tabellens valg ind som markør i athlete.notes i hukommelsen, så alle læsere virker uændret.
// Råteksten fra rækken bliver i notes_db, så en notetekst stadig sammenlignes med det, der står i databasen.
export const MOBILITY_TABLE = 'coach_mobility_choices_v1'
const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key)

// Læserne validerer valget mod biblioteket, så en ugyldig række vises som "kunne ikke læses" og ikke som et gyldigt valg.
export function withTableChoices(athlete, row) {
  const object = value => value && typeof value === 'object' && !Array.isArray(value)
  if (!athlete || !validId(athlete.id) || !row || row.athlete_id !== athlete.id || !object(row.choices)) return athlete
  const raw = has(athlete, 'notes_db') ? athlete.notes_db : athlete.notes
  try {
    const marker = Object.keys(row.choices).length ? start + JSON.stringify({ version: 1, athleteId: athlete.id, choices: row.choices }) + end : ''
    return { ...athlete, notes_db: raw, notes: visibleCoachNotes(raw) + marker }
  } catch { return athlete }
}

// Henter rækkerne for én atlet eller en liste. Fejl eller manglende tabel giver rækkerne uændret (markøren er reserve).
export async function withMobilityTable(client, athletes) {
  const list = Array.isArray(athletes) ? athletes : athletes ? [athletes] : []
  if (!list.length || typeof client?.from !== 'function') return athletes
  try {
    let query = client.from(MOBILITY_TABLE).select('athlete_id, choices')
    if (!Array.isArray(athletes)) query = query.eq('athlete_id', athletes.id)
    const { data, error } = await query
    if (error || !Array.isArray(data)) return athletes
    const rows = new Map(data.map(row => [row?.athlete_id, row]))
    const merged = list.map(athlete => withTableChoices(athlete, rows.get(athlete?.id)))
    return Array.isArray(athletes) ? merged : merged[0]
  } catch { return athletes }
}

// Ordre 3842 (3450): athletes læses uden notes; coachens noter lægges på rækkerne fra coach_athlete_notes_v1().
// Findes funktionen ikke endnu (før migrationen), læses id og notes direkte som før. Fejl giver rækkerne uændret.
// Kun coachens læsninger kalder den; atletens egen læsning henter aldrig noter.
export async function withCoachNotes(client, athletes) {
  const list = Array.isArray(athletes) ? athletes : athletes ? [athletes] : []
  const ids = list.map(athlete => athlete?.id).filter(validId)
  if (!ids.length || typeof client?.from !== 'function') return athletes
  let notes = null
  try {
    if (typeof client.rpc === 'function') {
      const { data, error } = await client.rpc('coach_athlete_notes_v1')
      if (!error && Array.isArray(data)) notes = new Map(data.map(row => [row?.athlete_id, row?.notes ?? null]))
      else if (!(error?.code === 'PGRST202' || error?.code === '42883' || /could not find the function/i.test(String(error?.message || '')))) return athletes
    }
    if (!notes) {
      const { data, error } = await client.from('athletes').select('id, notes').in('id', ids)
      if (error || !Array.isArray(data)) return athletes
      notes = new Map(data.map(row => [row?.id, row?.notes ?? null]))
    }
  } catch { return athletes }
  const merged = list.map(athlete => athlete && notes.has(athlete.id) ? { ...athlete, notes: notes.get(athlete.id) } : athlete)
  return Array.isArray(athletes) ? merged : merged[0]
}

export async function saveCoachChoicesTable({ enabled, client, coachId, athlete, choices, library }) {
  if (enabled !== true) return { error: 'Mobilitetsvalg er slået fra.' }
  try {
    if (!validId(coachId) || !validId(athlete?.id) || athlete.coach_id !== coachId || !validCoachChoices(choices, library)) throw Error('valg')
    const { data, error } = await client.from(MOBILITY_TABLE)
      .upsert({ athlete_id: athlete.id, coach_id: coachId, choices, updated_at: new Date().toISOString() }, { onConflict: 'athlete_id' })
      .select('athlete_id, coach_id, choices').single()
    if (error || !data || data.athlete_id !== athlete.id || data.coach_id !== coachId || !validCoachChoices(data.choices, library)) throw Error('save')
    // Reserven i noten følger med, hvis det kan lade sig gøre. Fejler det, gælder tabellen alene.
    const raw = { ...athlete, notes: has(athlete, 'notes_db') ? athlete.notes_db : athlete.notes }
    delete raw.notes_db
    const synced = await saveCoachChoices({ enabled: true, client, coachId, athlete: raw, choices: data.choices, library })
    return { athlete: withTableChoices(synced.error ? raw : synced.athlete, data), error: null }
  } catch { return { error: 'Valget blev ikke gemt. Genindlæs profilen og prøv igen.' } }
}

// Notetekst gemmes mod rå-noten fra databasen; valget i den viste note er tabellens og skrives med som reserve.
export async function saveCoachNoteTextTable(args) {
  const { athlete, library } = args
  const shown = readCoachChoices(args.enabled, athlete?.id, athlete?.notes, library)
  if (shown.error) return { error: shown.error }
  const hasRaw = has(athlete, 'notes_db')
  const raw = { ...athlete, notes: hasRaw ? athlete.notes_db : athlete.notes }
  delete raw.notes_db
  const result = await saveCoachChoices({ ...args, athlete: raw, choices: shown.choices })
  if (result.error || !hasRaw) return result
  return { athlete: withTableChoices(result.athlete, { athlete_id: athlete.id, choices: shown.choices }), error: null }
}
