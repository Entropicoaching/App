// Ordre 4419 (Marc 18. dec.: "den kommer med retter som der ikke er handlet ind til"): alt, atleten får foreslået inden for
// en sendt uge, bruger kun varer fra ugens indkøb. Ren regel uden læsning, uden lagring og uden navne.
import { weekEnd } from './atlet/ugeSlut.mjs'

const MAANEDER = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']
const ISO_DAG = /^\d{4}-\d{2}-\d{2}$/
const dag = iso => Number(iso.slice(8, 10))
const maaned = iso => MAANEDER[Number(iso.slice(5, 7)) - 1]
const plus = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)

// Den sendte uges dage (7 i træk, sidste dag = weekEnd), eller null uden en sendt uge (fx en enkelt plan).
export function sendtUge(validFroms) {
  const slut = weekEnd(validFroms)
  return slut ? Array.from({ length: 7 }, (_, i) => plus(slut, i - 6)) : null
}

// "21. til 27. dec." eller "28. dec. til 3. jan."; én dag er "21. dec.".
export function ugeTekst(dates) {
  const d = (Array.isArray(dates) ? dates : []).filter(x => ISO_DAG.test(String(x))).sort()
  if (!d.length) return ''
  const foerst = d[0], sidst = d[d.length - 1]
  if (foerst === sidst) return `${dag(foerst)}. ${maaned(foerst)}`
  const start = foerst.slice(0, 7) === sidst.slice(0, 7) ? `${dag(foerst)}.` : `${dag(foerst)}. ${maaned(foerst)}`
  return `${start} til ${dag(sidst)}. ${maaned(sidst)}`
}
export const indkoebOverskrift = dates => (ugeTekst(dates) ? `Indkøb ${ugeTekst(dates)}` : 'Indkøb fra kostplanen')

// Dage efter den sendte uges slut har ingen retter: en plan, der gælder videre, er ikke handlet ind til.
export function efterSendtUge(validFroms, date) {
  const slut = weekEnd(validFroms)
  return slut !== null && date > slut
}

// En ret kan laves af indkøbet, når alle dens varer står på listen. indkoeb: Set eller liste af foodId.
export function kanLavesAf(recipe, indkoeb) {
  const har = indkoeb instanceof Set ? indkoeb : new Set(indkoeb ?? [])
  const varer = recipe?.ingredients ?? []
  return varer.length > 0 && varer.every(i => har.has(i.foodId))
}

// Varerne i ugens valgte retter (fx husstandens fælles aftensmad på ugens dage).
export function ugensIndkoeb(maaltider, dates, opskriftFra) {
  const dage = new Set(dates ?? []), ud = new Set()
  for (const m of maaltider ?? []) {
    if (!dage.has(m?.dato)) continue
    for (const i of opskriftFra(m.opskrift_id)?.ingredients ?? []) ud.add(i.foodId)
  }
  return ud
}
