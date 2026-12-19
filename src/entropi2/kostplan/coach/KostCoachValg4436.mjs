import * as React from 'react'

// Ordre 4436 (Marc 18. dec. kl. 21:24: "som udgangspunkt er det mig og kost skill der bliver enig om hvad der skal laves,
// men der skal være både en kontrol men også en mulighed for individuel variation"). Coachens Kost-fane viser pr. måltid,
// hvilken ret atleten har valgt i ugen med valg (4423/4424), eller "Ikke valgt endnu", og atletens ønsker som en kort liste.
// Kun læsning; coachens uge ændres ikke. Valgmodellen hentes først, når fanen læser. Uden valgtabellerne (før migration
// 4423) eller ved læsefejl vises intet.
const h = React.createElement
export const IKKE_VALGT_ENDNU = 'Ikke valgt endnu'
const plusDag = (date, n) => new Date(Date.parse(date + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const MDR = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']
const datoTekst = date => `${Number(date.slice(8, 10))}. ${MDR[Number(date.slice(5, 7)) - 1]}`

function oenskeLinje(o) {
  if (o?.slags === 'tekst' && o.tekst) return `Ønsker: ${o.tekst}`
  if (o?.slags === 'ret' && Array.isArray(o.varer)) return `Ønsker: ${o.varer.slice(0, 3).join(', ')}`
  if (o?.slags === 'vil_ikke' && Array.isArray(o.varer) && o.varer[0]) return `Vil ikke have: ${o.varer[0]}`
  return null
}

// model: vaelgModel4424 (ugeDage, vaelgSkridt). Ét punkt pr. dagtype og måltid med mindst 2 retter, som atleten ser dem.
export function coachValgModel({ ugeDage, vaelgSkridt }, uge, oensker, athleteId) {
  const alternativer = uge?.alternativer ?? []
  const dage = ugeDage((uge?.dage ?? []).filter(d => d.athleteId === athleteId), alternativer)
  const maaltider = vaelgSkridt(dage, alternativer, uge?.valg ?? []).map(s => ({
    noegle: s.noegle, navn: s.navn, dageTekst: s.dageTekst, typeNr: s.typeNr, antalTyper: s.antalTyper,
    valgt: s.valgt === null ? null : (s.alts.find(a => a.nr === s.valgt)?.navn ?? null) }))
  const liste = (oensker ?? []).filter(o => o?.athlete_id === athleteId).map(oenskeLinje).filter(Boolean).slice(0, 6)
  return { fra: dage[0]?.date ?? null, maaltider, oensker: liste }
}

// Ugen med valg kan være næste uge eller den igangværende (valgene gælder hele ugen), derfor fra 6 dage tilbage.
export async function laesCoachValg({ client, athlete, today }) {
  if (typeof client?.from !== 'function' || !athlete?.id || !today) return null
  try {
    const model = await import('../atlet/vaelgModel4424.mjs')
    const ids = [athlete.id]
    const [uge, oensker] = await Promise.all([
      model.laesNaesteUge({ client, athleteIds: ids, today, fra: plusDag(today, -6) }),
      model.laesOensker(client, ids).catch(() => [])])
    return coachValgModel(model, uge, oensker, athlete.id)
  } catch { return null }
}

const liste = { margin: '0 0 8px', paddingLeft: 18 }
export function coachValgView(model) {
  if (!model || (!model.maaltider?.length && !model.oensker?.length)) return null
  return h('div', { 'data-kost-coach-valg': true, style: { textAlign: 'left', margin: '12px 0' } },
    model.maaltider.length > 0 && h('section', { 'data-kost-coach-valg-retter': true },
      h('h3', { style: { margin: '0 0 4px' } }, 'Atletens valg af retter'),
      model.fra && h('p', { style: { margin: '0 0 8px', fontSize: 14, opacity: 0.75 } }, `Ugen fra ${datoTekst(model.fra)}, kun til at se (ugen ændres ikke)`),
      h('ul', { style: liste }, model.maaltider.map(m => h('li', { key: m.noegle, 'data-valgt': m.valgt ? 'ja' : 'nej', style: { marginBottom: 4 } },
        h('strong', null, m.antalTyper > 1 ? `${m.navn}, dagtype ${m.typeNr} (${m.dageTekst})` : m.navn), ': ',
        m.valgt ?? h('em', null, IKKE_VALGT_ENDNU))))),
    model.oensker.length > 0 && h('section', { 'data-kost-coach-oensker': true },
      h('h3', { style: { margin: '0 0 4px' } }, 'Atletens ønsker'),
      h('ul', { style: liste }, model.oensker.map((tekst, i) => h('li', { key: i }, tekst)))))
}

export default function KostCoachValg4436({ client, athlete, today }) {
  const [state, setState] = React.useState({ key: null, model: null })
  const key = typeof client?.from === 'function' && athlete?.id && today ? athlete.id + '|' + today : null
  React.useEffect(() => {
    if (!key) return undefined
    let aktiv = true
    laesCoachValg({ client, athlete, today }).then(model => { if (aktiv) setState({ key, model }) }, () => {})
    return () => { aktiv = false }
  }, [client, key])
  return state.key === key ? coachValgView(state.model) : null
}
