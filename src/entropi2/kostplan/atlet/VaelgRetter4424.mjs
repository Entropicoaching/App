import * as React from 'react'
import { RET_VALG, kommendeDage, vaelgSkridt, alleValgt, kanVaelge, valgRaekker, medNytValg, indkoebAfVaelg,
  laesNaesteUge, gemValg, gemOenske, andreDagtyper, naesteTrin, vaelgLinje, faerdigTekst, valgteRetter, vaelgOverskrift, vaelgOgsaa, valgtBesked, startTrin, dagChip,
  ALLE, KUN, omfangTekster, omfangDage } from './vaelgModel4424.mjs'

const h = React.createElement
const { useEffect, useState } = React
const card = { margin: '16px 0', padding: 16, borderRadius: 12, background: '#24241f', border: '1px solid #414139', color: '#edeae2' }
const control = { minHeight: 44, minWidth: 44, maxWidth: '100%', font: 'inherit', whiteSpace: 'normal', boxSizing: 'border-box',
  background: '#1c1c18', color: '#edeae2', border: '1px solid #414139', borderRadius: 8, padding: '8px 12px', cursor: 'pointer' }
const primary = { ...control, background: '#edeae2', color: '#16160f', border: 0, fontWeight: 600 }
// 4449: lille er en stil (før blev den spredt som props, så teksten aldrig blev lille).
const lille = { margin: '4px 0 0', fontSize: '0.85rem', color: '#c9c5b9' }
// Ordre 4461: formen på "Vælg denne"; knappen til de andre dage bruger den samme.
const vaelgDenne = { padding: '8px 6px', borderRadius: 8, textAlign: 'center', fontWeight: 700, background: '#edeae2', color: '#16160f' }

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
  const [valgtTekst, setValgtTekst] = useState('')
  // Ordre 4470: hvilke dage næste valg gælder; standard er alle dage med retten, så ét tryk er nok.
  const [omfang, setOmfang] = useState(ALLE)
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
        onClick: () => { setAaben(true); setFaerdig(false); setTrin(startTrin(skridt, today)) } }, vaelgLinje(dage), ' ›')
  }
  const luk = () => { setAaben(false); setOensker(false); setBesked(''); setValgtTekst('') }
  const gaaTil = nr => { setOensker(false); setValgtTekst(''); setOmfang(ALLE); setTrin(nr) }
  const vaelg = async (s, nr) => {
    setBesked('')
    try {
      const o = s.dage.length > 1 ? omfang : ALLE
      await gemValg(client, valgRaekker(s, nr, athleteId, o))
      const nyeValg = medNytValg(uge.valg, s, nr, o)
      setUge({ ...uge, valg: nyeValg })
      const nyeSkridt = vaelgSkridt(dage, uge.alternativer, nyeValg)
      const naeste = naesteTrin(nyeSkridt, trin)
      setValgtTekst(valgtBesked(s, nyeSkridt[naeste], omfangDage(s, o), today, s.alts.find(x => x.nr === nr)?.navn))
      setOmfang(ALLE)
      if (naeste >= 0) setTrin(naeste); else setFaerdig(true)
    } catch { setBesked('Valget kunne ikke gemmes. Prøv igen.') }
  }
  const oensk = async raekke => {
    try { await gemOenske(client, { athlete_id: athleteId, ...raekke }); setBesked('Sendt til din coach.'); setTekst('') }
    catch (e) { setBesked(e?.loft ?? 'Ønsket kunne ikke gemmes. Prøv igen.') }
  }
  const s = skridt[Math.min(trin, skridt.length - 1)]
  const top = h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' } },
    h('div', null,
      h('h2', { 'data-kost-vaelg-overskrift': '', style: { margin: 0, fontSize: '1.15rem' } }, faerdig ? 'Færdig: din indkøbsliste' : vaelgOverskrift(s, today)),
      !faerdig && vaelgOgsaa(s, today) && h('p', { 'data-kost-vaelg-ogsaa': '', style: { ...lille, margin: '2px 0 0' } }, vaelgOgsaa(s, today))),
    h('button', { type: 'button', style: { ...control, whiteSpace: 'nowrap', flexShrink: 0 }, onClick: luk }, 'Luk'))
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
      h('p', { style: lille }, faerdigTekst(dage, liste.length)),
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
  // Ordre 4449: dagtypens måltider som trin øverst, det aktuelle fremhævet og flueben ved de valgte; et tryk går til trinnet.
  const trinLinje = h('ol', { 'aria-label': 'Måltider', style: { listStyle: 'none', margin: '10px 0 0', padding: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4 } },
    ...skridt.map((x, i) => [x, i]).filter(([x]) => x.dagtype === s.dagtype).flatMap(([x, i], k) => [
      k > 0 && h('li', { key: `p${i}`, 'aria-hidden': true, style: { color: '#c9c5b9' } }, '·'),
      h('li', { key: i }, h('button', { type: 'button', 'data-kost-trin': x.noegle, 'aria-current': x === s ? 'step' : undefined, onClick: () => gaaTil(i),
        style: { ...control, minHeight: 36, padding: '4px 10px', fontSize: '0.9rem',
          ...(x === s ? { background: '#edeae2', color: '#16160f', border: 0, fontWeight: 700 } : { background: 'transparent', color: x.valgt !== null ? '#edeae2' : '#c9c5b9' }) } },
        `${x.valgt !== null ? '✓ ' : ''}${x.navn}`))]).filter(Boolean))
  return h('section', { 'data-kost-vaelg': s.noegle, style: card }, top, trinLinje,
    h('p', { style: { ...lille, margin: '6px 0 0' } }, 'Tryk på et måltid i linjen ovenfor for at skifte til det. Retterne vælger du nedenfor.'),
    valgtTekst && h('p', { 'data-kost-valgt-besked': '', role: 'status', style: { margin: '10px 0 0', fontWeight: 600, color: '#9fc7a8' } }, valgtTekst),
    h('p', { style: { ...lille, margin: '8px 0 0', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 } },
      h('span', { style: { whiteSpace: 'nowrap' } }, 'Valget gælder'),
      ...omfangDage(s, s.dage.length > 1 ? omfang : ALLE).map(d => h('span', { key: d, 'data-kost-dagchip': '', style: { fontWeight: 600, color: '#edeae2' } }, dagChip(d, today)))),
    // Ordre 4470: går måltidet igen på flere dage, står de to valg tydeligt over retterne; det valgte er lyst som "Vælg denne".
    // Ordre 4482: det valgte har flueben og aria-pressed, så lys ikke skal tolkes.
    s.dage.length > 1 && h('div', { role: 'group', 'aria-label': 'Hvilke dage gælder valget', style: { display: 'grid', gridTemplateColumns: '3fr 2fr', gap: 8, marginTop: 8 } },
      ...[ALLE, KUN].map(o => h('button', { key: o, type: 'button', 'aria-pressed': omfang === o, 'data-kost-omfang': o, onClick: () => setOmfang(o),
        style: { ...control, width: '100%', minHeight: 44, padding: '6px 8px', fontSize: '0.85rem', lineHeight: 1.25, textAlign: 'center',
          ...(omfang === o ? { background: vaelgDenne.background, color: vaelgDenne.color, border: 0, fontWeight: 700 } : {}) } },
        omfang === o ? `✓ ${omfangTekster(s, today)[o]}` : omfangTekster(s, today)[o]))),
    h('div', { style: { display: 'grid', gridTemplateColumns: `repeat(${kolonner}, minmax(0, 1fr))`, gap: 8, marginTop: 10 } },
      ...s.alts.map(a => h('button', { key: a.nr, type: 'button', 'data-kost-ret': a.nr, 'aria-pressed': s.valgt === a.nr, 'data-valgt': s.valgt === a.nr ? '' : undefined,
        onClick: () => vaelg(s, a.nr),
        style: { ...control, padding: 0, textAlign: 'left', overflow: 'hidden', display: 'flex', flexDirection: 'column',
          border: s.valgt === a.nr ? '3px solid #edeae2' : '1px solid #414139' } },
        h('span', { 'aria-hidden': true, style: { display: 'block', height: 28, background: a.farve, color: '#16160f', fontWeight: 700, padding: '0 8px', lineHeight: '28px' } },
          s.valgt === a.nr ? '✓ Valgt' : ''),
        h('span', { style: { display: 'block', padding: 8 } },
          h('strong', { style: { display: 'block', fontSize: '0.9rem', lineHeight: 1.25 } }, a.navn),
          ...a.varer.map(v => h('span', { key: v, style: { display: 'block', fontSize: '0.78rem', color: '#c9c5b9', marginTop: 3, lineHeight: 1.3 } }, v)),
          h('span', { style: { display: 'block', fontSize: '0.8rem', marginTop: 6, fontWeight: 600 } }, `${a.kcal} kcal · ${a.protein} g protein`)),
        // Ordre 4449: hvert kort siger selv, at et tryk vælger det.
        h('span', { 'data-kost-vaelg-denne': '', style: { display: 'block', margin: 'auto 8px 8px', fontSize: '0.9rem',
          ...(s.valgt === a.nr ? { ...vaelgDenne, background: undefined, color: undefined, border: '1px solid #edeae2' } : vaelgDenne) } }, s.valgt === a.nr ? 'Valgt' : 'Vælg denne')))),
    // Ordre 4441: under retterne står ugens andre dage som tryk, der fører direkte til deres valg; færdige dage står som valgt.
    andre.length > 0 && h('div', { style: { marginTop: 14, paddingTop: 10, borderTop: '1px solid #414139' } },
      h('p', { style: { ...lille, margin: 0 } }, 'Ugens andre dage'),
      ...andre.map(a => h('button', { key: a.dagtype, type: 'button', 'data-kost-andre-dage': a.dagtype,
        // Ordre 4456: en dagtype med valg tilbage får samme lyse knapstil som "Vælg denne"; en færdig står dæmpet.
        // Ordre 4461: og samme form (fuld bredde, centreret, samme fyld og hjørner), så den ikke læses som tekst.
        style: { ...control, display: 'block', width: '100%', marginTop: 8, padding: vaelgDenne.padding, borderRadius: vaelgDenne.borderRadius, textAlign: 'center',
          ...(a.faerdig ? { fontWeight: 400 } : { background: vaelgDenne.background, color: vaelgDenne.color, border: 0, fontWeight: vaelgDenne.fontWeight }) },
        onClick: () => gaaTil(a.trin) },
        // Ordre 4465: "Skift til tir, tor, lør" starter med et verbum. Ordre 4449: uden pil, så knappen ikke ligner "tilbage".
        a.faerdig ? `${a.dageTekst.charAt(0).toLocaleUpperCase('da-DK')}${a.dageTekst.slice(1)}: valgt ✓`
          : `Skift til ${a.dageTekst} (${a.valgt} af ${a.antal} valgt)`))),
    h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 } },
      trin > 0 && h('button', { type: 'button', style: control, onClick: () => gaaTil(trin - 1) }, 'Tilbage'),
      alleValgt(skridt) && h('button', { type: 'button', style: control, onClick: () => setFaerdig(true) }, 'Til indkøbslisten')),
    oenskeKnap, oenskePanel, status)
}

