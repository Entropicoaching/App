// Ordre 2921 (Marc 18. nov.: coachsiden ryddet; Marc 28. nov.: "gør Entropi Coaching bedre (coachvisning, atlet, kost, video)").
// Rene hjælpere: hvem trænede i går (forsiden) og hvornår var sidste log (profilen). Ingen læsning, intet ur, intet gemmes;
// forsiden bruger de aktivitetsrækker, coachModel allerede har, og profilen de rækker, den allerede henter.
import { activityDay } from '../../dashboard/coachInactive.mjs'

export const TRAENEDE_NAVNE_MAX = 3
const MAANEDER = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']

const loggetDag = row => typeof row?.logged_at === 'string' ? activityDay(row.logged_at) : null
const dagFoer = day => /^\d{4}-\d{2}-\d{2}$/.test(day || '') ? new Date(Date.parse(day + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10) : null

// Dansk kort dato fra en kalenderdag, fx "3. dec."
export function kortDato(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return null
  const m = Number(day.slice(5, 7)), d = Number(day.slice(8, 10))
  return m >= 1 && m <= 12 ? `${d}. ${MAANEDER[m - 1]}` : null
}

const navneListe = names => {
  const vist = names.slice(0, TRAENEDE_NAVNE_MAX), rest = names.length - vist.length
  if (rest > 0) return `${vist.join(', ')} og ${rest} ${rest === 1 ? 'til' : 'andre'}`
  return vist.length > 1 ? `${vist.slice(0, -1).join(', ')} og ${vist[vist.length - 1]}` : vist[0]
}

/**
 * Forsidens linje. athletes: de synlige atleter ({ id, name }). rows: aktivitetsrækker ({ athlete_id, logged_at, skipped }).
 * complete: læsningen dækker alle synlige atleter og er ikke afkortet. Fundne navne er altid sande; "Ingen trænede i går"
 * står kun, når læsningen er komplet. Ellers returneres null (ingen linje), så en manglende læsning ikke ligner en hviledag.
 */
export function traenedeIGaar({ athletes = [], rows = [], day, complete = false } = {}) {
  const igaar = dagFoer(day)
  if (!igaar || !Array.isArray(athletes) || !Array.isArray(rows)) return null
  const fundet = new Set()
  for (const row of rows) if (row && row.skipped !== true && loggetDag(row) === igaar) fundet.add(row.athlete_id)
  const names = athletes.filter(a => a?.id && fundet.has(a.id)).map(a => a.name || 'Atlet uden navn')
  if (names.length) return { count: names.length, names, text: `Trænede i går: ${navneListe(names)}` }
  return complete === true ? { count: 0, names: [], text: 'Ingen trænede i går' } : null
}

/**
 * Profilens linje. rows: atletens egne logrækker, loaded: læsningen lykkedes. Springer sprungne sæt over.
 * Returnerer null, før rækkerne er hentet, så en fejl eller en venteskærm ikke ligner en atlet uden log.
 */
export function sidsteLog({ rows = [], athleteId, loaded = false } = {}) {
  if (loaded !== true || !Array.isArray(rows)) return null
  let nyeste = null
  for (const row of rows) {
    if (!row || row.skipped === true || (athleteId != null && row.athlete_id !== athleteId)) continue
    const dag = loggetDag(row)
    if (dag && (!nyeste || dag > nyeste)) nyeste = dag
  }
  return nyeste ? { day: nyeste, text: `Sidste log: ${kortDato(nyeste)}` } : { day: null, text: 'Intet logget endnu' }
}
