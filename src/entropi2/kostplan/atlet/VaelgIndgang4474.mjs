import * as React from 'react'
import { RET_VALG, alleValgt, vaelgLinje, valgteRetter, iMorgenValg } from './vaelgModel4424.mjs'

const h = React.createElement
const control = { minHeight: 44, minWidth: 44, maxWidth: '100%', font: 'inherit', whiteSpace: 'normal', boxSizing: 'border-box',
  background: '#1c1c18', color: '#edeae2', border: '1px solid #414139', borderRadius: 8, padding: '8px 12px', cursor: 'pointer' }
const primary = { ...control, background: '#edeae2', color: '#16160f', border: 0, fontWeight: 600 }
const lille = { margin: '4px 0 0', fontSize: '0.85rem', color: '#c9c5b9' }
// KostIDag giver pladsen margin 0 -16px, så den åbne vælger har kortets fulde bredde; indgangen rykker ind igen.
const plads = { margin: '8px 16px 12px' }
const VIS_DAGE = 2

// Undertekst: hvad knappen gør, eller hvor langt atleten er.
export function indgangTekst(skridt = []) {
  const valgt = skridt.filter(s => s.valgt !== null).length
  if (valgt) return `${valgt} af ${skridt.length} måltider valgt. Tryk og vælg resten.`
  const antal = skridt.map(s => s.alts.length)
  const min = Math.min(...antal), max = Math.max(...antal)
  return `Vælg mellem ${min === max ? max : `${min} til ${max}`} retter til hvert måltid. Indkøbslisten laves af dine valg.`
}

// Ordre 4474 (4469s blindtest fund 3: linjen "Vælg dine retter til næste uge" overses). Øverst i I dag-kortet står en tydelig
// knap med en linje, der siger hvad den gør; når alt er valgt, står de valgte retter kort samme sted med "Ret valg".
// Vælgerens indhold (VaelgRetter4424) er uændret; VaelgRetter4424 viser kun denne indgang, når den er lukket.
// Ordre 4490 (4484s blindtest fund 3): dagens plan kan have færre måltider end i morgen; så siges antallet kort.
export function antalTekst(iDag, iMorgen) {
  if (!(iDag > 0) || !(iMorgen > 0) || iDag === iMorgen) return ''
  return `${iDag} ${iDag === 1 ? 'måltid' : 'måltider'} planlagt i dag, ${iMorgen} i morgen.`
}

export default function VaelgIndgang4474({ dage, skridt, alternativer, valg, onVaelg, onRet, today, iDagAntal }) {
  if (alleValgt(skridt)) {
    const valgte = valgteRetter(dage, alternativer, valg)
    return h('section', { 'data-kost-vaelg-indgang': 'valgt', 'aria-label': 'Dine valgte retter',
      style: { ...plads, padding: 12, borderRadius: 10, border: '1px solid #414139', background: '#1c1c18', color: '#edeae2' } },
      h('p', { style: { margin: 0, fontWeight: 700 } }, 'Dine retter er valgt ✓'),
      h('ul', { style: { margin: '6px 0 0', paddingLeft: 18 } }, ...valgte.slice(0, VIS_DAGE).map(d => h('li', { key: d.date, style: { marginTop: 2, fontSize: '0.9rem' } },
        h('strong', null, d.dag), ' ', d.retter.map(r => r.navn).join(' · ')))),
      valgte.length > VIS_DAGE && h('p', { style: lille }, `og ${valgte.length - VIS_DAGE} ${valgte.length - VIS_DAGE === 1 ? 'dag' : 'dage'} mere`),
      h('button', { type: 'button', 'data-kost-vaelg-ret': '', style: { ...control, marginTop: 8 }, onClick: onRet }, RET_VALG))
  }
  const iMorgen = iMorgenValg(skridt, today), antal = antalTekst(iDagAntal, iMorgen.antal)
  return h('div', { 'data-kost-vaelg-indgang': 'vaelg', style: plads },
    h('button', { type: 'button', 'data-kost-vaelg-linje': '', onClick: onVaelg,
      style: { ...primary, display: 'grid', gap: 2, width: '100%', textAlign: 'left', padding: '10px 14px', border: '2px solid #e2b04a' } },
      h('span', { style: { fontSize: '1.05rem', fontWeight: 700 } }, vaelgLinje(dage), ' ›'),
      h('span', { 'data-kost-vaelg-undertekst': '', style: { fontSize: '0.85rem', fontWeight: 400 } }, indgangTekst(skridt))),
    // Ordre 4490: under knappen står i morgen-valget, når det findes; dagens ret i kortet er urørt.
    iMorgen.retter.length > 0 && h('p', { 'data-kost-i-morgen-valg': '', style: { ...lille, color: '#edeae2' } }, `I morgen: ${iMorgen.retter.join(', ')}`),
    antal && h('p', { 'data-kost-i-dag-antal': '', style: lille }, antal))
}
