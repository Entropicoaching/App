import * as React from 'react'
import { RET_VALG, kommendeDage, vaelgSkridt, alleValgt, kanVaelge, valgRaekker, medNytValg, indkoebAfVaelg,
  laesNaesteUge, gemValg, gemOenske, andreDagtyper, naesteTrin, vaelgLinje, faerdigTekst, valgteRetter } from './vaelgModel4424.mjs'

const h = React.createElement
const { useEffect, useState } = React
const card = { margin: '16px 0', padding: 16, borderRadius: 12, background: '#24241f', border: '1px solid #414139', color: '#edeae2' }
const control = { minHeight: 44, minWidth: 44, maxWidth: '100%', font: 'inherit', whiteSpace: 'normal', boxSizing: 'border-box',
  background: '#1c1c18', color: '#edeae2', border: '1px solid #414139', borderRadius: 8, padding: '8px 12px', cursor: 'pointer' }
const primary = { ...control, background: '#edeae2', color: '#16160f', border: 0, fontWeight: 600 }
const lille = { margin: '4px 0 0', fontSize: '0.85rem', color: '#c9c5b9' }

// Ordre 4424: øverst i atletens Kost står én linje, når coachen har sendt næste uge med retter at vælge imellem.
// Tryk åbner valget: ét måltid ad gangen, 2 til 3 kort side om side, ét tryk vælger og går videre. Til sidst viser
// "Færdig" indkøbslisten af valgene. "Ønsk en ret" og "Vil ikke have" ligger bag én knap på samme skærm.
export default function VaelgRetter4424({ client, athleteId, today }) {
  const [uge, setUge] = useState(null)
  const [aaben, setAaben] = useState(false)
  const [trin, setTrin] = useState(0)
  const [faerdig, setFaerdig] = useState(false)
  const [oensker, setOensker] = useState(false)
  const [besked, setBesked] = useState('')
  const [tekst, setTekst] = useState('')
  useEffect(() => {
    let live = true
    setUge(null)
    laesNaesteUge({ client, athleteIds: athleteId ? [athleteId] : [], today })
      .then(svar => { if (live) setUge(svar) }, () => { if (live) setUge(null) })
    return () => { live = false }
  }, [client, athleteId, today])
  if (!uge) return null
  // 4453: de kommende dage med retter at vælge imellem (én dag fra dags-editoren er nok); kun dage med valg vises.
  const dage = kommendeDage(uge.dage.filter(d => d.athleteId === athleteId), uge.alternativer, today)
  const skridt = vaelgSkridt(dage, uge.alternativer, uge.valg)
  if (!skridt.length || !kanVaelge(dage, today)) return null
  const valgt = alleValgt(skridt)
  if (!aaben) {
    // Linjen forsvinder, når alt er valgt; en lille knap lader atleten rette, indtil ugen starter.
    return valgt
      ? h('button', { type: 'button', 'data-kost-vaelg-ret': '', style: { ...control, margin: '12px 0 0' }, onClick: () => { setAaben(true); setFaerdig(true) } }, RET_VALG)
      : h('button', { type: 'button', 'data-kost-vaelg-linje': '', style: { ...primary, display: 'block', width: '100%', margin: '12px 0 0', textAlign: 'left' },
        onClick: () => { setAaben(true); setFaerdig(false); setTrin(Math.max(0, skridt.findIndex(s => s.valgt === null))) } }, vaelgLinje(dage), ' ›')
  }
  const luk = () => { setAaben(false); setOensker(false); setBesked('') }
  const vaelg = async (s, nr) => {
    setBesked('')
    try {
      await gemValg(client, valgRaekker(s, nr, athleteId))
      const nyeValg = medNytValg(uge.valg, s, nr)
      setUge({ ...uge, valg: nyeValg })
      const naeste = naesteTrin(vaelgSkridt(dage, uge.alternativer, nyeValg), trin)
      if (naeste >= 0) setTrin(naeste); else setFaerdig(true)
    } catch { setBesked('Valget kunne ikke gemmes. Prøv igen.') }
  }
  const oensk = async raekke => {
    try { await gemOenske(client, { athlete_id: athleteId, ...raekke }); setBesked('Sendt til din coach.'); setTekst('') }
    catch { setBesked('Ønsket kunne ikke gemmes. Prøv igen.') }
  }
  const s = skridt[Math.min(trin, skridt.length - 1)]
  const top = h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' } },
    h('h2', { style: { margin: 0, fontSize: '1.15rem' } }, faerdig ? 'Færdig: din indkøbsliste' : 'Vælg dine retter'),
    h('button', { type: 'button', style: control, onClick: luk }, 'Luk'))
  const oenskePanel = oensker && h('div', { 'data-kost-oensker': '', style: { marginTop: 12, paddingTop: 12, borderTop: '1px solid #414139' } },
    h('label', { style: { display: 'block' } }, 'Ønsk en ret',
      h('input', { value: tekst, maxLength: 80, placeholder: 'fx laks i ovn', onChange: e => setTekst(e.target.value),
        style: { ...control, cursor: 'text', display: 'block', width: '100%', marginTop: 4 } })),
    h('button', { type: 'button', style: { ...control, marginTop: 8 }, disabled: !tekst.trim(), onClick: () => oensk({ slags: 'tekst', tekst: tekst.trim() }) }, 'Send ønske'),
    !faerdig && h('p', { style: { margin: '12px 0 4px' } }, 'Vil ikke have (tryk på en vare):'),
    !faerdig && h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 6 } },
      ...[...new Set(s.alts.flatMap(a => a.varer.map(v => v.replace(/ \d+ g$/, ''))))].map(vare =>
        h('button', { key: vare, type: 'button', 'data-kost-vil-ikke': vare, style: control, onClick: () => oensk({ slags: 'vil_ikke', varer: [vare] }) }, vare))))
  const oenskeKnap = h('button', { type: 'button', 'data-kost-oensker-knap': '', 'aria-expanded': oensker, style: { ...control, marginTop: 12 },
    onClick: () => setOensker(!oensker) }, oensker ? 'Luk ønsker' : 'Ønsk en ret / Vil ikke have')
  const status = besked && h('p', { role: 'status', style: { margin: '8px 0 0' } }, besked)
  if (faerdig) {
    const liste = indkoebAfVaelg(dage, uge.alternativer, uge.valg)
    const afdelinger = [...new Set(liste.map(v => v.afdeling))]
    return h('section', { 'data-kost-vaelg-faerdig': '', style: card }, top,
      h('p', lille, `${faerdigTekst(dage, liste.length)}.`),
      // 4453 (4446 fund 3): de valgte retter pr. dag står over varelisten, så atleten ser, hvad varerne er til.
      h('div', { 'data-kost-vaelg-retter': '', style: { marginTop: 10 } },
        h('h3', { style: { margin: '0 0 4px', fontSize: '0.95rem' } }, 'Dine retter'),
        h('ul', { style: { margin: 0, paddingLeft: 18 } }, ...valgteRetter(dage, uge.alternativer, uge.valg).map(d => h('li', { key: d.date, style: { marginTop: 4 } },
          h('strong', null, d.dag), ' ', d.retter.map(r => `${r.maaltid}: ${r.navn}`).join(' · '))))),
      ...afdelinger.map(af => h('div', { key: af, style: { marginTop: 10 } },
        h('h3', { style: { margin: '0 0 4px', fontSize: '0.95rem' } }, af),
        h('ul', { style: { margin: 0, paddingLeft: 18 } }, ...liste.filter(v => v.afdeling === af).map(v => h('li', { key: v.name }, `${v.name} ${v.gram} g`))))),
      h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 } },
        h('button', { type: 'button', 'data-kost-vaelg-aendr': '', style: control, onClick: () => { setFaerdig(false); setTrin(0) } }, 'Ret valgene'),
        h('button', { type: 'button', style: primary, onClick: luk }, 'Færdig')),
      oenskeKnap, oenskePanel, status)
  }
  const kolonner = s.alts.length
  const andre = andreDagtyper(skridt, s)
  return h('section', { 'data-kost-vaelg': s.noegle, style: card }, top,
    h('p', { ...lille, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
      h('span', { style: { whiteSpace: 'nowrap' } }, 'Valget gælder'),
      ...s.dageTekst.split(', ').map(d => h('span', { key: d, 'data-kost-dagchip': '', style: { border: '1px solid #414139', borderRadius: 10, padding: '0 8px' } }, d)),
      h('span', { style: { whiteSpace: 'nowrap' } }, `· måltid ${s.nrITypen} af ${s.antalITypen} til disse dage`)),
    h('h3', { style: { margin: '10px 0 8px', fontSize: '1.05rem' } }, s.navn),
    h('div', { style: { display: 'grid', gridTemplateColumns: `repeat(${kolonner}, minmax(0, 1fr))`, gap: 8 } },
      ...s.alts.map(a => h('button', { key: a.nr, type: 'button', 'data-kost-ret': a.nr, 'aria-pressed': s.valgt === a.nr, 'data-valgt': s.valgt === a.nr ? '' : undefined,
        onClick: () => vaelg(s, a.nr),
        style: { ...control, padding: 0, textAlign: 'left', overflow: 'hidden', display: 'flex', flexDirection: 'column',
          border: s.valgt === a.nr ? '3px solid #edeae2' : '1px solid #414139' } },
        h('span', { 'aria-hidden': true, style: { display: 'block', height: 28, background: a.farve, color: '#16160f', fontWeight: 700, padding: '0 8px', lineHeight: '28px' } },
          s.valgt === a.nr ? '✓ Valgt' : ''),
        h('span', { style: { display: 'block', padding: 8 } },
          h('strong', { style: { display: 'block', fontSize: '0.9rem', lineHeight: 1.25 } }, a.navn),
          ...a.varer.map(v => h('span', { key: v, style: { display: 'block', fontSize: '0.78rem', color: '#c9c5b9', marginTop: 3, lineHeight: 1.3 } }, v)),
          h('span', { style: { display: 'block', fontSize: '0.8rem', marginTop: 6, fontWeight: 600 } }, `${a.kcal} kcal · ${a.protein} g protein`))))),
    // Ordre 4441: under retterne står ugens andre dage som tryk, der fører direkte til deres valg; færdige dage står som valgt.
    andre.length > 0 && h('div', { style: { marginTop: 14, paddingTop: 10, borderTop: '1px solid #414139' } },
      h('p', { ...lille, margin: 0 }, 'Ugens andre dage'),
      ...andre.map(a => h('button', { key: a.dagtype, type: 'button', 'data-kost-andre-dage': a.dagtype,
        style: { ...control, display: 'block', marginTop: 8, textAlign: 'left', fontWeight: a.faerdig ? 400 : 600, border: a.faerdig ? control.border : '2px solid #edeae2' },
        onClick: () => { setOensker(false); setTrin(a.trin) } },
        a.faerdig ? `${a.dageTekst.charAt(0).toLocaleUpperCase('da-DK')}${a.dageTekst.slice(1)}: valgt ✓`
          : `Vælg ${a.maaltiderTekst} til ${a.dageTekst} (${a.valgt} af ${a.antal} valgt) ›`))),
    h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 } },
      trin > 0 && h('button', { type: 'button', style: control, onClick: () => setTrin(trin - 1) }, 'Tilbage'),
      alleValgt(skridt) && h('button', { type: 'button', style: control, onClick: () => setFaerdig(true) }, 'Til indkøbslisten')),
    oenskeKnap, oenskePanel, status)
}

