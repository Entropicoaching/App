import { createElement as h, useEffect, useState } from 'react'
import { antalOrd } from '../antalOrd.mjs'
import { buildProgramOverblik } from '../../programOverblik.mjs'
import { activityDay } from '../../dashboard/coachInactive.mjs'
import { hasUndatedPlannedWeek } from './coachModel.mjs'
import { erKostKlient } from './kostKlienter.mjs'
import { laestNote } from './laestStatus.mjs'
import { sidstNote } from './sidenSidst.mjs'
import { foelgOpNote } from './foelgOp.mjs'
import { NoterKnap } from './NoterKnap4091.mjs'
import { FollowUpControl, sortFollowUps } from '../../dashboard/coachFollowUp.mjs'
import { coachensEnkelValg } from '../../enkelVisning.js'
import { holidayInfo, ferieBadgeLabel, statusLabels } from '../../dashboard/coachKonstanter.js'
import { husstandTekst } from '../kostplan/praeferencer/praefKlient.mjs'
import { CoachFremgangKnap } from './CoachFremgang4374.mjs'
import { KostKoblingKontrol } from './KostKobling4394.mjs'

// Ordre 4408: rapporten (læser, visning, billede) hentes som egen fil, så coachens start ikke vokser.
// Egen lille indlæser (ikke React.lazy), fordi prøveharnesserne stubber 'react' uden lazy og Suspense.
function CoachMaanedsRapport(props) {
  const [Rapport, setRapport] = useState(null)
  useEffect(() => {
    let aktiv = true
    import('../rapport/RapportVisning.mjs').then(m => { if (aktiv) setRapport(() => m.CoachMaanedsRapport) }, () => {})
    return () => { aktiv = false }
  }, [])
  return Rapport ? h(Rapport, props) : null
}

// U11 (Marc 11. nov.): "en nem oversigt så jeg hurtig kan klikke ind og se atlet x program".
// Kun den allerede afgrænsede forsidekontekst. Ingen læsninger, ingen skrivninger.
const ordinal = day => Date.parse(day + 'T00:00:00Z') / 86400000
const civil = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(ordinal(value)) ? value : null

const label = (week, block) => block ? `${block} · ${week}` : week[0].toUpperCase() + week.slice(1)
const weekLabel = w => {
  const n = Number(w.week_number)
  const block = typeof w.block_name === 'string' && w.block_name.trim() ? w.block_name.trim() : null
  return label(Number.isSafeInteger(n) && n > 0 ? `uge ${n}` : 'uge', block)
}

function programLine(weeks, day) {
  const withExercises = weeks.filter(w => w && Number(w.exercise_count) > 0)
  const planned = withExercises.filter(w => civil(w.start_date)).sort((a, b) => a.start_date.localeCompare(b.start_date))
  // Kontrolfund 4: uger uden gyldig dato er stadig et program; sig det i stedet for "Intet program".
  if (!planned.length) return withExercises.length ? `${weekLabel(withExercises[0])} · uden dato` : 'Intet program'
  const started = planned.filter(w => w.start_date <= day)
  if (!started.length) {
    const n = ordinal(planned[0].start_date) - ordinal(day)
    return `${weekLabel(planned[0])} · starter om ${n} ${antalOrd(n, 'dag', 'dage')}`
  }
  return weekLabel(started.at(-1))
}

// Kontrolfund 2: fravær vises kun, når logvinduet er komplet; en ugyldig logtid gør atletens seneste pas ukendt.
function lastSessionLine(rows, id, day, complete) {
  const mine = rows.filter(r => r?.athlete_id === id && r.skipped !== true)
  const days = mine.map(r => typeof r.logged_at === 'string' ? activityDay(r.logged_at) : null)
  if (days.some(d => !d)) return null
  const last = days.filter(d => d <= day).sort().at(-1)
  if (!last) return complete ? 'Intet pas logget' : null
  const n = ordinal(day) - ordinal(last)
  return n === 0 ? 'Seneste pas i dag' : n === 1 ? 'Seneste pas i går' : `Seneste pas for ${n} ${antalOrd(n, 'dag', 'dage')} siden`
}

// Ordre 2542: coachen ser, hvem der snart skal til stævne (0 til 28 dage frem); fortid og ugyldig dato giver intet.
function competitionLine(athlete, day) {
  const date = civil(athlete?.competition_date)
  if (!date) return null
  const n = ordinal(date) - ordinal(day)
  return !(n >= 0 && n <= 28) ? null : n === 0 ? 'Stævne i dag' : n === 1 ? 'Stævne i morgen' : `Stævne om ${n} dage`
}

// Ordre 2567: coachen har udsat atleten (athletes.snooze_until); kun en fremtidig dato tæller.
const snoozedUntil = (athlete, day) => { const until = civil(athlete?.snooze_until); return until && until > day ? until : null }
const udsatLabel = until => `Udsat til ${Number(until.slice(8))}/${Number(until.slice(5, 7))}`

// Ordre 2571: Peaking og Off-season som mærke; active, ferie (har sit eget mærke), null og ukendt værdi giver intet.
const statusText = athlete => {
  const status = athlete?.status
  return typeof status === 'string' && status !== 'active' && status !== 'ferie' && Object.hasOwn(statusLabels, status) ? statusLabels[status] : null
}

// Ordre 2559: Ferie og Ikke tilknyttet som korte mærker; ferien måles mod forsidens dag, og data skjules ikke.
function statusMarks(athlete, day) {
  const info = holidayInfo(athlete)
  // En ugyldig slutdato tæller som ingen dato: mærket siger kun "Ferie", aldrig "NaN".
  const until = civil(info?.until)
  const snoozed = snoozedUntil(athlete, day)
  const status = statusText(athlete)
  return [
    status ? { tone: 'calm', text: status } : null,
    info && (!until || until >= day) ? { tone: 'calm', text: ferieBadgeLabel({ until }) } : null,
    snoozed ? { tone: 'calm', text: udsatLabel(snoozed) } : null,
    athlete?.user_id === null ? { tone: 'calm', text: 'Ikke tilknyttet' } : null,
  ].filter(Boolean)
}

// Ordre 2566m: forsidelisten er én kompakt linje pr. atlet: navn, en lille statusprik og højst én kort note.
// Noten er det vigtigste, som ikke allerede står i Kræver dig: ferie, udsat, ikke tilknyttet, Peaking/Off-season og stævne
// (højst to korte dele på én linje); ellers programslut eller kostklient. Resten ligger i "Flere tal pr. atlet" længere nede.
const PAUSE_MARK = /^(Ferie|Udsat|Ikke tilknyttet)/
function forsideNote(row) {
  const parts = [...row.marks.filter(mark => PAUSE_MARK.test(mark.text)), ...row.marks.filter(mark => !PAUSE_MARK.test(mark.text))]
    .map(mark => mark.text).concat(row.competition ?? []).slice(0, 2)
  if (parts.length) return parts.join(' · ')
  if (row.badge?.tone === 'warn') return row.badge.text
  return row.program === 'Kostklient' ? 'Kostklient' : null
}

export function athleteOverviewModel(context = {}) {
  const { day, athletes = [], plans = {}, calendarReady, logs, actions = [], idag, complete } = context
  if (!civil(day)) return []
  // Ordre 1544 (Marc 16. nov.: ingen gentagelser): grunden står allerede i Kræver dit blik lige over listen.
  // Mærket siger kun, at atleten står dér, så samme tekst og tal ikke står to gange på forsiden.
  const attention = new Set(actions.map(row => row?.athlete?.id))
  // Ordre 2566m: prikken er gul, når atleten står i Kræver dig i dag (ellers i opgavelisten), eller programmet slutter snart.
  const kraever = new Set((Array.isArray(idag) ? idag : actions).map(row => row?.athlete?.id))
  const ending = new Map(calendarReady ? buildProgramOverblik({ athletes, calendarWeeks: plans, today: day })
    .filter(entry => !hasUndatedPlannedWeek(plans[entry.athlete.id] || []))
    .map(entry => [entry.athlete.id, entry]) : [])
  return athletes.map(athlete => {
    const entry = ending.get(athlete.id)
    // Kontrolfund 3 og 5: "Rolig" kun på fuldt grundlag og med sikker slutdato; "Slutter snart" som Kræver dit blik (< 7).
    const calm = complete === true && calendarReady && !hasUndatedPlannedWeek(plans[athlete.id] || [])
    // Ordre 1707 (Marc 18. nov.: "coach siden er lidt rodet"): atleten står allerede i Kræver dit blik lige over;
    // et mærke med samme ord gentog afsnittets overskrift på hver række, så den række har intet mærke.
    // Ordre 2567: en udsat atlet viser hverken "Program udløbet" eller "Slutter snart"; mærket Udsat står i stedet.
    const snoozed = snoozedUntil(athlete, day)
    const badge = attention.has(athlete.id) ? null
      : snoozed ? null
      : entry?.daysLeft != null && entry.daysLeft < 0 ? { tone: 'warn', text: 'Program udløbet' }
        : entry?.daysLeft != null && entry.daysLeft < 7 ? { tone: 'warn', text: 'Slutter snart' }
          : calm ? { tone: 'calm', text: 'Rolig' } : null
    const row = { athlete, badge, marks: statusMarks(athlete, day),
      // Ordre 2103: en kostklient har kostpakke og intet program; det er ikke en mangel.
      program: calendarReady ? (erKostKlient(athlete, plans[athlete.id]) ? 'Kostklient' : programLine(Array.isArray(plans[athlete.id]) ? plans[athlete.id] : [], day)) : null,
      lastSession: logs?.usable && !erKostKlient(athlete, plans[athlete.id]) ? lastSessionLine(logs.rows || [], athlete.id, day, logs.complete === true) : null,
      competition: erKostKlient(athlete, plans[athlete.id]) ? null : competitionLine(athlete, day),
      // Ordre 3833: coachen ser, hvem der har enkel visning (kun coachens eget valg; null er atletens eget og kendes ikke her).
      enkel: coachensEnkelValg(athlete) === true }
    const pause = row.marks.some(mark => PAUSE_MARK.test(mark.text))
    return { ...row, note: forsideNote(row), prik: kraever.has(athlete.id) || badge?.tone === 'warn' ? 'kraever' : pause ? 'pause' : 'rolig' }
  }).sort((a, b) => a.athlete.name.localeCompare(b.athlete.name, 'da') || a.athlete.id.localeCompare(b.athlete.id))
}

// Ordre 2566m: prikken er et farvet punkt; teksten står i title, og rækkens aria-label bærer atletens navn som før.
const PRIK = { kraever: { color: '#d8b16b', text: 'Kræver dig' }, pause: { color: '#77776b', text: 'Pause' }, rolig: { color: '#6f9f6a', text: 'Rolig' } }
const tones = { gold: { color: '#141410', background: '#d8b16b' }, warn: { color: '#f1cf7b', background: '#2a2416' },
  calm: { color: '#b9b4a8', background: '#24241f' } }
// Ordre 2566m: "⋯" yderst til højre i linjen åbner atletens øvrige oplysninger under linjen. Lukket fylder den intet,
// og navnet står kun i linjen (Marc 16. nov.: ingen gentagelser). Bruges også i Kræver dig.
export const flereToggle = (id, navn, children, attr = 'data-u11-flere') => h('details', { [attr]: id },
  h('summary', { 'aria-label': `Flere tal for ${navn}`, style: { position: 'absolute', top: 0, right: 0, width: 48, height: 48, boxSizing: 'border-box',
    display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#b9b4a8', fontSize: 20, listStyle: 'none' } }, '⋯'),
  h('div', { style: { margin: '0 0 8px', paddingInline: 8 } }, ...children))

// Ordre 2566m: søgefeltet er altid synligt (Marc 29. nov.: "nemt have overblik og klikke ind på de forskellige atleter").
// Ordre 4191: medlemmer af samme husstand står lige efter hinanden (husstandens første navn er sorteringsnøglen),
// så coachen ser familien samlet. Uden husstande er rækkefølgen som før.
export function samlHusstande(rows, husstande) {
  if (!(husstande instanceof Map) || !husstande.size) return rows
  const noegle = row => {
    const h = husstande.get(row.athlete.id)
    return h ? [row.athlete.name, ...h.andre].sort((a, b) => a.localeCompare(b, 'da'))[0] : row.athlete.name
  }
  return [...rows].map((row, i) => ({ row, i, n: noegle(row) })).sort((a, b) => a.n.localeCompare(b.n, 'da') || a.i - b.i).map(x => x.row)
}

export default function AthleteOverview({ context, openProfile, details, laest, sidst, sidstForklaring = null, foelgOp = null, husstande = null, query = '', onQueryChange, video = null, onOpenVideo, fremgang = null, kostKobling = null, rapport = null, kostValg = null, kostVariation = null }) {
  // Ordre 3919: har atleten set check-in-svaret eller kostugen? Står kun som rækkens note, når der ikke er en vigtigere.
  // Ordre 3929: coachens egen opfølgning står øverst og som rækkens note; kontrollen ligger under "⋯".
  const model = athleteOverviewModel(context).map(row => row.note ? row : { ...row, note: (laest && laestNote(laest[row.athlete.id])) || sidstNote(sidst?.[row.athlete.id]) || row.note })
  const byId = new Map(model.map(row => [row.athlete.id, row]))
  const sorted = foelgOp ? sortFollowUps(model.map(row => row.athlete), foelgOp.marks).map(a => { const note = foelgOpNote(foelgOp, a.id); return note ? { ...byId.get(a.id), note } : byId.get(a.id) }) : model
  const all = samlHusstande(sorted, husstande)
  if (!all.length) return null
  const needle = query.trim().toLocaleLowerCase('da')
  const rows = all.filter(row => row.athlete.name.toLocaleLowerCase('da').includes(needle))
  const canOpen = typeof openProfile === 'function'
  const field = { font: 'inherit', color: '#edeae2', background: '#1c1c18', border: '1px solid #77776b', borderRadius: 8, minHeight: 44 }
  // Mærker, program, seneste pas og atletens øvrige tal: alt det, der før stod på hver række.
  const flere = row => {
    const facts = [row.program, row.lastSession, row.competition].filter(Boolean)
    // 4394: med koblingskontrollen står "Kost koblet med" i kontrollen; husstandslinjen gentages ikke.
    const husstandLinje = !kostKobling && husstandTekst(husstande?.get?.(row.athlete.id))
    const extra = [husstandLinje && h('p', { key: 'husstand', 'data-u11-husstand': row.athlete.id, style: { margin: '0 0 6px', color: '#b9b4a8' } }, husstandLinje),
      ...(typeof details === 'function' ? details(row.athlete)?.filter(Boolean) ?? [] : [])].filter(Boolean)
    if (!row.marks.length && !row.badge && !facts.length && !extra.length && !foelgOp && !kostKobling) return null
    return flereToggle(row.athlete.id, row.athlete.name, [
      // Ordre 4394: coachen kobler kosten bag scenen (Kobl kost med / Fjern kobling) under ⋯.
      kostKobling && h(KostKoblingKontrol, { key: 'kost-kobling', athlete: row.athlete, athletes: all.map(r => r.athlete), husstand: husstande?.get?.(row.athlete.id) ?? null, kobling: kostKobling }),
      (row.marks.length > 0 || row.badge) && h('div', { key: 'maerker', style: { display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', margin: '0 0 6px' } },
        ...row.marks.map(mark => h('span', { key: mark.text, 'data-u11-status': mark.text, style: { ...tones[mark.tone], fontSize: 13, padding: '2px 10px', borderRadius: 999 } }, mark.text)),
        row.badge && h('span', { key: 'badge', 'data-u11-maerke': row.badge.tone, style: { ...tones[row.badge.tone], fontSize: 13, padding: '2px 10px', borderRadius: 999 } }, row.badge.text)),
      facts.length > 0 && h('p', { key: 'fakta', style: { margin: '0 0 6px', color: '#b9b4a8' } }, facts.join(' · ')),
      ...extra,
      foelgOp && h(FollowUpControl, { key: 'foelg-op', athlete: row.athlete, athletes: all.map(r => r.athlete), followUp: foelgOp })])
  }
  const list = h('ul', { style: { listStyle: 'none', padding: 0, margin: 0 } }, ...rows.map(row => {
    const more = flere(row)
    // Ordre 4309: ubesvaret video står som et lille mærke under rækken, så coachen ikke skal åbne ⋯; uden video intet.
    // Ordre 4317: mærket er atletkortets videolinje over folden, med samme ord som Kræver dig ("Video venter på feedback · 14. dec").
    const venter = typeof video === 'function' ? video(row.athlete) : null
    const kanVideo = typeof onOpenVideo === 'function'
    // Ordre 4374: "Fremgang" står som egen knap under rækken; atletkortet får samme kant som med videoknappen.
    const medFremgang = fremgang != null && fremgang !== false
    // Ordre 4408: "Månedsrapport" står under "Fremgang"; coachen skriver en kort kommentar og sender til atleten.
    const medRapport = !!rapport?.client
    const kort = venter || medFremgang || medRapport
    const hoejre = more ? (canOpen ? 108 : 52) : (canOpen ? 60 : 12)
    const raekkePadding = `6px ${hoejre}px 6px 12px`
    const raekkeKnap = h('button', {
      type: 'button', disabled: !canOpen, 'data-u11-atlet': row.athlete.id,
      'aria-label': `Åbn programmet for ${row.athlete.name}`,
      onClick: canOpen ? () => openProfile(row.athlete, 'program', 'list') : undefined,
      style: { display: 'flex', alignItems: 'center', gap: 10, width: '100%', boxSizing: 'border-box', minHeight: 48, margin: kort ? 0 : '0 0 4px', padding: raekkePadding,
        font: 'inherit', color: '#edeae2', background: kort ? 'transparent' : '#1c1c18', border: kort ? 0 : '1px solid #414139', borderRadius: 10,
        textAlign: 'left', cursor: canOpen ? 'pointer' : 'default' } },
    h('span', { 'data-u11-prik': row.prik, title: PRIK[row.prik].text, 'aria-hidden': true,
      style: { flex: 'none', width: 10, height: 10, borderRadius: 999, background: PRIK[row.prik].color } }),
    h('strong', { style: { flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 } }, row.athlete.name),
    row.enkel && h('span', { 'data-u11-enkel': row.athlete.id, title: 'Ser den forenklede app',
      style: { flex: 'none', ...tones.calm, fontSize: 12, padding: '1px 8px', borderRadius: 999 } }, 'Enkel'),
    // 4191: familien står samlet; mærket siger, hvem de hører sammen med (hele linjen under ⋯).
    husstande?.get?.(row.athlete.id) && h('span', { 'data-u11-familie': row.athlete.id, title: husstandTekst(husstande.get(row.athlete.id)),
      style: { flex: 'none', ...tones.calm, fontSize: 12, padding: '1px 8px', borderRadius: 999 } }, 'Familie'),
    row.note && h('span', { 'data-u11-note': row.athlete.id, style: { flex: '0 1 55%', minWidth: 0, color: '#b9b4a8', fontSize: 14, textAlign: 'right',
      whiteSpace: 'normal', overflowWrap: 'break-word' } }, row.note))
    // Ordre 4315: mærket står inde i rækkens kant (under navnet), som søskende til rækkeknappen, så der ikke er knap i knap.
    // Ordre 4330: 4315 og 4317 tegnede samme mærke; ét mærke med 4317s ord og data-coach-atletkort-video, på 4315s plads i rækken.
    // Ordre 4424: har atleten valgt næste uges retter, og hvad ønsker atleten? Én linje i kortet; intet uden data.
    const valgLinje = kostValg?.[row.athlete.id] && h('p', { 'data-coach-kost-valg': row.athlete.id,
      style: { margin: '0 12px 8px', color: '#b9b4a8', fontSize: 14, overflowWrap: 'anywhere' } }, kostValg[row.athlete.id])
    // Ordre 4425: hvordan atleten har tilpasset dagene de sidste 7 dage; detaljerne bag ét tryk.
    const variation = kostVariation?.[row.athlete.id]
    const variationLinje = variation && h('details', { 'data-coach-kost-variation': row.athlete.id, style: { margin: '0 12px 8px', color: '#b9b4a8', fontSize: 14 } },
      h('summary', { style: { cursor: 'pointer', minHeight: 32, overflowWrap: 'anywhere' } }, `Kost denne uge: ${variation.linje}`),
      h('ul', { style: { margin: '4px 0 0', paddingLeft: 18 } }, ...variation.detaljer.map((d, i) => h('li', { key: i }, d))))
    const videoMaerke = venter && h('button', { type: 'button', 'data-coach-dine-atleter-video': row.athlete.id, 'data-coach-atletkort-video': row.athlete.id, disabled: !kanVideo,
      'aria-label': `${venter.text} fra ${row.athlete.name}, åbn videoen`, onClick: kanVideo ? () => onOpenVideo(venter.row) : undefined,
      style: { ...tones.warn, display: 'flex', alignItems: 'center', width: 'fit-content', maxWidth: 'calc(100% - 24px)', minHeight: 44, margin: '0 0 8px 12px', padding: '0 14px', font: 'inherit', fontSize: 14,
        border: '1px solid #d8b16b', borderRadius: 999, cursor: kanVideo ? 'pointer' : 'default' } }, venter.text)
    const fremgangKnap = medFremgang && h(CoachFremgangKnap, { athlete: row.athlete, ...(typeof fremgang === 'function' ? { hent: fremgang } : {}) })
    const rapportKnap = medRapport && h(CoachMaanedsRapport, { athlete: row.athlete, client: rapport.client, today: rapport.today, ...(rapport.hent ? { hent: rapport.hent } : {}), ...(rapport.send ? { send: rapport.send } : {}) })
    return h('li', { key: row.athlete.id, style: { position: 'relative' } }, kort ? h('div', { 'data-u11-kort': row.athlete.id, style: { margin: '0 0 4px', background: '#1c1c18', border: '1px solid #414139', borderRadius: 10 } }, raekkeKnap, videoMaerke, valgLinje, variationLinje, fremgangKnap, rapportKnap) : raekkeKnap,
      h(NoterKnap, { athlete: row.athlete, openProfile: canOpen ? openProfile : undefined }), more)
  }))
  return h('div', null,
    h('input', { type: 'search', value: query, 'aria-label': 'Søg efter atletnavn', placeholder: 'Søg efter atletnavn',
      onChange: event => onQueryChange?.(event.target.value),
      style: { ...field, display: 'block', boxSizing: 'border-box', width: '100%', margin: '0 0 8px', padding: '0 12px' } }),
    needle && h('p', { 'aria-live': 'polite', style: { margin: '0 0 8px', color: '#b9b4a8' } }, `${rows.length} af ${all.length}`),
    needle && h('button', { type: 'button', style: { ...field, margin: '0 0 8px', padding: '0 14px' }, onClick: () => onQueryChange?.('') }, 'Nulstil søgning'),
    rows.length === 0 && h('p', null, 'Ingen match på atletnavnet.'),
    sidstForklaring && h('p', { 'data-u11-sidst-forklaring': true, style: { margin: '0 0 8px', color: '#b9b4a8', fontSize: 14 } }, sidstForklaring),
    list)
}
