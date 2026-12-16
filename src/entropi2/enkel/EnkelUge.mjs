// Ordre 3190 (Marc 7. dec.: "hvor man kun ser sit program i overview og så antager den bare man har løftet de vægte der stod").
// Enkel visning på Hjem og Program: ugens pas som en ren liste, og under hvert pas én stor knap "Pas lavet".
// Ét tryk gemmer alle manglende sæt med planens tal gennem den almindelige sætskriver (gem); "Fortryd" i 10 s.
// "Ret" åbner det almindelige pas. Ingen sætlogning, timer, RPE-felter eller ekstra kort her.
import { createElement as h, Fragment, useEffect, useRef, useState } from 'react'
import { senesteBeskedLinjer } from './senesteBesked.mjs'
import { homeStyles as s } from '../home/homeStyles.mjs'
import { fremhaevning, kortData, lavPasLavet, pasDag, pasStatus, pasTitel, pauseLinje, planKg, planLinje, planlagteSaet } from './enkelPas.mjs'
import { ikkeLavetSaet, gemEllerSpring } from './ikkeLavet.mjs'
import { useVurdering, VurderingLinje } from './enkelVurdering.mjs'
import { fremgangsKort, topSetLinje, topSetUger } from './enkelTopFremgang.mjs'
import { ugeLinje as topUgeLinje, ugeTekst } from '../session/fremgang/topSetFremgang.mjs'

export const FORTRYD_SEKUNDER = 10
export const SAET_SEKUNDER = 3
const tekstEllerNul = v => typeof v === 'string' && v.trim() ? v.trim() : null
// Ordre 4286: kg som atleten skriver dem (komma eller punktum); kun et positivt tal tæller.
export const kgTal = v => { const n = Number(String(v ?? '').trim().replace(',', '.')); return String(v ?? '').trim() && Number.isFinite(n) && n > 0 ? n : null }
const kommaTal = v => v == null || v === '' ? '' : String(v).replace('.', ',')

// Ordre 4179: coachens opvarmning (session.opvarmning fra 4162-hjælperen) som én blok øverst i passet, navne uden
// "Opvarmning:". Den er kun til at læse; "Pas lavet" og tællingerne bruger kun session.exercises.
// Ordre 4202: blokken er foldet sammen som standard, én linje "Opvarmning · 3 øvelser"; ét tryk folder den ud.
function opvarmningBlok(session) {
  const liste = Array.isArray(session?.opvarmning) ? session.opvarmning : []
  if (liste.length === 0) return null
  const navn = globalThis.__entropiOpvarmning4168?.warmupName
  return h('details', { 'data-enkel-opvarmning': '', style: { margin: '0 0 12px', padding: '0 12px', border: '1px solid #2c2c26', borderRadius: 10 } },
    h('summary', { 'data-enkel-opvarmning-linje': '', style: { ...s.eyebrow, margin: 0, padding: '12px 0', minHeight: 20, cursor: 'pointer' } },
      `Opvarmning · ${liste.length} ${liste.length === 1 ? 'øvelse' : 'øvelser'}`),
    h('ul', { style: { listStyle: 'none', padding: 0, margin: '0 0 8px' } }, ...liste.map((ex, i) =>
      h('li', { key: ex.id ?? i, style: { ...s.text, padding: '2px 0' } },
        typeof navn === 'function' ? navn(ex.name) : ex.name || 'Opvarmning',
        ex.sets ? ` · ${ex.sets} sæt${ex.reps ? ` × ${ex.reps}` : ''}` : ''))))
}

// Ordre 4286 (Marc 15. dec.: "for meget i toppen så man skal scrolle ned for at trykke godkendt"): ugenoten og
// blokbeskrivelsen er foldet sammen til én linje som opvarmningen (4202); ét tryk viser begge i fuld længde.
// Linjen er selve ugenoten (eller beskrivelsen, hvis der ikke er en note), så teksten kun står én gang.
function coachTekst(week, aaben, skift) {
  const note = tekstEllerNul(week?.coach_note), beskrivelse = tekstEllerNul(week?.block_description)
  if (!note && !beskrivelse) return null
  const linje = aaben ? { flex: 1, minWidth: 0 } : { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
  const fraCoach = indhold => h('span', { 'data-enkel-fra-coach': '', style: linje },
    aaben && h('span', { style: { ...s.eyebrow, display: 'block', margin: '0 0 4px' } }, 'Fra din coach'), indhold)
  return h('details', { 'data-enkel-coach-tekst': '', open: aaben, onToggle: e => skift(e.currentTarget.open), style: { margin: '0 0 12px' } },
    h('summary', { 'data-enkel-coach-linje': '', style: { ...s.text, display: 'flex', alignItems: aaben ? 'flex-start' : 'center', gap: 8, margin: 0, minHeight: 44, cursor: 'pointer', listStyle: 'none' } },
      note ? h('span', { 'data-enkel-ugenote': '', style: linje }, note) : fraCoach(beskrivelse),
      h('span', { style: { flex: 'none', fontSize: 13, color: GULD } }, aaben ? 'mindre' : 'mere')),
    note && beskrivelse && h('div', { 'data-enkel-fra-coach': '', style: { marginTop: 8 } },
      h('p', { style: { ...s.eyebrow, margin: '0 0 4px' } }, 'Fra din coach'),
      h('p', { style: s.text }, beskrivelse)))
}

const GULD = '#d9993f'
const felt = { display: 'inline-flex', flexDirection: 'column', alignItems: 'center', minWidth: 44, padding: '4px 8px', border: '1px solid #414139', borderRadius: 8 }
const feltTal = { fontSize: 22, fontWeight: 700, lineHeight: 1.1, color: '#edeae2' }
const feltOrd = { fontSize: 11, lineHeight: 1.2, color: '#8f8b80' }
const boksStil = tilstand => ({ width: 44, height: 44, borderRadius: 8, fontSize: 20, fontWeight: 700, lineHeight: 1, padding: 0, cursor: 'pointer', fontFamily: 'inherit',
  border: `2px solid ${tilstand === 'lavet' ? '#6cba6c' : tilstand === 'venter' ? GULD : tilstand === 'fejl' ? '#e0795f' : '#57574d'}`,
  background: tilstand === 'lavet' ? 'rgba(108,186,108,0.18)' : 'transparent', color: tilstand === 'lavet' ? '#6cba6c' : tilstand === 'venter' ? GULD : '#8f8b80' })

// Ordre 4202: én øvelse som kort. Navn stort, kg som det største tal, sæt × gentagelser som felter, RPE som mærke med
// forklaring ved tryk, pause som lille ur. planLinje står stadig som skjult tekst til skærmlæsere.
// Ordre 4300: én kort linje med seneste top set og ændringen siden ugen før; ét tryk folder ugerne ud (nyeste først).
function fremgangFold(ex, uger, aaben, skift) {
  const linje = topSetLinje(uger)
  if (!linje) return null
  // Ugerne rulles frem over den faste "Pas lavet"-række (4269), når de foldes ud.
  const vis = el => { try { el.lastElementChild?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }) } catch { /* uden rulning står ugerne bare */ } }
  return h('details', { 'data-enkel-fremgang-top': ex.id, open: aaben, style: { marginTop: 8 },
    onToggle: e => { const el = e.currentTarget; skift(el.open); if (el.open && !aaben) vis(el) } },
    h('summary', { style: { display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, fontSize: 14, color: '#b8b4a8', cursor: 'pointer', listStyle: 'none' } },
      h('span', { style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, linje),
      h('span', { 'aria-hidden': 'true', style: { flex: 'none', fontSize: 16, color: GULD } }, aaben ? '▴' : '▾')),
    h('ul', { style: { listStyle: 'none', padding: 0, margin: '0 0 4px', scrollMarginBottom: 'calc(160px + env(safe-area-inset-bottom, 0px))' } }, ...uger.map(u =>
      h('li', { key: u.uge, 'data-enkel-fremgang-uge': u.uge, style: { ...s.text, fontSize: 14, padding: '2px 0' } }, `${ugeTekst(u.uge)}: ${topUgeLinje(u)}`))))
}

function oevelseKort({ ex, data, fremhaev, linje, rpeAaben, skiftRpe, bokse, fremgang }) {
  const rpe = data.intensitet
  return h('li', { key: ex.id, 'data-enkel-kort': ex.id, 'data-enkel-fremhaevet': fremhaev || undefined,
    style: { position: 'relative', padding: '12px 0', borderBottom: '1px solid #2c2c26', ...(fremhaev ? { borderLeft: `3px solid ${GULD}`, paddingLeft: 10, marginLeft: -13 } : null) } },
    h('span', { style: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }, 'data-enkel-plan-tekst': '' },
      `${data.navn}: ${linje}. ${pauseLinje(ex)}`),
    h('div', { 'aria-hidden': 'true' },
      fremhaev && h('p', { 'data-enkel-top': '', style: { ...s.eyebrow, margin: '0 0 2px', color: GULD } }, fremhaev),
      h('div', { style: { fontSize: 20, fontWeight: 700, lineHeight: 1.25, color: '#edeae2' } }, data.navn),
      h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 6 } },
        data.kg != null ? h('div', { 'data-enkel-kg': '', style: { fontSize: 34, fontWeight: 800, lineHeight: 1, color: fremhaev ? GULD : '#edeae2' } },
          data.kg, h('span', { style: { fontSize: 16, fontWeight: 600, marginLeft: 4, color: '#b8b4a8' } }, 'kg'))
          : h('div', { 'data-enkel-kg': '', style: { fontSize: 16, color: '#b8b4a8' } }, 'Vælg selv vægt',
            data.sidst != null && h('div', { style: { fontSize: 13 } }, `Sidst ${data.sidst} kg`)),
        (data.saet != null || data.reps) && h('div', { 'data-enkel-maengde': '', style: { display: 'flex', alignItems: 'center', gap: 6 } },
          data.saet != null && h('span', { style: felt }, h('span', { style: feltTal }, data.saet), h('span', { style: feltOrd }, 'sæt')),
          data.saet != null && data.reps && h('span', { style: { fontSize: 18, color: '#8f8b80' } }, '×'),
          data.reps && h('span', { style: felt }, h('span', { style: feltTal }, data.reps), h('span', { style: feltOrd }, 'gentagelser'))))),
    h('div', { style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 8 } },
      rpe && (rpe.forklaring
        ? h('button', { type: 'button', 'data-enkel-rpe': '', 'aria-expanded': rpeAaben ? 'true' : 'false', onClick: skiftRpe,
          style: { minHeight: 32, padding: '2px 10px', borderRadius: 999, border: `1px solid ${GULD}`, background: 'transparent', color: GULD, fontSize: 13, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer' } },
          rpe.maerke, ' ⓘ')
        : h('span', { 'data-enkel-rpe': '', style: { padding: '2px 10px', borderRadius: 999, border: '1px solid #414139', color: '#b8b4a8', fontSize: 13 } }, rpe.maerke)),
      h('span', { 'data-enkel-pause': '', style: { fontSize: 13, color: '#8f8b80' } }, h('span', { 'aria-hidden': 'true' }, '⏱ '), data.pause)),
    rpe?.forklaring && rpeAaben && h('p', { 'data-enkel-rpe-forklaring': '', style: { ...s.text, fontSize: 14, margin: '6px 0 0' } }, `${rpe.maerke}: ${rpe.forklaring}.`),
    bokse,
    fremgang,
    ex.note && h('div', { 'data-enkel-note': '', style: { ...s.text, fontSize: 14, fontStyle: 'italic', marginTop: 6 } }, ex.note))
}

// Ordre 4269 (Marc 15. dec.: "for meget i toppen så man skal scrolle ned for at trykke godkendt"): "Pas lavet" og
// Fortryd står fast nederst over fanebjælken, så længe passet er på skærmen; ellers står de i bunden af kortet som før.
// Den faste række skal være direkte barn af passets kort (derfor Fragment), ellers kan sticky ikke flytte den.
export const FAST_BUND = { position: 'sticky', bottom: 'calc(64px + env(safe-area-inset-bottom, 0px))', zIndex: 1,
  background: '#1c1c18', margin: '0 -8px', padding: '0 8px 8px', borderRadius: 8 }
// Ordre 4269 (Marc 15. dec.: "klikke en helt øvelse af på en gang"): ét tryk krydser alle øvelsens tomme sæt af.
const alleKnap = { minHeight: 44, padding: '0 14px', borderRadius: 8, border: `1px solid ${GULD}`, background: 'transparent', color: GULD,
  fontSize: 15, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer' }
const ALLE_I_RAEKKE = { flex: '0 1 auto', minWidth: 44, fontSize: 14, lineHeight: 1.1, whiteSpace: 'normal' }

const INGEN = new Set()
const FORKLARING_NOEGLE = 'entropi-enkel-pas-forklaring-4202'
const lager = props => { try { return props.forklaringLager ?? globalThis.localStorage ?? null } catch { return null } }
const harSetForklaring = props => { try { return lager(props)?.getItem?.(FORKLARING_NOEGLE) === '1' } catch { return false } }

export default function EnkelUge(props) {
  const latest = useRef(props); latest.current = props
  const [, setTick] = useState(0)
  const [bekraeft, setBekraeft] = useState(null)
  // Ordre 3327: efter "Pas lavet" kan passet få 1 til 5 og en note med værtens skriver (props.vurder).
  const vurdering = useVurdering(props.vurder)
  const ctl = useRef(null)
  const ikkeRef = useRef(new Set())
  // Ordre 4231: sæt (`pas|øvelse|nr`), som loggen har vist. Forsvinder et af dem igen (slettet via Ret), følger krydset med.
  const sensILog = useRef(new Set())
  if (!ctl.current) ctl.current = lavPasLavet({ gem: saet => gemEllerSpring(latest.current.gem, latest.current.skipSet)(saet),
    ventetid: props.ventetid ?? FORTRYD_SEKUNDER * 1000, timers: props.timers ?? globalThis,
    onChange: () => setTick(n => n + 1) })
  // Ordre 4202: hvert sæt kan krydses af med ét tryk. Samme skriver og samme tal som "Pas lavet", kortere fortrydtid;
  // et nyt tryk på en ventende boks fortryder.
  const saetCtl = useRef(null)
  if (!saetCtl.current) saetCtl.current = lavPasLavet({ gem: saet => gemEllerSpring(latest.current.gem, latest.current.skipSet)(saet),
    ventetid: props.saetVentetid ?? SAET_SEKUNDER * 1000, timers: props.timers ?? globalThis, onChange: () => setTick(n => n + 1) })
  const [rpeAaben, setRpeAaben] = useState(INGEN)
  // Ordre 4286: kg skrevet i top settets felt, pr. `pas|øvelse`.
  const [topKg, setTopKg] = useState({})
  const [coachAaben, setCoachAaben] = useState(false)
  const [fremgangAaben, setFremgangAaben] = useState(INGEN)
  // Ordre 4202: forklaringen under "Pas lavet" står kun første gang; bagefter bag et lille i.
  const [forklaringSet] = useState(harSetForklaring(props))
  const [visForklaring, setVisForklaring] = useState(false)
  useEffect(() => { try { lager(latest.current)?.setItem?.(FORKLARING_NOEGLE, '1') } catch {} }, [])
  // Et ventende tryk gemmes straks, hvis atleten skifter fane eller lukker appen; det må aldrig gå tabt.
  useEffect(() => {
    const flush = () => { void ctl.current.flush(); void saetCtl.current.flush() }
    globalThis.addEventListener?.('pagehide', flush)
    return () => { globalThis.removeEventListener?.('pagehide', flush); flush() }
  }, [])
  const { week, exerciseLogs, parsePlannedRpe, readOnly } = props
  const senesteBesked = props.senesteBesked ?? senesteBeskedLinjer(props.messages, props.athleteId)
  // Ordre 4292: kortet, der viser det ulæste (besked før video); uden tællingen står linjen for sig som før.
  const ulaest = props.beskedTekst ? props.ulaest : null
  const ulaestKort = !ulaest ? null : ulaest.beskeder > 0 && senesteBesked.besked ? 'besked'
    : ulaest.beskeder === 0 && ulaest.videoer > 0 && senesteBesked.video ? 'video' : null
  const sessions = (Array.isArray(week?.sessions) ? week.sessions : []).filter(se => Array.isArray(se?.exercises) && se.exercises.length > 0)
  // Ordre 3265: uden program eller på ferie står Hjems budskab i stedet for passene (ingen "Pas lavet" under ferie).
  const tom = props.tomBudskab
  const kanGemme = readOnly !== true && typeof props.gem === 'function'
  // Ordre 3262: "Fra sidste uge" (mandag) bruger samme kort og samme skriver; forrige uges pas har ingen logs og intet "Ret".
  const forrige = Array.isArray(props.forrigeUge) ? props.forrigeUge : []
  const nu = typeof props.getNow === 'function' ? props.getNow() : props.now ?? new Date()
  // Ordre 3563: mens ugens sæt hentes, eller hentningen fejlede, er listen tom; "Pas lavet" ville da skrive planens tal
  // oven i sæt, atleten allerede har logget. Ugens knapper venter derfor, til sættene er hentet.
  const logsUkendt = props.logsHentes === true || props.logsFejl === true
  // Ordre 4015 (Marc 7. dec.: atleter er forvirrede, Hjem og Program viste det samme): med kunIDag viser Hjem kun dagens pas,
  // eller næste pas på en hviledag, og ét link til Program, som viser hele ugen.
  const kunIDag = props.kunIDag === true
  const vist = !kunIDag ? sessions.map((session, i) => ({ session, i })) : (() => {
    const alle = sessions.map((session, i) => ({ session, i, dag: pasDag(session, week, props.allWeeks, nu) }))
    const idag = alle.filter(x => x.dag === 'idag')
    if (idag.length > 0) return idag
    const naeste = alle.filter(x => x.dag === 'kommer').sort((a, b) => a.session.weekday - b.session.weekday)[0]
    return naeste ? [{ ...naeste, naeste: true }] : []
  })()
  // Ordre 4300: kun hvor værten giver seneste sæt (Hjem); ugens egne logs lægges oven i.
  const topUger = props.topSetHistorik ? topSetUger({ historik: props.topSetHistorik, logs: exerciseLogs, now: nu,
    exercises: (Array.isArray(week?.sessions) ? week.sessions : []).flatMap(se => Array.isArray(se?.exercises) ? se.exercises : []) }) : {}
  const naesteDag = vist[0]?.naeste ? pasTitel({ weekday: vist[0].session.weekday }, 0) : null
  const pas = (session, i, logs, ret) => {
    // Ordre 3288: dagens pas får "I dag"; "Pas lavet" på et kommende pas kræver ét ekstra tryk.
    const dag = ret ? pasDag(session, week, props.allWeeks, nu) : null
    // Ordre 4231: et sæt, loggen har vist, og som nu mangler, er slettet via Ret. Så glemmes boksens og passets "gemt".
    if (ret && !logsUkendt) for (const ex of session.exercises) for (let n = 1, saet = Math.min(Number(ex?.sets) || 0, 50); n <= saet; n++) {
      const noegle = `${session.id}|${ex.id}|${n}`
      if ((Array.isArray(logs) ? logs : []).some(l => l && l.exercise_id === ex.id && l.set_number === n)) { sensILog.current.add(noegle); continue }
      if (!sensILog.current.delete(noegle)) continue
      saetCtl.current.glem(noegle)
      if (ctl.current.glem(session.id)) ikkeRef.current.delete(session.id)
    }
    const status = ctl.current.status(session.id)
    const { lavet, skrivSelv, udenAntal, sprunget } = pasStatus(session, logs)
    const skrivTekster = [skrivSelv > 0 && `${skrivSelv} sæt har ikke et fast antal gentagelser. Tag så mange du kan, og skriv tallet under Ret`,
      udenAntal > 0 && `${udenAntal} ${udenAntal === 1 ? 'øvelse mangler' : 'øvelser mangler'} antal sæt. Dem skriver du selv. Tryk Ret.`].filter(Boolean)
    const kanSpring = kanGemme && typeof props.skipSet === 'function'
    // Ordre 4263: et sæt med kryds (venter, gemmer eller gemt) tæller som lavet, også før loggen er hentet igen;
    // "Ikke lavet" gælder kun sæt uden kryds og uden log.
    const harKryds = x => ['venter', 'gemmer', 'gemt'].includes(saetCtl.current.status(`${session.id}|${x.exerciseId}|${x.setNumber}`))
    const ikkeSaet = () => ikkeLavetSaet(session, ret ? latest.current.exerciseLogs : [], latest.current.parsePlannedRpe).filter(x => !harKryds(x))
    const ikkeKnap = kanSpring && ikkeSaet().length > 0 && h('button', { type: 'button', style: { ...s.link, marginTop: 8 }, 'data-enkel-ikke-lavet': '',
      onClick: () => { const saet = ikkeSaet()
        if (ctl.current.tryk(session.id, saet)) ikkeRef.current.add(session.id) } }, 'Ikke lavet')
    const alleSprunget = status === 'gemt' && ikkeRef.current.has(session.id)
    const top = fremhaevning(session.exercises)
    const fremgangFor = ret ? fremgangsKort(session.exercises, top) : new Map()
    // Ordre 4286: sæt i top set får de kg, atleten har skrevet i feltet; uden gyldigt tal gælder planens kg.
    const medTopKg = liste => liste.map(x => {
      const kg = top.get(x.exerciseId) && topKg[`${session.id}|${x.exerciseId}`] != null ? kgTal(topKg[`${session.id}|${x.exerciseId}`]) : null
      return kg == null ? x : { ...x, input: { ...x.input, weight: String(kg), note: kg === planKg(x.ex) ? x.input.note : '' } }
    })
    // Ordre 4202: små bokse pr. sæt. Logget eller gemt sæt er krydset af; sprunget over står med streg. Bokse kan kun trykkes
    // på denne uges pas, når sættene er hentet, og mens passet ikke venter på "Pas lavet".
    const passetLavet = lavet || status === 'gemt'
    const kanKrydse = kanGemme && ret && !logsUkendt && !passetLavet && status !== 'venter' && status !== 'gemmer'
    const saetBokse = ex => {
      const data = kortData(ex)
      if (!data.kanKrydses || data.saet > 20) return null
      const tilstandFor = n => {
        const noegle = `${session.id}|${ex.id}|${n}`
        const raekke = (Array.isArray(logs) ? logs : []).find(l => l && l.exercise_id === ex.id && l.set_number === n)
        const st = saetCtl.current.status(noegle)
        return raekke ? (raekke.skipped === true ? 'sprunget' : 'lavet') : st === 'venter' ? 'venter' : st === 'gemt' || st === 'gemmer' ? 'lavet' : alleSprunget ? 'sprunget' : passetLavet ? 'lavet'
          : st === 'fejl' ? 'fejl' : 'tom'
      }
      const kryds = n => {
        const saet = medTopKg(planlagteSaet({ exercises: [ex] }, latest.current.exerciseLogs, latest.current.parsePlannedRpe).filter(x => x.setNumber === n))
        saetCtl.current.tryk(`${session.id}|${ex.id}|${n}`, saet)
      }
      const tomme = Array.from({ length: data.saet }, (_, i) => i + 1).filter(n => ['tom', 'fejl'].includes(tilstandFor(n)))
      // Ordre 4286: kg-felt på top set; et kryds og "Pas lavet" gemmer feltets kg. Er sættet allerede gemt, gemmer
      // "Gem kg" de nye kg i samme række (samme skriver som Ret).
      const kgNoegle = `${session.id}|${ex.id}`
      const gemte = ret && top.get(ex.id) ? (Array.isArray(logs) ? logs : []).filter(l => l && l.exercise_id === ex.id && l.skipped !== true) : []
      const feltKg = kanGemme && ret && !logsUkendt && top.get(ex.id) ? topKg[kgNoegle] ?? kommaTal(gemte.at(-1)?.weight ?? data.kg) : null
      const nyKg = feltKg == null ? null : kgTal(feltKg)
      const retKg = nyKg != null ? gemte.filter(l => Number(l.weight) !== nyKg) : []
      const kgFelt = feltKg != null && h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 15, color: '#b8b4a8' } },
        h('input', { type: 'text', inputMode: 'decimal', autoComplete: 'off', 'data-enkel-top-kg': ex.id, 'aria-label': `Kg i ${data.navn}`, value: feltKg,
          onChange: e => { const v = e.target.value; setTopKg(gl => ({ ...gl, [kgNoegle]: v })) },
          style: { width: 76, height: 44, boxSizing: 'border-box', padding: '0 8px', borderRadius: 8, border: `1px solid ${nyKg == null ? '#e0795f' : GULD}`,
            background: 'transparent', color: '#edeae2', fontSize: 18, fontWeight: 700, fontFamily: 'inherit', textAlign: 'right' } }), 'kg')
      const gemKg = retKg.length > 0 && h('button', { type: 'button', 'data-enkel-top-kg-gem': ex.id, style: alleKnap,
        onClick: () => { for (const l of retKg) void latest.current.gem({ ex, exerciseId: ex.id, setNumber: l.set_number, totalSets: data.saet, reps: l.reps_completed,
          plannedRpe: typeof parsePlannedRpe === 'function' ? parsePlannedRpe(ex.intensity) : null,
          input: { weight: String(nyKg), reps: String(l.reps_completed ?? ''), rpe: l.rpe_actual == null ? '' : String(l.rpe_actual), note: l.note ?? '' } }) } }, 'Gem kg')
      // Ordre 4320: "Alle sæt ✓" står i sættenes egen række, så den ikke brydes ned bag "Pas lavet"; ved 5 sæt bliver den smallere.
      const alle = kanKrydse && data.saet > 1 && tomme.length > 0 && h('button', { type: 'button', 'data-enkel-alle-saet': ex.id,
        'aria-label': `Alle sæt lavet: ${data.navn}, ${tomme.length} sæt med planens tal`, style: { ...alleKnap, ...ALLE_I_RAEKKE, padding: data.saet >= 5 ? '0 4px' : '0 10px' },
        onClick: () => { for (const n of tomme) kryds(n) } }, 'Alle sæt ✓')
      return h('div', { 'data-enkel-saet-bokse': ex.id, role: 'group', 'aria-label': `Sæt i ${data.navn}`, style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 10 } },
        kgFelt, h('div', { 'data-enkel-saet-raekke': '', style: { display: 'flex', flexWrap: data.saet > 5 ? 'wrap' : 'nowrap', alignItems: 'center', gap: data.saet >= 5 ? 6 : 8, maxWidth: '100%' } },
        ...Array.from({ length: data.saet }, (_, i) => {
          const n = i + 1, noegle = `${session.id}|${ex.id}|${n}`
          const tilstand = tilstandFor(n)
          const tegn = tilstand === 'lavet' || tilstand === 'venter' ? '✓' : tilstand === 'sprunget' ? '–' : tilstand === 'fejl' ? '!' : String(n)
          const aktiv = kanKrydse && (tilstand === 'tom' || tilstand === 'venter' || tilstand === 'fejl')
          return h('button', { key: n, type: 'button', 'data-enkel-saet': n, 'data-tilstand': tilstand, disabled: !aktiv,
            'aria-pressed': tilstand === 'lavet' || tilstand === 'venter' ? 'true' : 'false',
            'aria-label': `Sæt ${n}${tilstand === 'lavet' ? ', lavet' : tilstand === 'venter' ? ', gemmes, tryk for at fortryde' : tilstand === 'sprunget' ? ', sprunget over' : tilstand === 'fejl' ? ', ikke gemt, prøv igen' : ''}`,
            style: { ...boksStil(tilstand), opacity: aktiv || tilstand !== 'tom' ? 1 : 0.6, cursor: aktiv ? 'pointer' : 'default' },
            onClick: () => {
              if (saetCtl.current.status(noegle) === 'venter') { saetCtl.current.fortryd(noegle); return }
              kryds(n)
            } }, tegn)
        }), alle), gemKg)
    }
    // "Pas lavet" gemmer de sæt, der mangler: ventende bokse fortrydes og tages med her, gemte bokse skrives ikke igen.
    const manglende = saet => {
      for (const x of saet) saetCtl.current.fortryd(`${session.id}|${x.exerciseId}|${x.setNumber}`)
      return saet.filter(x => { const st = saetCtl.current.status(`${session.id}|${x.exerciseId}|${x.setNumber}`); return st !== 'gemt' && st !== 'gemmer' })
    }
    const skrivLinje = skrivTekster.length > 0 && h('p', { 'data-enkel-skriv-selv': '', style: { ...s.text, margin: '8px 0 0' } }, skrivTekster.join('. '))
    return h('article', { key: session.id, 'data-enkel-pas': session.id, style: s.card },
      // Ordre 4299 (Marc 15. dec.: "når den samme ting opstår 2 gnge"): på Hjem (kunIDag) står dagen kun i topbjælken;
      // dagens pas har ingen ugedag i titlen og intet mærke "I dag". Program viser hele ugen og beholder begge.
      h('h3', { style: { ...s.heading, fontSize: 19 } }, kunIDag && dag === 'idag' ? pasTitel({ ...session, weekday: null }, i) : pasTitel(session, i)),
      !kunIDag && dag === 'idag' && h('p',{ 'data-enkel-idag': '', style: { ...s.eyebrow, margin: '0 0 8px', color: '#c8923a' } }, 'I dag'),
      opvarmningBlok(session),
      h('ul', { 'data-enkel-pas-liste': '', style: { listStyle: 'none', padding: 0, margin: 0 } }, ...session.exercises.map(ex => {
        const rpeNoegle = `${session.id}|${ex.id}`
        return oevelseKort({ ex, data: kortData(ex, parsePlannedRpe, props.exerciseHistory), fremhaev: top.get(ex.id),
          linje: planLinje(ex, parsePlannedRpe, props.exerciseHistory), rpeAaben: rpeAaben.has(rpeNoegle),
          skiftRpe: () => setRpeAaben(gl => { const ny = new Set(gl); if (ny.has(rpeNoegle)) ny.delete(rpeNoegle); else ny.add(rpeNoegle); return ny }),
          bokse: saetBokse(ex),
          fremgang: fremgangFor.has(ex.id) && fremgangFold(ex, topUger[fremgangFor.get(ex.id)], fremgangAaben.has(rpeNoegle),
            aaben => setFremgangAaben(gl => { const ny = new Set(gl); if (aaben) ny.add(rpeNoegle); else ny.delete(rpeNoegle); return ny })) })
      })),
      status === 'venter' ? h('div', { 'data-enkel-venter': '', style: FAST_BUND },
          h('p', { role: 'status', style: { ...s.text, margin: '16px 0 0' } }, `Passet gemmes om ${FORTRYD_SEKUNDER} sekunder.`),
          h('button', { type: 'button', style: s.secondary, 'data-enkel-fortryd': '',
            onClick: () => ctl.current.fortryd(session.id) }, 'Fortryd'))
        : status === 'gemmer' ? h('p', { role: 'status', style: { ...s.text, margin: '16px 0 0' } }, 'Gemmer passet…')
        : ret && logsUkendt && !lavet && status !== 'gemt' ? null
        : status === 'fejl' && kanGemme ? h('div', { 'data-enkel-fejl': '' },
          h('p', { role: 'alert', style: { ...s.text, margin: '16px 0 8px', color: '#e0795f' } }, 'Passet blev ikke gemt. Prøv igen'),
          h('button', { type: 'button', style: { ...s.primary, minHeight: 60, fontSize: 18 }, 'data-enkel-pas-lavet': '',
            onClick: () => { ikkeRef.current.delete(session.id); ctl.current.tryk(session.id, manglende(medTopKg(planlagteSaet(session, ret ? latest.current.exerciseLogs : [], latest.current.parsePlannedRpe)))) } },
            'Pas lavet'), ikkeKnap)
        : lavet || status === 'gemt' ? h('div', { 'data-enkel-lavet-blok': '' },
          h('p', { role: 'status', 'data-enkel-lavet': '', style: { ...s.text, margin: '16px 0 0', color: '#6cba6c' } }, alleSprunget ? 'Pas ikke lavet' : sprunget > 0 ? `Pas lavet, ${sprunget} sæt sprunget over` : 'Pas lavet ✓ Sættene er gemt, som de stod i programmet.'), !alleSprunget && sprunget === 0 && h('p', { 'data-enkel-har-du-loeftet': '', style: { ...s.text, margin: '8px 0 0' } }, 'Har du løftet noget andet? Tryk Ret.'), skrivLinje,
          kanGemme && typeof props.vurder === 'function' && session.id != null && h(VurderingLinje, { ctl: vurdering, session }))
        : kanGemme && planlagteSaet(session, ret ? logs : [], parsePlannedRpe).length === 0 ? h('div', null, skrivLinje, ikkeKnap)
        : kanGemme && dag === 'kommer' && bekraeft === session.id ? h('div', { 'data-enkel-bekraeft': '' },
          h('p', { role: 'status', style: { ...s.text, margin: '16px 0 8px' } }, 'Passet ligger senere i ugen. Har du lavet det nu?'),
          h('button', { type: 'button', style: { ...s.primary, minHeight: 60, fontSize: 18 }, 'data-enkel-bekraeft-ja': '',
            onClick: () => { setBekraeft(null); ctl.current.tryk(session.id, manglende(medTopKg(planlagteSaet(session, latest.current.exerciseLogs, latest.current.parsePlannedRpe)))) } }, 'Ja, pas lavet'),
          h('button', { type: 'button', style: { ...s.link, marginTop: 8 }, 'data-enkel-bekraeft-nej': '', onClick: () => setBekraeft(null) }, 'Nej'))
        : kanGemme && h(Fragment, null, (!forklaringSet || visForklaring) && h('p', { 'data-enkel-pas-forklaring': '', style: { ...s.text, margin: '16px 0 8px' } }, 'Tryk Pas lavet, når du har lavet passet som skrevet. Så gemmer vi sættene, som de står her.'),
          h('div', { 'data-enkel-fast-bund': '', style: { ...FAST_BUND, display: 'flex', alignItems: 'center', gap: 10 } },
            h('button', { type: 'button', style: { ...s.primary, minHeight: 60, fontSize: 18, flex: 1 }, 'data-enkel-pas-lavet': '',
              onClick: () => { ikkeRef.current.delete(session.id); if (dag === 'kommer') setBekraeft(session.id)
                else ctl.current.tryk(session.id, manglende(medTopKg(planlagteSaet(session, ret ? latest.current.exerciseLogs : [], latest.current.parsePlannedRpe)))) } },
              'Pas lavet'),
            forklaringSet && h('button', { type: 'button', 'data-enkel-info': '', 'aria-label': 'Hvad gør Pas lavet?', 'aria-expanded': visForklaring ? 'true' : 'false',
              onClick: () => setVisForklaring(v => !v),
              style: { width: 44, height: 44, marginTop: 16, flex: 'none', borderRadius: 999, border: '1px solid #57574d', background: 'transparent', color: '#b8b4a8', fontSize: 18, fontStyle: 'italic', fontFamily: 'Georgia, serif', cursor: 'pointer' } }, 'i')),
          ikkeKnap),
      // Ordre 3333: samme videoflow som "Film et sæt til videocoach" på fuld Hjem; kun på dagens pas.
      dag === 'idag' && typeof props.onFilmSet === 'function' && h('button', { type: 'button', style: { ...s.secondary, marginTop: 12 }, 'data-film-set': session.id,
        onClick: () => latest.current.onFilmSet?.(session.id) }, 'Film et sæt'),
      ret && typeof props.onRet === 'function' && status !== 'venter' && status !== 'gemmer' &&
        h('button', { type: 'button', style: { ...s.link, marginTop: 8 }, 'data-enkel-ret': '',
          onClick: () => props.onRet(session.id) }, 'Ret kg og gentagelser'))
  }
  return h('section', { 'data-enkel-visning': '', 'aria-label': 'Ugens program', style: s.page },
    h('p', { style: s.eyebrow }, 'Enkel visning'),
    !kunIDag && h('h2', { style: s.heading }, 'Ugens program'),
    naesteDag && h('p', { 'data-enkel-naeste': '', style: { ...s.eyebrow, margin: '0 0 8px' } }, `Næste pas: ${naesteDag}`),
    // Ordre 3352: blokkens navn som lille linje under overskriften (som i fuld Program); ikke ved tomt budskab.
    !props.tomBudskab && tekstEllerNul(week?.block_name) && h('p', { 'data-enkel-blok': '', style: { ...s.eyebrow, margin: '0 0 8px' } }, tekstEllerNul(week.block_name)),
    // Ordre 3335: samme ugelinje som fuld Hjem.
    !props.tomBudskab && props.ugeLinje && h('p', { role: 'status', 'data-enkel-fremgang': '', style: { ...s.text, margin: '0 0 12px' } }, props.ugeLinje),
    // Ordre 3288 og 3352: coachens ugenote og blokbeskrivelsen ("Fra din coach").
    !props.tomBudskab && coachTekst(week, coachAaben, setCoachAaben),
    // Ordre 3263: samme linje som Hjems (1669); kun ved ulæste, ét tryk åbner samtalen.
    // Ordre 4292 (Marc 15. dec.: "når den samme ting opstår 2 gnge"): står den ulæste besked eller video også som
    // kort nedenfor, bliver linjen kortets overskrift, så beskeden står ét sted.
    props.beskedTekst && !ulaestKort && typeof props.onBesked === 'function' && h('button', { type: 'button',
      style: { ...s.secondary, marginTop: 0, marginBottom: 20, textAlign: 'left', borderColor: '#c8923a' },
      'data-ny-besked': '', onClick: props.onBesked }, props.beskedTekst),
    // Ordre 3331: coachens seneste besked og videosvar som tekst, også når de er læst; ét tryk åbner samtalen.
    ...[['besked', senesteBesked.besked, 'Seneste besked fra din coach'], ['video', senesteBesked.video, 'Svar på din video']]
      .filter(([, tekst]) => tekst && typeof props.onBesked === 'function').map(([art, tekst, titel]) => { const ny = art === ulaestKort
        return h('button', { key: art, type: 'button', style: { ...s.secondary, marginTop: 0, marginBottom: 20, textAlign: 'left', ...ny && { borderColor: '#c8923a' } },
          'data-enkel-seneste': art, ...ny && { 'data-ny-besked': '' }, onClick: props.onBesked }, h('strong', null, ny ? props.beskedTekst : titel), h('br'), tekst) }),
    // Ordre 3266: samme linje som Hjem om stævne, blok slut og næste uge; højst én ad gangen.
    props.kommer && (props.kommer.aabn ? h('button', { type: 'button', style: { ...s.secondary, marginTop: 0, marginBottom: 20, textAlign: 'left' },
      'data-enkel-kommer': props.kommer.art, onClick: props.kommer.aabn }, props.kommer.tekst)
      : h('p', { role: 'status', style: s.text, 'data-enkel-kommer': props.kommer.art }, props.kommer.tekst)),
    typeof props.checkinLinje === 'function' && h('button', { type: 'button', style: { ...s.primary, minHeight: 60, fontSize: 18 }, 'data-enkel-checkin-linje': '',
      onClick: props.checkinLinje }, 'Ugen er klaret. Gå til check-in'),
    tom && h('div', { 'data-enkel-tom': '', role: 'status' },
      h('h3', { style: { ...s.heading, fontSize: 19 } }, tom.titel), tom.tekst && h('p', { style: s.text }, tom.tekst)),
    !tom && kunIDag && sessions.length > 0 && vist.length === 0 && h('p', { role: 'status', 'data-enkel-ingen-flere': '', style: s.text }, 'Ingen flere pas i denne uge.'),
    !tom && sessions.length === 0 && h('p', { role: 'status', style: s.text }, props.tomTekst || 'Der er ingen pas i denne uge endnu.'),
    // Ordre 3267: ved programfejl eller gemt program uden net kan atleten hente igen, som på Hjem.
    // Ordre 3354: med pas og et program, der kan være gammelt eller ikke hentet, står samme tekst og knap over passene.
    !tom && sessions.length > 0 && typeof props.hentIgen === 'function' && props.tomTekst && h('p', { role: 'status', 'data-enkel-gammelt': '', style: s.text }, props.tomTekst),
    !tom && typeof props.hentIgen === 'function' && (sessions.length === 0 || props.tomTekst) && h('button', { type: 'button', style: s.primary, 'data-enkel-hent-igen': '',
      onClick: props.hentIgen }, 'Hent igen'),
    !tom && sessions.length > 0 && kanGemme && logsUkendt && h('p', { role: props.logsFejl === true ? 'alert' : 'status', 'data-enkel-logs': props.logsFejl === true ? 'fejl' : 'henter', style: s.text },
      props.logsFejl === true ? 'Dine sæt kunne ikke hentes. "Pas lavet" kan bruges, når de er hentet.' : 'Henter dine sæt…'),
    !tom && sessions.length > 0 && kanGemme && props.logsFejl === true && typeof props.hentLogsIgen === 'function' && h('button', { type: 'button', style: s.primary,
      'data-enkel-logs-igen': '', onClick: props.hentLogsIgen }, 'Hent igen'),
    !tom && !kunIDag && forrige.length > 0 && h('section', { 'data-enkel-forrige-uge': '', 'aria-label': 'Fra sidste uge' },
      h('h3', { style: { ...s.heading, fontSize: 19 } }, 'Fra sidste uge'),
      ...forrige.map((session, i) => pas(session, i, [], false))),
    ...(tom ? [] : vist).map(({ session, i }) => pas(session, i, exerciseLogs, true)),
    kunIDag && !tom && typeof props.onSeUgen === 'function' && h('button', { type: 'button', style: { ...s.link, marginTop: 8 }, 'data-enkel-se-ugen': '',
      onClick: props.onSeUgen }, 'Se hele ugen'),
    typeof props.onFuld === 'function' && h('button', { type: 'button', style: { ...s.link, marginTop: 8 }, 'data-enkel-fuld': '',
      onClick: props.onFuld }, props.fuldTekst || 'Se det almindelige program'))
}
