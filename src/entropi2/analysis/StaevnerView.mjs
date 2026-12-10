// Ordre 1705: atleten ser de stævneresultater, coachen har registreret, i Udvikling.
// Navneområde i stedet for navngivne hooks: de lukkede prøveharnesser erstatter react med en
// fixture, der kun har createElement. Hooks køres kun, når komponenten gengives af React.
import * as React from 'react'
import { formatHistoryKg } from './fourWeekHistory.mjs'
import { developmentDate } from './developmentModel.mjs'

export const MEET_FIELDS = 'meet_date, meet_name, squat, bench, deadlift, total, meet_type, entered_by'
export const MEET_LIMIT = 5
// Ordre 3799: en dag kan have både atletens og coachens række; hent nok til, at fem dage står tilbage efter onePerDay.
const MEET_READ_LIMIT = MEET_LIMIT * 2
const LIFTS = [['squat', 'Squat'], ['bench', 'Bænkpres'], ['deadlift', 'Dødløft']]
// PostgREST kan sende numeric som tekst; tomme og ikke konkurrerede løft er null og vises ikke.
const kg = value => {
  const n = typeof value === 'string' && value.trim() ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null
}

// Kun læsning med atletens egen klient og eget id. Fejl giver null, og så vises intet.
export async function readMeetResults({ client, athleteId }) {
  const result = await client.from('meet_results').select(MEET_FIELDS)
    .eq('athlete_id', athleteId).order('meet_date', { ascending: false }).limit(MEET_READ_LIMIT)
  if (!result || result.error || !Array.isArray(result.data)) return null
  return result.data
}

// Ordre 3585: ét stævne pr. dag (meet_results_en_pr_dag). Har dagen både atletens og coachens række,
// vises coachens; ellers den første. Ellers stod dagen to gange og blev sit eget "forrige stævne".
const onePerDay = rows => {
  const byDay = new Map()
  for (const row of rows) {
    const day = row.meet_date.slice(0, 10)
    const seen = byDay.get(day)
    if (!seen || (seen.entered_by !== 'coach' && row.entered_by === 'coach')) byDay.set(day, row)
  }
  return [...byDay.values()]
}

// Nyeste først, højst 5; rækker uden gyldig dato springes over. Ingen nye beregninger.
export function meetRows(rows) {
  return onePerDay((Array.isArray(rows) ? rows : [])
    .filter(row => /^\d{4}-\d{2}-\d{2}$/.test(String(row?.meet_date ?? '').slice(0, 10))))
    .map(row => ({ day: row.meet_date.slice(0, 10), type: row.meet_type === 'bench' ? 'bench' : 'sbd', name: String(row.meet_name ?? '').trim() || 'Stævne',
      total: kg(row.total), lifts: LIFTS.filter(([key]) => kg(row[key]) !== null).map(([key, label]) => [label, kg(row[key])]) }))
    .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0))
    .slice(0, MEET_LIMIT)
}

// Ordre 3135: giver værten stævneresultaterne (hentet ved login), læses de ikke igen; meetRows tager de nyeste 5.
export function useMeetResults({ client, athleteId, rows: known }) {
  const [state, setState] = React.useState(null)
  // Klienten kan være et nyt objekt ved hver gengivelse; læsningen hører til atleten.
  const clientRef = React.useRef(client)
  clientRef.current = client
  const given = Array.isArray(known)
  const live = !given && athleteId != null && typeof client?.from === 'function'
  // Ordre 3799: kommer atleten tilbage til skærmen, læses listen igen, så et nyt resultat ses uden genindlæsning.
  const [reads, setReads] = React.useState(0)
  React.useEffect(() => {
    if (!live || typeof window?.addEventListener !== 'function') return undefined
    const again = () => { if (window.document?.visibilityState !== 'hidden') setReads(n => n + 1) }
    window.addEventListener('focus', again); window.addEventListener('visibilitychange', again)
    return () => { window.removeEventListener('focus', again); window.removeEventListener('visibilitychange', again) }
  }, [live])
  React.useEffect(() => {
    if (!live) return undefined
    let current = true
    readMeetResults({ client: clientRef.current, athleteId })
      .then(rows => { if (current) setState(prev => (rows === null && prev?.athleteId === athleteId ? prev : { athleteId, rows })) }, () => { if (current) setState(prev => (prev?.athleteId === athleteId ? prev : null)) })
    return () => { current = false }
  }, [live, athleteId, reads])
  if (given) return meetRows(known)
  return live && state?.athleteId === athleteId ? meetRows(state.rows) : []
}

// Ordre 2555: ændring mod næste række (forrige stævne). Kun de hentede felter; rundet mod flydende støj.
const LIFT_SHORT = [['Squat', 'SQ'], ['Bænkpres', 'BP'], ['Dødløft', 'DL']]
const signed = delta => {
  const d = Math.round(delta * 100) / 100
  return d === 0 ? '0' : `${d > 0 ? '+' : '-'}${formatHistoryKg(Math.abs(d))}`
}
export function meetChange(row, older) {
  if (!older || row.type !== older.type || row.total === null || older.total === null) return null
  const total = Math.round((row.total - older.total) * 100) / 100
  const head = total === 0 ? 'Total uændret' : `Total ${signed(total)} kg`
  const value = (r, label) => r.lifts.find(([name]) => name === label)?.[1]
  const lifts = LIFT_SHORT.map(([label, short]) => [short, value(row, label), value(older, label)])
  const all = lifts.every(([, now, before]) => now !== undefined && before !== undefined)
  return `${head} siden forrige stævne${all ? ` (${lifts.map(([short, now, before]) => `${short} ${signed(now - before)}`).join(' · ')})` : ''}`
}

const card = { border: '1px solid #414139', borderRadius: 16, padding: 16, marginBottom: 16, minWidth: 0 }

// Ordre 3616: total null med løft viser summen, når alle tre løft findes, ellers "total ikke registreret".
const totalText = row => {
  if (row.total !== null) return `Total ${formatHistoryKg(row.total)} kg`
  if (row.lifts.length === LIFTS.length) {
    return `Total ${formatHistoryKg(Math.round(row.lifts.reduce((sum, [, value]) => sum + value, 0) * 100) / 100)} kg`
  }
  return row.lifts.length > 0 ? 'Total ikke registreret' : null
}

// Ordre 3799: ændringen måles mod det forrige stævne af samme type (bænk mod bænk, SBD mod SBD).
const changeText = (rows, i) => meetChange(rows[i], rows.slice(i + 1).find(older => older.type === rows[i].type))

export function MeetList({ rows }) {
  if (!rows.length) return null
  const h = React.createElement
  return h('section', { 'aria-label': 'Stævner', 'data-analysis-meets': true, style: card },
    h('h2', null, 'Stævner'),
    h('ul', { style: { listStyle: 'none', padding: 0, margin: 0 } },
      ...rows.map((row, i) => h('li', { key: `${row.day}-${row.name}`, style: { padding: '8px 0', borderTop: '1px solid #2c2c26' } },
        h('p', { style: { margin: 0, lineHeight: 1.5 } },
          h('strong', null, developmentDate(row.day)), ` · ${row.name}`),
        row.lifts.length > 0 || row.total !== null ? h('p', { style: { margin: '4px 0 0', lineHeight: 1.5 } },
          [totalText(row), ...row.lifts.map(([label, value]) => `${label} ${formatHistoryKg(value)} kg`)].filter(Boolean).join(' · ')) : null,
        changeText(rows, i) && h('p', { 'data-meet-change': true, style: { margin: '4px 0 0', lineHeight: 1.5 } }, changeText(rows, i))))))
}

export default function StaevnerView({ client, athleteId, rows }) {
  return React.createElement(MeetList, { rows: useMeetResults({ client, athleteId, rows }) })
}
