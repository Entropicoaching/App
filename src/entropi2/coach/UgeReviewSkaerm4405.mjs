// Ordre 4405 (Marc 18. dec.: "Ugentlig review ét sted"): coachens ugereview, én atlet på én skærm. Forsiden har én
// linje "Klar til review (N)" øverst; tryk åbner listen, og hver række har atlet, uge og ét tegn på det vigtigste
// (smerte, misset pas, vægt over klassen). Skærmen for én atlet står i fast rækkefølge: check-in (atletens ord
// først), træning, vægt og kost (kun når der er kost). Hver sektion har højst 4 linjer, resten bag "Detaljer", og
// ingen oplysning står to gange (Marc 15. dec.). Nederst "Markér som set" og "Næste atlet" (knap eller swipe), så
// alle atleter kan tages i træk. Data og set kommer fra 4404's læser (laesUgeReview, coach_signal_actions).
import { createElement as h, Fragment, useEffect, useRef, useState } from 'react'
import { addCalendarDays } from '../../calendarDate.js'
import { planKg } from '../../planKg.mjs'
import { gemUgeReviewSet, ugeMandag, MANGLER } from './ugeReview.mjs'
import { useUgeReview } from './UgeReview4404.mjs'
import { SMERTE_GRAENSE } from './checkinSignal.mjs'
import { saetNaesteKontekst, tagFortsaet, useNaesteVersion } from './ugeReviewNaeste4406.mjs'

export const SEKTION_LINJER = 4
export const SEKTIONER = Object.freeze(['checkin', 'traening', 'vaegt', 'kost'])
const TITEL = { checkin: 'Check-in', traening: 'Træning', vaegt: 'Vægt', kost: 'Kost' }
const tal = x => typeof x === 'number' && Number.isFinite(x) ? x : null
const v = x => tal(x) === null ? 'mangler' : planKg(x)
const fortegn = n => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${planKg(Math.abs(n))}`
const pil = n => n > 0 ? '↑' : n < 0 ? '↓' : '→'
export const reviewNoegle = r => `${r.athleteId}-${r.uge.fra}`

// Ordre 4412 (Marc 18. dec.: "Ugentlig review ét sted"): en smertemelding står ét sted på forsiden. checkinOvenfor er
// { [atlet]: { uge } } for de check-ins, "Kræver dig i dag" viser. Står ugens check-in der, viser reviewet kun en
// henvisning; har atleten intet check-in der (kvitteret eller fjernet), er smerten heller ikke et tegn her. Et check-in
// for en anden uge rører ikke reviewets uge. Uden checkinOvenfor (andre visninger og ældre prøver) er alt som før.
export const SMERTE_HENVISNING = 'se Kræver dig i dag'
const harSmerte = r => r?.checkin?.status === 'indsendt' && tal(r.checkin.smerte) !== null && r.checkin.smerte >= SMERTE_GRAENSE
export const checkinOvenforFor = (r, checkinOvenfor) => Boolean(r && checkinOvenfor?.[r.athleteId]) && checkinOvenfor[r.athleteId].uge === r.uge?.fra
const smerteSomTegn = (r, checkinOvenfor) => !checkinOvenfor || (Boolean(checkinOvenfor[r.athleteId]) && !checkinOvenforFor(r, checkinOvenfor))
export function smerteHenvisning(liste, checkinOvenfor) {
  const n = (Array.isArray(liste) ? liste : []).filter(r => harSmerte(r) && checkinOvenforFor(r, checkinOvenfor)).length
  return n ? `${n} ${n === 1 ? 'smertemelding' : 'smertemeldinger'}, ${SMERTE_HENVISNING}` : null
}

// Ét tegn pr. række, vigtigste først: smerte 5 eller mere, misset pas i en afsluttet uge, ugesnit over vægtklassen.
export function vigtigsteTegn(r, weightClass = null, checkinOvenfor = null) {
  if (!r) return null
  const smerte = tal(r.checkin?.smerte)
  if (harSmerte(r) && smerteSomTegn(r, checkinOvenfor)) return { art: 'smerte', tekst: `smerte ${planKg(smerte)}/10` }
  const p = r.pas
  if (r.afsluttet && p && tal(p.planlagt) !== null && p.gennemfoert < p.planlagt) {
    return { art: 'misset', tekst: `${p.planlagt - p.gennemfoert} pas misset` }
  }
  const klasse = tal(Number(weightClass)) > 0 ? Number(weightClass) : null
  if (klasse !== null && r.vaegt?.status === 'ok' && r.vaegt.snit > klasse) return { art: 'vaegt', tekst: `vægt ${planKg(Math.round((r.vaegt.snit - klasse) * 10) / 10)} kg over klassen` }
  if (r.checkin?.status !== 'indsendt') return { art: 'ingen-checkin', tekst: 'ingen check-in' }
  if (harSmerte(r) && checkinOvenforFor(r, checkinOvenfor)) return { art: 'smerte-ovenfor', tekst: SMERTE_HENVISNING }
  return { art: 'roligt', tekst: 'intet at bemærke' }
}

const topLinje = l => `${l.label} ${planKg(l.denne.kg)} kg × ${l.denne.reps}${l.aendringKg !== null ? ` ${pil(l.aendringKg)} ${fortegn(l.aendringKg)} kg` : ' · ny i ugen'}`
const topDetalje = l => `${l.label}: ${l.denne.rpe != null ? `RPE ${planKg(l.denne.rpe)} · ` : ''}e1RM ${l.denne.e1rm} kg${l.aendringE1rm !== null ? ` (${fortegn(l.aendringE1rm)} kg)` : ''}`
  + (l.sidste !== MANGLER ? ` · sidste uge ${planKg(l.sidste.kg)} kg × ${l.sidste.reps}` : '')

// Sektionerne i fast rækkefølge, hver med højst 4 linjer og detaljer bag tryk. Kost kun når der er kost.
export function skaermSektioner(r, weightClass = null, checkinOvenfor = null) {
  if (!r) return []
  const ud = []
  const c = r.checkin
  if (c?.status === 'indsendt') {
    const linjer = []
    if (c.kommentar) linjer.push(`"${c.kommentar}"`)
    // Ordre 4412: smerten står i "Kræver dig i dag" eller er kvitteret der; skærmen gentager ikke tallet.
    const smerte = tal(c.smerte) === null ? 'smerte mangler' : !harSmerte(r) || smerteSomTegn(r, checkinOvenfor) ? `smerte ${planKg(c.smerte)}/10`
      : checkinOvenforFor(r, checkinOvenfor) ? `smerte, ${SMERTE_HENVISNING}` : 'smerte kvitteret'
    linjer.push(`Søvn ${v(c.soevn)} t · energi ${v(c.energi)} · stress ${v(c.stress)} · ${smerte}`)
    ud.push({ key: 'checkin', linjer, detaljer: [] })
  } else ud.push({ key: 'checkin', linjer: ['Ingen check-in for ugen.'], detaljer: [] })

  const tr = { key: 'traening', linjer: [r.pas ? r.pas.tekst : 'Træning mangler.'], detaljer: [] }
  if (r.topSets === null) tr.linjer.push('Top sets mangler.')
  else if (!r.topSets.length) { if (r.pas) tr.linjer.push('Intet tungt sæt i hovedløft.') }
  else {
    const plads = SEKTION_LINJER - tr.linjer.length
    r.topSets.slice(0, plads).forEach(l => tr.linjer.push(topLinje(l)))
    r.topSets.slice(plads).forEach(l => tr.detaljer.push(topLinje(l)))
    r.topSets.forEach(l => tr.detaljer.push(topDetalje(l)))
  }
  ud.push(tr)

  const vg = { key: 'vaegt', linjer: [], detaljer: [] }
  if (!r.vaegt) vg.linjer.push('Vægt mangler.')
  else if (r.vaegt.status !== 'ok') vg.linjer.push(`For få vejninger (${r.vaegt.vejninger} af 3).`)
  else {
    vg.linjer.push(`Snit ${planKg(r.vaegt.snit)} kg · ${tal(r.vaegt.aendring) !== null ? `${fortegn(r.vaegt.aendring)} kg mod ugen før` : r.vaegt.tekst}`)
    const klasse = tal(Number(weightClass)) > 0 ? Number(weightClass) : null
    if (klasse !== null) {
      const diff = Math.round((r.vaegt.snit - klasse) * 10) / 10
      vg.linjer.push(`Klasse ${planKg(klasse)} kg · ${diff === 0 ? 'på grænsen' : `${planKg(Math.abs(diff))} kg ${diff > 0 ? 'over' : 'under'}`}`)
    }
    vg.detaljer.push(`${r.vaegt.vejninger} vejninger i ugen`)
  }
  ud.push(vg)

  const k = r.kost
  if (k && k.dageLogget > 0) {
    const kost = { key: 'kost', linjer: [`${k.dageLogget} af 7 dage logget`], detaljer: [] }
    const mod = (snit, maal, enhed) => tal(maal) === null ? `${v(snit)} ${enhed}` : `${v(snit)} af ${planKg(maal)} ${enhed}`
    const intetMaal = tal(k.kcalMaal) === null && tal(k.proteinMaal) === null
    kost.linjer.push(`${mod(k.kcalSnit, k.kcalMaal, 'kcal')} · ${mod(k.proteinSnit, k.proteinMaal, 'g protein')}${intetMaal ? ' · intet mål' : ''}`)
    if (k.maalKilde === 'profil') kost.detaljer.push('Mål fra profil')
    else if (k.maalKilde === 'kostplan') kost.detaljer.push('Mål fra kostplanen')
    ud.push(kost)
  }
  return ud.map(s => ({ ...s, titel: TITEL[s.key], linjer: s.linjer.slice(0, SEKTION_LINJER) }))
}

// Navigation på skærmen. tilstand: { aaben, aktuel (nøgle eller null), skjult (nøgler markeret som set) }.
export function synlige(klar, skjult = []) {
  return (Array.isArray(klar) ? klar : []).filter(r => r && !skjult.includes(reviewNoegle(r)))
}
// Næste række efter den aktuelle i listen; rundt til starten. Er den aktuelle væk, den der nu står på dens plads.
export function naesteNoegle(klar, aktuel, skjult = [], alle = klar) {
  const liste = synlige(klar, skjult)
  if (!liste.length) return null
  const noegler = (Array.isArray(alle) ? alle : []).filter(Boolean).map(reviewNoegle)
  const i = noegler.indexOf(aktuel)
  if (i < 0) return reviewNoegle(liste[0])
  for (let k = 1; k <= noegler.length; k++) {
    const kandidat = noegler[(i + k) % noegler.length]
    if (kandidat !== aktuel && liste.some(r => reviewNoegle(r) === kandidat)) return kandidat
  }
  return null
}
export function reviewHandling(t, handling, klar) {
  const skjult = t.skjult ?? []
  switch (handling.type) {
    case 'aabn-liste': return { ...t, aaben: !t.aaben, aktuel: null }
    case 'vaelg': return { ...t, aaben: true, aktuel: handling.noegle }
    case 'tilbage': return { ...t, aktuel: null }
    case 'naeste': return { ...t, aktuel: naesteNoegle(klar, t.aktuel, skjult) }
    case 'set': {
      const ny = [...skjult, handling.noegle]
      return { ...t, skjult: ny, aktuel: naesteNoegle(klar, handling.noegle, ny) }
    }
    default: return t
  }
}

const sektionStil = { borderTop: '1px solid #414139', paddingBlock: 10 }
const linjeStil = { margin: '4px 0', overflowWrap: 'anywhere' }

export function UgeReviewEnAtlet({ r, navn, ugeTekst, nr, ialt, weightClass, button, onSet, onNaeste, onTilbage, onJuster, gemmer, checkinOvenfor = null }) {
  const sektioner = skaermSektioner(r, weightClass, checkinOvenfor)
  const start = useRef(null)
  const swipe = {
    onTouchStart: e => { const t = e.touches?.[0]; start.current = t ? { x: t.clientX, y: t.clientY } : null },
    onTouchEnd: e => {
      const t = e.changedTouches?.[0], s = start.current
      start.current = null
      if (t && s && s.x - t.clientX > 60 && Math.abs(t.clientY - s.y) < 40 && ialt > 1) onNaeste()
    },
  }
  const knap = { ...button, minHeight: 44, paddingBlock: 8 }
  return h('div', { 'data-ugereview-skaerm': reviewNoegle(r), 'data-ugereview-atlet': r.athleteId, style: { textAlign: 'left', maxWidth: 640 }, ...swipe },
    h('button', { type: 'button', 'data-ugereview-tilbage': true, style: { ...knap, marginBottom: 8 }, onClick: onTilbage }, `← Alle (${ialt})`),
    h('h3', { style: { fontSize: 20, margin: '8px 0 2px', overflowWrap: 'anywhere' } }, navn),
    h('p', { style: { margin: '0 0 8px', color: '#b9b4a8' } }, `${ugeTekst} · ${nr} af ${ialt}`),
    ...sektioner.map(s => h('section', { key: s.key, 'aria-label': s.titel, 'data-ugereview-sektion': s.key, style: sektionStil },
      h('h4', { style: { margin: '0 0 4px', fontSize: 16, color: '#d8b16b' } }, s.titel),
      ...s.linjer.map((l, i) => h('p', { key: i, 'data-ugereview-linje': s.key, style: linjeStil }, l)),
      s.detaljer.length > 0 && h('details', { 'data-ugereview-detaljer': s.key },
        h('summary', { style: { cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center', color: '#b9b4a8' } }, 'Detaljer'),
        ...s.detaljer.map((l, i) => h('p', { key: i, style: { ...linjeStil, color: '#d9d4c8' } }, l))))),
    h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12, borderTop: '1px solid #414139', paddingTop: 12 } },
      h('button', { type: 'button', 'data-ugereview-set': reviewNoegle(r), disabled: gemmer, style: { ...knap, flex: '1 1 140px' },
        'aria-label': `Markér ${ugeTekst} som set for ${navn}`, onClick: onSet }, 'Markér som set'),
      ialt > 1 && h('button', { type: 'button', 'data-ugereview-naeste': true, style: { ...knap, flex: '1 1 140px' }, onClick: onNaeste }, 'Næste atlet →')),
    // Ordre 4406: nederst åbner "Justér næste uge" atletens næste uge i Program-fanen med reviewet øverst.
    typeof onJuster === 'function' && h('button', { type: 'button', 'data-ugereview-juster': reviewNoegle(r), style: { ...knap, width: '100%', marginTop: 8, fontWeight: 600 },
      'aria-label': `Justér næste uge for ${navn}`, onClick: onJuster }, 'Justér næste uge →'))
}

export function UgeReviewForside({ client, coachId, athletes, today, button, openProfile, checkinOvenfor = null, onCheckinSet }) {
  const ids = Array.isArray(athletes) ? athletes.map(a => a?.id).filter(Boolean) : []
  const { klar, set, igen } = useUgeReview({ enabled: true, client, coachId, athleteIds: ids, today })
  const [t, setT] = useState({ aaben: false, aktuel: null, skjult: [] })
  const [gemmer, setGemmer] = useState(false)
  const [fejl, setFejl] = useState(null)
  // Ordre 4406: efter send fra Program-fanen er reviewet set, og forsiden fortsætter ved næste atlet.
  const version = useNaesteVersion()
  useEffect(() => {
    const f = tagFortsaet()
    if (f) { setT(f); igen() }
  }, [version])
  const liste = synlige(klar, t.skjult)
  if (!Array.isArray(klar) || (!liste.length && !t.aaben)) return null
  const atlet = id => athletes.find(a => a?.id === id)
  const navn = id => atlet(id)?.name ?? 'Atlet'
  const denneUge = ugeMandag(today)
  const ugeTekst = r => r.uge.fra === denneUge ? 'denne uge' : r.uge.fra === addCalendarDays(denneUge, -7) ? 'sidste uge' : `uge fra ${r.uge.fra}`
  const gaa = handling => setT(nu => reviewHandling(nu, handling, klar))
  const aktuel = t.aktuel ? liste.find(r => reviewNoegle(r) === t.aktuel) : null
  const markér = async r => {
    setGemmer(true); setFejl(null)
    const ok = await gemUgeReviewSet(client, coachId, r.athleteId, r.uge.fra, set[r.athleteId] ?? [])
    setGemmer(false)
    if (!ok) { setFejl('Kunne ikke gemme. Prøv igen.'); return }
    // Ordre 4412: står ugens check-in i "Kræver dig i dag", er det set med reviewet og forsvinder også der.
    if (checkinOvenforFor(r, checkinOvenfor) && typeof onCheckinSet === 'function') onCheckinSet(r.athleteId)
    gaa({ type: 'set', noegle: reviewNoegle(r) })
    igen()
  }
  // Ordre 4412: smerten står i "Kræver dig i dag"; listen har kun henvisningen.
  const henvisning = smerteHenvisning(liste, checkinOvenfor)
  const linjeKnap = { ...button, minHeight: 44, paddingBlock: 8, width: '100%', textAlign: 'left', display: 'flex', alignItems: 'center', gap: 8 }
  return h('section', { 'aria-label': 'Klar til review', 'data-ugereview': liste.length, style: { margin: '8px 0 16px', textAlign: 'left' } },
    h('button', { type: 'button', 'data-ugereview-linje-top': true, 'aria-expanded': t.aaben, style: { ...linjeKnap, fontWeight: 600 },
      onClick: () => gaa({ type: 'aabn-liste' }) }, h('span', { 'aria-hidden': true, style: { color: '#d8b16b' } }, t.aaben ? '▾' : '▸'), `Klar til review (${liste.length})`),
    fejl && h('p', { role: 'alert', style: { color: '#e8a0a0', margin: '4px 0' } }, fejl),
    t.aaben && (aktuel
      ? h(UgeReviewEnAtlet, { r: aktuel, navn: navn(aktuel.athleteId), ugeTekst: ugeTekst(aktuel), nr: liste.indexOf(aktuel) + 1, ialt: liste.length,
        weightClass: atlet(aktuel.athleteId)?.weight_class ?? null, button, gemmer, checkinOvenfor,
        onJuster: typeof openProfile === 'function' && atlet(aktuel.athleteId) ? () => {
          const k = reviewNoegle(aktuel)
          saetNaesteKontekst({ client, coachId, r: aktuel, tidligere: set[aktuel.athleteId] ?? [], skjult: t.skjult, naeste: naesteNoegle(klar, k, [...t.skjult, k]) })
          openProfile(atlet(aktuel.athleteId), 'program', 'list')
        } : undefined,
        onSet: () => markér(aktuel), onNaeste: () => gaa({ type: 'naeste' }), onTilbage: () => gaa({ type: 'tilbage' }) })
      : liste.length ? h(Fragment, null, henvisning && h('p', { 'data-ugereview-smerte-henvisning': true, style: { margin: '8px 0 0', color: '#e8b36b' } }, henvisning),
        h('ul', { style: { listStyle: 'none', padding: 0, margin: '8px 0 0' } }, ...liste.map(r => {
        const tegn = vigtigsteTegn(r, atlet(r.athleteId)?.weight_class ?? null, checkinOvenfor)
        return h('li', { key: reviewNoegle(r), 'data-ugereview-raekke': r.athleteId, 'data-ugereview-uge': r.uge.fra, 'data-ugereview-tegn': tegn?.art, style: { marginBottom: 6 } },
          h('button', { type: 'button', style: { ...linjeKnap, flexWrap: 'wrap' }, onClick: () => gaa({ type: 'vaelg', noegle: reviewNoegle(r) }) },
            h('strong', { style: { overflowWrap: 'anywhere' } }, navn(r.athleteId)), h('span', null, `· ${ugeTekst(r)} ·`),
            h('span', { style: { color: tegn && ['smerte', 'misset', 'vaegt'].includes(tegn.art) ? '#e8b36b' : '#b9b4a8' } }, tegn?.tekst ?? '')))
      }))) : h('p', { 'data-ugereview-tom': true, style: { margin: '8px 0' } }, 'Alle er set. Godt gået.')))
}
