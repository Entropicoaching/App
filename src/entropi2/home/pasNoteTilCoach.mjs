// Ordre 4252 (Marc 12. dec.: "vi skal udvikle på coach og feedback siden af det"): feltet efter "Pas lavet" hedder
// "Kort note til coachen", men noten blev kun gemt på passet (sessions.athlete_comment) og nåede aldrig coachens Indbakke.
// Nu sendes en gemt note også som atletens besked (messages, spor besked). Så står den i Indbakken, ét tryk åbner samtalen
// med svarfeltet, og coachens svar står under noten i atletens Beskeder. Ingen ny tabel eller kolonne.
// Samme note til samme pas sendes kun én gang (husket på telefonen); en ændret note sendes igen.
// Fejler afsendelsen, er noten stadig gemt på passet; næste gemning prøver igen. Klienten hentes først ved kald.
const noegle = (athleteId, sessionId) => `entropi-pasnote-4252:${athleteId}:${sessionId}`
// To hurtige gemninger af samme note, før den første er sendt, giver kun én besked.
const iGang = new Set()

export const pasNoteTekst = ({ title, rating, note }) =>
  `Note til ${typeof title === 'string' && title.trim() ? title.trim() : 'passet'}${Number.isInteger(rating) ? ` (${rating} af 5)` : ''}: ${note}`

export async function sendPasNoteTilCoach({ athleteId, sessionId, title, rating, note, client, storage } = {}) {
  const tekst = typeof note === 'string' ? note.trim() : ''
  if (!tekst || typeof athleteId !== 'string' || !athleteId || sessionId == null) return false
  const lager = storage ?? globalThis.localStorage
  const key = noegle(athleteId, sessionId)
  try { if (lager?.getItem(key) === tekst) return 'sendt' } catch { /* uden lager sendes noten */ }
  const vagt = `${key}|${tekst}`
  if (iGang.has(vagt)) return 'sendt'
  iGang.add(vagt)
  try { return await send({ key, tekst, athleteId, title, rating, client, lager }) } finally { iGang.delete(vagt) }
}

async function send({ key, tekst, athleteId, title, rating, client, lager }) {
  const row = { id: globalThis.crypto.randomUUID(), athlete_id: athleteId, sender_role: 'athlete', category: 'besked',
    content: pasNoteTekst({ title, rating, note: tekst }) }
  try {
    const database = client ?? (await import('../../supabase.js')).supabase
    const result = await database.from('messages').insert(row)
    if (result?.error) return false
  } catch { return false }
  try { lager?.setItem(key, tekst) } catch { /* næste gemning sender igen */ }
  return true
}
