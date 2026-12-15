// Ordre 4228: atletens egne tunge sæt til fremgangen i passet, hentet først når folden åbnes.
// Samme opslag som Fremgang-fanen (fremgangLogsQuery, nyeste først med grænse). Fejl giver null; intet skrives.
import { fremgangLogsQuery } from '../../../fremgangLogs.js'

export async function readHovedloeftFremgang({ athleteId, client } = {}) {
  if (typeof athleteId !== 'string' || !athleteId.trim()) return null
  try {
    const database = client ?? (await import('../../../supabase.js')).supabase
    const page = await fremgangLogsQuery(database, athleteId)
    return page?.error || !Array.isArray(page?.data) ? null : page.data
  } catch { return null }
}
