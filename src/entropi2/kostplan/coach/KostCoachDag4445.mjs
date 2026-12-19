import * as React from 'react'

// Ordre 4445 (Marc 18. dec. kl. 21:24: "der skal være både en kontrol men også en mulighed for individuel variation på dagen").
// Coachens Kost-fane viser pr. dag i den sendte uge, hvad atleten tilpassede (4425, kost_dag_afvigelser_v1):
// "Frokost: spist ude, normal", "Aftensmad: byttet til <ret>", "Mellemmåltid: sprunget over". Kun læsning; planen ændres ikke.
// RLS: kost_dag_afvigelser_v1_read lader coachen læse egne atleters rækker. Modellen (gyldig) hentes først, når fanen læser.
// Ingen afvigelser, ingen tabel (før migration 4425) eller læsefejl: intet vises.
const h = React.createElement
export const TABEL = 'kost_dag_afvigelser_v1'
const plusDag = (date, n) => new Date(Date.parse(date + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const UGEDAG = ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør']
const MDR = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']
const dagTekst = date => { const d = new Date(`${date}T12:00:00Z`); return `${UGEDAG[d.getUTCDay()]} ${d.getUTCDate()}. ${MDR[d.getUTCMonth()]}` }
const hhmm = min => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
const SKOEN = { lille: 'lille', normal: 'normal', stor: 'stor' }

// Én linje pr. handling. Navnet er måltidstypen, atleten så ("Frokost"); mangler det, står "Måltid".
export function handlingLinje(x) {
  const navn = String(x?.navn || 'Måltid')
  if (x.type === 'ude') return `${navn}: spist ude, ${SKOEN[x.skoen] ?? x.vare?.navn ?? 'ukendt'}`
  if (x.type === 'byt') return `${navn}: byttet til ${x.ret?.navn || 'en anden ret'}`
  if (x.type === 'spring') return `${navn}: sprunget over`
  if (x.type === 'flyt') return `${navn}: flyttet til kl. ${hhmm(x.minut)}`
  if (x.type === 'saml') return `${navn}: slået sammen med næste måltid`
  return null
}

// rows: kost_dag_afvigelser_v1 for atleten. Giver [{ dato, tekst, linjer }] for dage i ugen [fra, fra+6] med gyldige handlinger.
export function coachDagModel({ gyldig }, rows, athleteId, fra) {
  const til = plusDag(fra, 6)
  return (rows ?? []).filter(r => r?.athlete_id === athleteId && r.dato >= fra && r.dato <= til)
    .map(r => ({ dato: r.dato, linjer: (Array.isArray(r.handlinger) ? r.handlinger : []).filter(gyldig).map(handlingLinje).filter(Boolean) }))
    .filter(d => d.linjer.length).sort((a, b) => a.dato.localeCompare(b.dato)).map(d => ({ ...d, tekst: dagTekst(d.dato) }))
}

export async function laesCoachDag({ client, athlete, fra }) {
  if (typeof client?.from !== 'function' || !athlete?.id || !/^\d{4}-\d{2}-\d{2}$/.test(fra ?? '')) return null
  try {
    const model = await import('../atlet/variation4425.mjs')
    const svar = await client.from(TABEL).select('athlete_id,dato,handlinger').eq('athlete_id', athlete.id)
      .gte('dato', fra).lte('dato', plusDag(fra, 6)).limit(50)
    if (!svar || svar.error || !Array.isArray(svar.data)) return null
    return coachDagModel(model, svar.data, athlete.id, fra)
  } catch { return null }
}

// Overskriften nævner ugen, så dagene ikke forveksles med et udkast til næste uge, der står lige over.
export const ugeTekst = fra => {
  const til = plusDag(fra, 6), d = x => `${Number(x.slice(8, 10))}.`
  return fra.slice(5, 7) === til.slice(5, 7) ? `${d(fra)} til ${d(til)} ${MDR[Number(til.slice(5, 7)) - 1]}`
    : `${d(fra)} ${MDR[Number(fra.slice(5, 7)) - 1]} til ${d(til)} ${MDR[Number(til.slice(5, 7)) - 1]}`
}

export function coachDagView(dage, fra = null) {
  if (!Array.isArray(dage) || !dage.length) return null
  return h('section', { 'data-kost-coach-dag': true, style: { textAlign: 'left', margin: '12px 0' } },
    h('h3', { style: { margin: '0 0 4px' } }, fra ? `Atletens tilpassede dage, ${ugeTekst(fra)}` : 'Atletens tilpassede dage'),
    h('p', { style: { margin: '0 0 8px', fontSize: 14, opacity: 0.75 } }, 'Kun til at se (din plan ændres ikke)'),
    dage.map(d => h('div', { key: d.dato, 'data-kost-coach-dag-dato': d.dato, style: { marginBottom: 8 } },
      h('strong', null, d.tekst),
      h('ul', { style: { margin: '2px 0 0', paddingLeft: 18 } }, d.linjer.map((tekst, i) => h('li', { key: i }, tekst))))))
}

export default function KostCoachDag4445({ client, athlete, fra }) {
  const [state, setState] = React.useState({ key: null, dage: null })
  const key = typeof client?.from === 'function' && athlete?.id && fra ? athlete.id + '|' + fra : null
  React.useEffect(() => {
    if (!key) return undefined
    let aktiv = true
    laesCoachDag({ client, athlete, fra }).then(dage => { if (aktiv) setState({ key, dage }) }, () => {})
    return () => { aktiv = false }
  }, [client, key])
  return state.key === key ? coachDagView(state.dage, fra) : null
}
