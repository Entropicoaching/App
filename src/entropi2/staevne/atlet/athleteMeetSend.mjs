import { LIFTS } from '../meetModel.mjs'
import { summarize, validResults } from './athleteMeetModel.mjs'
import { erDublet } from '../../../genforsoegsId.mjs'

// Ordre 2958: atletens bekræftede forsøg til public.meet_results med entered_by 'athlete'
// (RLS fra meet_results_athlete_write_2948). Coachens rækker røres aldrig; uden kolonnen er det ren kladde.
const PLAN_COLUMNS = { squat: 'squat', bench: 'bench', deadlift: 'dead' }
const kg = value => {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value.replace(',', '.')) : value
  return typeof n === 'number' && Number.isFinite(n) && n >= 2.5 && n <= 2000 ? n : null
}

// Coachens meet_plans-række som AthleteMeetDay's plans. Et løft uden tre gyldige forsøg er uden plan.
// Ordre 3462: "Kun bænkpres" gemmer stadig squat og dead fra en tidligere SBD-plan; de er ikke konkurreret.
export function plansFromMeetPlan(row) {
  return Object.fromEntries(Object.keys(LIFTS).map(lift => {
    const attempts = [1, 2, 3].map(n => kg(row?.[`${PLAN_COLUMNS[lift]}${n}`]))
    return [lift, (row?.meet_type !== 'bench' || lift === 'bench') && attempts.every(value => value !== null)
      ? { status: 'ready', attempts, warmup: [], openerTime: null } : { status: 'empty' }]
  }))
}

// Bedste godkendte forsøg pr. konkurreret løft; total kun når alle konkurrerede løft har et godkendt forsøg.
export function meetResultRow(plans, results) {
  if (!validResults(results)) return null
  const picked = Object.keys(LIFTS).filter(lift => plans?.[lift]?.status === 'ready')
  const { best } = summarize(plans, results)
  if (!picked.length || picked.every(lift => best[lift] == null)) return null
  const values = Object.fromEntries(Object.keys(LIFTS).map(lift => [lift, picked.includes(lift) ? best[lift] ?? null : null]))
  const total = picked.every(lift => values[lift] != null) ? picked.reduce((sum, lift) => sum + values[lift], 0) : null
  return { meet_type: picked.length === 3 ? 'sbd' : picked.length === 1 ? picked[0] : 'custom', ...values, total }
}

const missingColumn = error => error?.code === '42703' || error?.code === 'PGRST204' ||
  /entered_by/i.test(String(error?.message ?? ''))

// Svar: sent, empty (intet godkendt forsøg), coach (coachen har registreret dagen), unavailable (kolonnen mangler) eller error.
export async function sendMeetResults({ client, athleteId, meetDate, plans, results } = {}) {
  const row = meetResultRow(plans, results)
  if (!row) return { status: 'empty' }
  if (typeof athleteId !== 'string' || !athleteId || typeof meetDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(meetDate))
    return { status: 'error' }
  try {
    const database = client ?? (await import('../../../supabase.js')).supabase
    // Ordre 3483 (meet_results_en_pr_dag, uge 50): når atletens anden telefon indsætter dagens række mellem opslag
    // og insert, giver insert 23505. Så læses dagen igen, og atletens egen række rettes (højst én gang til).
    for (let forsoeg = 0; forsoeg < 2; forsoeg++) {
      const read = await database.from('meet_results').select('id, entered_by').eq('athlete_id', athleteId).eq('meet_date', meetDate)
      if (read.error) return { status: missingColumn(read.error) ? 'unavailable' : 'error' }
      const rows = Array.isArray(read.data) ? read.data : []
      if (rows.some(r => r?.entered_by !== 'athlete')) return { status: 'coach' }
      const own = rows.find(r => r?.entered_by === 'athlete' && r.id != null)
      const write = own
        ? await database.from('meet_results').update(row).eq('id', own.id).eq('athlete_id', athleteId).eq('entered_by', 'athlete').select('id')
        : await database.from('meet_results').insert({ athlete_id: athleteId, meet_date: meetDate, ...row, entered_by: 'athlete' }).select('id')
      if (!own && forsoeg === 0 && erDublet(write.error)) continue
      if (write.error) return { status: missingColumn(write.error) ? 'unavailable' : 'error' }
      // En update på 0 rækker betyder, at coachen har overtaget rækken imellem.
      if (!Array.isArray(write.data) || write.data.length === 0) return { status: own ? 'coach' : 'error' }
      return { status: 'sent' }
    }
    return { status: 'error' }
  } catch { return { status: 'error' } }
}
