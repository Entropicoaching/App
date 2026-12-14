// Ordre 3190 (Marc 7. dec.: "hvor man kun ser sit program i overview og så antager den bare man har løftet de vægte der stod").
// Enkel visning på Hjem og Program: ugens pas som en ren liste, og under hvert pas én stor knap "Pas lavet".
// Ét tryk gemmer alle manglende sæt med planens tal gennem den almindelige sætskriver (gem); "Fortryd" i 10 s.
// "Ret" åbner det almindelige pas. Ingen sætlogning, timer, RPE-felter eller ekstra kort her.
import { createElement as h, useEffect, useRef, useState } from 'react'
import { senesteBeskedLinjer } from './senesteBesked.mjs'
import { homeStyles as s } from '../home/homeStyles.mjs'
import { lavPasLavet, pasDag, pasStatus, pasTitel, pauseLinje, planLinje, planlagteSaet } from './enkelPas.mjs'
import { ikkeLavetSaet, gemEllerSpring } from './ikkeLavet.mjs'
import { useVurdering, VurderingLinje } from './enkelVurdering.mjs'

export const FORTRYD_SEKUNDER = 10
const tekstEllerNul = v => typeof v === 'string' && v.trim() ? v.trim() : null

// Ordre 4179: coachens opvarmning (session.opvarmning fra 4162-hjælperen) som én blok øverst i passet, navne uden
// "Opvarmning:". Den er kun til at læse; "Pas lavet" og tællingerne bruger kun session.exercises.
function opvarmningBlok(session) {
  const liste = Array.isArray(session?.opvarmning) ? session.opvarmning : []
  if (liste.length === 0) return null
  const navn = globalThis.__entropiOpvarmning4168?.warmupName
  return h('div', { 'data-enkel-opvarmning': '', style: { margin: '0 0 12px', padding: '8px 12px', border: '1px solid #2c2c26', borderRadius: 10 } },
    h('p', { style: { ...s.eyebrow, margin: '0 0 4px' } }, 'Opvarmning'),
    h('ul', { style: { listStyle: 'none', padding: 0, margin: 0 } }, ...liste.map((ex, i) =>
      h('li', { key: ex.id ?? i, style: { ...s.text, padding: '2px 0' } },
        typeof navn === 'function' ? navn(ex.name) : ex.name || 'Opvarmning',
        ex.sets ? ` · ${ex.sets} sæt${ex.reps ? ` × ${ex.reps}` : ''}` : ''))))
}

export default function EnkelUge(props) {
  const latest = useRef(props); latest.current = props
  const [, setTick] = useState(0)
  const [bekraeft, setBekraeft] = useState(null)
  // Ordre 3327: efter "Pas lavet" kan passet få 1 til 5 og en note med værtens skriver (props.vurder).
  const vurdering = useVurdering(props.vurder)
  const ctl = useRef(null)
  const ikkeRef = useRef(new Set())
  if (!ctl.current) ctl.current = lavPasLavet({ gem: saet => gemEllerSpring(latest.current.gem, latest.current.skipSet)(saet),
    ventetid: props.ventetid ?? FORTRYD_SEKUNDER * 1000, timers: props.timers ?? globalThis,
    onChange: () => setTick(n => n + 1) })
  // Et ventende tryk gemmes straks, hvis atleten skifter fane eller lukker appen; det må aldrig gå tabt.
  useEffect(() => {
    const flush = () => { void ctl.current.flush() }
    globalThis.addEventListener?.('pagehide', flush)
    return () => { globalThis.removeEventListener?.('pagehide', flush); flush() }
  }, [])
  const { week, exerciseLogs, parsePlannedRpe, readOnly } = props
  const senesteBesked = props.senesteBesked ?? senesteBeskedLinjer(props.messages, props.athleteId)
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
  const naesteDag = vist[0]?.naeste ? pasTitel({ weekday: vist[0].session.weekday }, 0) : null
  const pas = (session, i, logs, ret) => {
    // Ordre 3288: dagens pas får "I dag"; "Pas lavet" på et kommende pas kræver ét ekstra tryk.
    const dag = ret ? pasDag(session, week, props.allWeeks, nu) : null
    const status = ctl.current.status(session.id)
    const { lavet, skrivSelv, udenAntal, sprunget } = pasStatus(session, logs)
    const skrivTekster = [skrivSelv > 0 && `${skrivSelv} sæt har ikke et fast antal gentagelser. Tag så mange du kan, og skriv tallet under Ret`,
      udenAntal > 0 && `${udenAntal} ${udenAntal === 1 ? 'øvelse mangler' : 'øvelser mangler'} antal sæt. Dem skriver du selv. Tryk Ret.`].filter(Boolean)
    const kanSpring = kanGemme && typeof props.skipSet === 'function'
    const ikkeSaet = () => ikkeLavetSaet(session, ret ? latest.current.exerciseLogs : [], latest.current.parsePlannedRpe)
    const ikkeKnap = kanSpring && ikkeSaet().length > 0 && h('button', { type: 'button', style: { ...s.link, marginTop: 8 }, 'data-enkel-ikke-lavet': '',
      onClick: () => { const saet = ikkeSaet(); if (ctl.current.tryk(session.id, saet)) ikkeRef.current.add(session.id) } }, 'Ikke lavet')
    const alleSprunget = status === 'gemt' && ikkeRef.current.has(session.id)
    const skrivLinje = skrivTekster.length > 0 && h('p', { 'data-enkel-skriv-selv': '', style: { ...s.text, margin: '8px 0 0' } }, skrivTekster.join('. '))
    return h('article', { key: session.id, 'data-enkel-pas': session.id, style: s.card },
      h('h3', { style: { ...s.heading, fontSize: 19 } }, pasTitel(session, i)),
      dag === 'idag' && h('p', { 'data-enkel-idag': '', style: { ...s.eyebrow, margin: '0 0 8px', color: '#c8923a' } }, 'I dag'),
      opvarmningBlok(session),
      h('ul', { 'data-enkel-pas-liste': '', style: { listStyle: 'none', padding: 0, margin: 0 } }, ...session.exercises.map(ex =>
        h('li', { key: ex.id, style: { ...s.text, padding: '6px 0', borderBottom: '1px solid #2c2c26' } },
          h('strong', { style: { color: '#edeae2', fontWeight: 600 } }, ex.name || 'Øvelse'),
          h('br'), planLinje(ex, parsePlannedRpe, props.exerciseHistory),
          h('div', { 'data-enkel-pause': '' }, pauseLinje(ex)),
          ex.note && h('div', { 'data-enkel-note': '', style: { fontStyle: 'italic', marginTop: 2 } }, ex.note)))),
      status === 'venter' ? h('div', { 'data-enkel-venter': '' },
          h('p', { role: 'status', style: { ...s.text, margin: '16px 0 0' } }, `Passet gemmes om ${FORTRYD_SEKUNDER} sekunder.`),
          h('button', { type: 'button', style: s.secondary, 'data-enkel-fortryd': '',
            onClick: () => ctl.current.fortryd(session.id) }, 'Fortryd'))
        : status === 'gemmer' ? h('p', { role: 'status', style: { ...s.text, margin: '16px 0 0' } }, 'Gemmer passet…')
        : ret && logsUkendt && !lavet && status !== 'gemt' ? null
        : status === 'fejl' && kanGemme ? h('div', { 'data-enkel-fejl': '' },
          h('p', { role: 'alert', style: { ...s.text, margin: '16px 0 8px', color: '#e0795f' } }, 'Passet blev ikke gemt. Prøv igen'),
          h('button', { type: 'button', style: { ...s.primary, minHeight: 60, fontSize: 18 }, 'data-enkel-pas-lavet': '',
            onClick: () => { ikkeRef.current.delete(session.id); ctl.current.tryk(session.id, planlagteSaet(session, ret ? latest.current.exerciseLogs : [], latest.current.parsePlannedRpe)) } },
            'Pas lavet'), ikkeKnap)
        : lavet || status === 'gemt' ? h('div', { 'data-enkel-lavet-blok': '' },
          h('p', { role: 'status', 'data-enkel-lavet': '', style: { ...s.text, margin: '16px 0 0', color: '#6cba6c' } }, alleSprunget ? 'Pas ikke lavet' : sprunget > 0 ? `Pas lavet, ${sprunget} sæt sprunget over` : 'Pas lavet ✓ Sættene er gemt, som de stod i programmet.'), !alleSprunget && sprunget === 0 && h('p', { 'data-enkel-har-du-loeftet': '', style: { ...s.text, margin: '8px 0 0' } }, 'Har du løftet noget andet? Tryk Ret.'), skrivLinje,
          kanGemme && typeof props.vurder === 'function' && session.id != null && h(VurderingLinje, { ctl: vurdering, session }))
        : kanGemme && planlagteSaet(session, ret ? logs : [], parsePlannedRpe).length === 0 ? h('div', null, skrivLinje, ikkeKnap)
        : kanGemme && dag === 'kommer' && bekraeft === session.id ? h('div', { 'data-enkel-bekraeft': '' },
          h('p', { role: 'status', style: { ...s.text, margin: '16px 0 8px' } }, 'Passet ligger senere i ugen. Har du lavet det nu?'),
          h('button', { type: 'button', style: { ...s.primary, minHeight: 60, fontSize: 18 }, 'data-enkel-bekraeft-ja': '',
            onClick: () => { setBekraeft(null); ctl.current.tryk(session.id, planlagteSaet(session, latest.current.exerciseLogs, latest.current.parsePlannedRpe)) } }, 'Ja, pas lavet'),
          h('button', { type: 'button', style: { ...s.link, marginTop: 8 }, 'data-enkel-bekraeft-nej': '', onClick: () => setBekraeft(null) }, 'Nej'))
        : kanGemme && h('div', null, h('p', { 'data-enkel-pas-forklaring': '', style: { ...s.text, margin: '16px 0 8px' } }, 'Tryk Pas lavet, når du har lavet passet som skrevet. Så gemmer vi sættene, som de står her.'), h('button', { type: 'button', style: { ...s.primary, minHeight: 60, fontSize: 18 }, 'data-enkel-pas-lavet': '',
          onClick: () => { ikkeRef.current.delete(session.id); if (dag === 'kommer') setBekraeft(session.id)
            else ctl.current.tryk(session.id, planlagteSaet(session, ret ? latest.current.exerciseLogs : [], latest.current.parsePlannedRpe)) } },
          'Pas lavet'), ikkeKnap),
      // Ordre 3333: samme videoflow som "Film et sæt til videocoach" på fuld Hjem; kun på dagens pas.
      dag === 'idag' && typeof props.onFilmSet === 'function' && h('button', { type: 'button', style: { ...s.secondary, marginTop: 12 }, 'data-film-set': session.id,
        onClick: () => latest.current.onFilmSet?.(session.id) }, 'Film et sæt'),
      ret && typeof props.onRet === 'function' && status !== 'venter' && status !== 'gemmer' &&
        h('button', { type: 'button', style: { ...s.link, marginTop: 8 }, 'data-enkel-ret': '',
          onClick: () => props.onRet(session.id) }, 'Ret kg og gentagelser'))
  }
  return h('section', { 'data-enkel-visning': '', 'aria-label': 'Ugens program', style: s.page },
    h('p', { style: s.eyebrow }, 'Enkel visning'),
    h('h2', { style: s.heading }, kunIDag ? 'I dag' : 'Ugens program'),
    naesteDag && h('p', { 'data-enkel-naeste': '', style: { ...s.eyebrow, margin: '0 0 8px' } }, `Næste pas: ${naesteDag}`),
    // Ordre 3352: blokkens navn som lille linje under overskriften (som i fuld Program); ikke ved tomt budskab.
    !props.tomBudskab && tekstEllerNul(week?.block_name) && h('p', { 'data-enkel-blok': '', style: { ...s.eyebrow, margin: '0 0 8px' } }, tekstEllerNul(week.block_name)),
    // Ordre 3335: samme ugelinje som fuld Hjem.
    !props.tomBudskab && props.ugeLinje && h('p', { role: 'status', 'data-enkel-fremgang': '', style: { ...s.text, margin: '0 0 12px' } }, props.ugeLinje),
    // Ordre 3288: coachens ugenote, som i Program og på Hjem.
    !props.tomBudskab && week?.coach_note && h('p', { 'data-enkel-ugenote': '', style: s.text }, week.coach_note),
    // Ordre 3352: blokbeskrivelsen som "Fra din coach", i samme tekststil som ugenoten.
    !props.tomBudskab && tekstEllerNul(week?.block_description) && h('div', { 'data-enkel-fra-coach': '' },
      h('p', { style: { ...s.eyebrow, margin: '0 0 4px' } }, 'Fra din coach'),
      h('p', { style: s.text }, tekstEllerNul(week.block_description))),
    // Ordre 3263: samme linje som Hjems (1669); kun ved ulæste, ét tryk åbner samtalen.
    props.beskedTekst && typeof props.onBesked === 'function' && h('button', { type: 'button',
      style: { ...s.secondary, marginTop: 0, marginBottom: 20, textAlign: 'left', borderColor: '#c8923a' },
      'data-ny-besked': '', onClick: props.onBesked }, props.beskedTekst),
    // Ordre 3331: coachens seneste besked og videosvar som tekst, også når de er læst; ét tryk åbner samtalen.
    ...[['besked', senesteBesked.besked, 'Seneste besked fra din coach'], ['video', senesteBesked.video, 'Svar på din video']]
      .filter(([, tekst]) => tekst && typeof props.onBesked === 'function').map(([art, tekst, titel]) =>
        h('button', { key: art, type: 'button', style: { ...s.secondary, marginTop: 0, marginBottom: 20, textAlign: 'left' },
          'data-enkel-seneste': art, onClick: props.onBesked }, h('strong', null, titel), h('br'), tekst)),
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
