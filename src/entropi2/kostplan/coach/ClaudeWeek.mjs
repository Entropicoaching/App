import * as React from 'react'
import { claudeValgLinje, copyLastWeek, kopiBegrundelse, readClaudeWeek, sendClaudeWeek, setClaudeWeekFri } from './claudeWeekModel.mjs'
import { FRI_NIVEAUER } from '../friPulje.mjs'
import { button, primaryButton } from './formStyles.mjs'
import { ugeMikronaeringView } from './UgeMikronaering.mjs'
import { gemRetDag, retDagRaekker, retDagTotal } from './retDag.mjs'
import { usaedvanligPortion, vareLofter, holdUnderLoft, loftTekst } from '../portioner.mjs'
import { tidsrumTekst } from '../maaltidsRegler.mjs'
import { aftenLinje } from './aftenLinje4486.mjs'
import { LAEST, IKKE_LAEST } from '../../coach/laestStatus.mjs'
import FoersteUge from './FoersteUge.mjs'
import { begrundelseTekst } from './foersteUgeModel.mjs'
import NaesteUge from './NaesteUge.mjs'
import { naesteUgeValg } from './naesteUgeModel.mjs'
import KostCoachDag4445 from './KostCoachDag4445.mjs'
import KostCoachValg4436 from './KostCoachValg4436.mjs'

// U10b: "Forslag fra Claude" øverst i coachens kostplan. Ét fokus: ugens 7 dage, ét
// statusmærke og én knap. Læser kun ved visning; kun "Send uge" skriver (godkendelser).
const h = React.createElement
const tal = value => value === null ? '–' : new Intl.NumberFormat('da-DK', { maximumFractionDigits: 0 }).format(value)
const kortDato = date => new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', timeZone: 'UTC' })
  .format(new Date(`${date}T12:00:00Z`))
const maerke = { display: 'inline-block', padding: '4px 10px', borderRadius: 999, border: '1px solid currentColor', fontSize: 14 }

export function statusText(week) {
  if (week.status === 'sendt') return `Sendt ${kortDato(week.sentOn)}`
  if (week.status === 'aendret') return 'Ændret efter sending'
  // 2876: dage, der allerede er hos atleten (sendt eller aktiveret), gør ugen til mere end et rent udkast.
  const hosAtlet = week.days.filter(d => d.state === 'sendt')
  if (hosAtlet.length) return `${hosAtlet.length} af 7 dage er allerede hos atleten: ${hosAtlet.map(d => d.label).join(', ')}`
  return 'Udkast fra Claude'
}

export function seenText(week) {
  if (week.seen === 'set') return `${LAEST} ${kortDato(week.seenOn)}`
  if (week.seen === 'delvist') return `${IKKE_LAEST} (${week.seenDays} af 7 dage læst)`
  if (week.seen === 'ikke') return IKKE_LAEST
  return null
}

// 3417: en uge fra Claude, der er gået uden at blive sendt, får én kort linje.
export const missedText = week => week.missed ? `Ugen ${kortDato(week.missed.start)} til ${kortDato(week.missed.end)} blev ikke sendt.` : null
const missedLine = week => week.missed && h('p', { 'data-missed': week.missed.start, style: { margin: '0 0 8px' } }, missedText(week))

// 3834: "Start fra sidste uge" fylder næste uge med sidste uges godkendte dage som usendt udkast. Vises kun, når der
// er en sendt uge at starte fra, og ikke når den viste uge allerede er kopien. Har ugen et udkast, spørges der først.
export const visKopi = week => Boolean(week.copy) && !(week.start === week.copy.start && week.rationale === kopiBegrundelse(week.copy))
export function kopiView(week, { onKopi, kopiSpoerg = false, onKopiNej, sending = false } = {}) {
  if (!onKopi || !visKopi(week)) return null
  const { copy } = week
  const uge = `${kortDato(copy.start)} til ${kortDato(copy.end)}`
  if (kopiSpoerg) return h('div', { 'data-kopi-spoerg': copy.start, role: 'group', 'aria-label': 'Erstat udkast', style: { marginTop: 12 } },
    h('p', { style: { margin: '0 0 8px' } }, `Ugen ${uge} har allerede et udkast (${copy.drafts} af 7 dage). Erstat det med sidste uge?`),
    h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 8 } },
      h('button', { type: 'button', style: primaryButton, disabled: sending, 'data-kopi-ja': true, onClick: () => onKopi(true) }, 'Ja, erstat udkastet'),
      h('button', { type: 'button', style: button, disabled: sending, onClick: onKopiNej }, 'Nej')))
  return h('div', { 'data-kopi': copy.start, style: { marginTop: 12 } },
    h('button', { type: 'button', style: { ...button, width: '100%', minHeight: 44 }, disabled: sending, onClick: () => onKopi(false) }, 'Start fra sidste uge'),
    h('p', { style: { margin: '6px 0 0', fontSize: 14 } }, `Ugen ${uge} som usendt udkast. Intet sendes til atleten.`))
}

// 4198: dagens editor. Kun dagens måltider og gram. Gem og Fortryd står øverst (og klæber, hvor siden tillader det),
// og editoren rulles frem, når den åbner, så knapperne ses ved 390 px.
// "Flere rettelser" åbner den udfyldte kostplan-editor som før (byt fødevare, kcal og fedt, plandato).
export function retDagView(d, ret, { onRetGram, onRetGem, onRetFortryd, onRetMere } = {}) {
  const total = retDagTotal(ret.raekker)
  return h('div', { 'data-ret-panel': d.date, role: 'group', 'aria-label': `Ret ${d.label}`, style: { margin: '0 0 10px', scrollMarginTop: 72 } },
    h('div', { 'data-ret-knapper': true, style: { position: 'sticky', top: 0, zIndex: 1, background: 'Canvas', padding: '8px 0' } },
      h('p', { 'data-ret-total': true, role: 'status', style: { margin: '0 0 8px' } },
        total ? `I alt ${tal(total.kcal)} kcal · ${tal(total.protein)} g protein` : 'Skriv gram som tal.'),
      ret.error && h('p', { role: 'alert', style: { margin: '0 0 8px' } }, ret.error),
      h('div', { style: { display: 'flex', gap: 8 } },
        h('button', { type: 'button', style: { ...primaryButton, flex: 1, minHeight: 44 }, disabled: ret.saving || !total, onClick: onRetGem },
          ret.saving ? 'Gemmer…' : 'Gem'),
        h('button', { type: 'button', style: { ...button, flex: 1, minHeight: 44 }, disabled: ret.saving, onClick: onRetFortryd }, 'Fortryd'))),
    h('p', { style: { margin: '0 0 8px', fontSize: 14 } }, 'Ret gram for dagen. 0 g fjerner fødevaren. Gem sender den rettede dag til atleten.'),
    ...ret.raekker.map((meal, mi) => h('fieldset', { key: mi, style: { minWidth: 0, margin: '0 0 10px', padding: '6px 10px', border: '1px solid rgba(127,127,127,.3)', borderRadius: 8 } },
      h('legend', null, meal.name),
      ...meal.portions.map((p, pi, alle, loft = vareLofter(meal.name, alle.map(x => x.name))[pi]) => h('div', { key: pi },
        h('label', { style: { display: 'flex', alignItems: 'center', gap: 8, minHeight: 44 } },
          h('span', { style: { flex: 1, minWidth: 0 } }, p.name),
          h('input', { type: 'text', inputMode: 'decimal', value: p.grams, name: `ret-${mi}-${pi}`, disabled: ret.saving,
            'aria-label': `Gram ${p.name} i ${meal.name}`, style: { width: '5.5rem', minHeight: 44, boxSizing: 'border-box', padding: '0 8px', font: 'inherit' },
            onChange: event => onRetGram?.(mi, pi, event.currentTarget.value) }),
          h('span', { 'aria-hidden': true }, 'g')),
        // 4223: coachen bestemmer; uden for det normale spænd står blot en rolig linje under feltet.
        // 4261: over vareloftet kan tallet ikke komme (onRetGram); på loftet siger linjen hvorfor.
        loftTekst(p.name, p.grams, loft) ? h('p', { 'data-vare-loft': loft, style: { margin: '0 0 6px', fontSize: 14 } }, loftTekst(p.name, p.grams, loft))
          : usaedvanligPortion(p.name, p.grams) && h('p', { 'data-usaedvanlig': true, style: { margin: '0 0 6px', fontSize: 14, opacity: 0.8 } },
            usaedvanligPortion(p.name, p.grams)))))),
    onRetMere && h('button', { type: 'button', 'data-ret-mere': d.date, style: { ...button, margin: '0 0 10px' }, disabled: ret.saving,
      onClick: () => onRetMere(d) }, 'Flere rettelser i kostplan-editoren'))
}

// 4198: retter coachen dagen her under dagen, eller i den udfyldte editor (dage, der er forbi, eller fødevarer uden tal)?
export const retDagHer = (d, today) => !(today && d.date < today) && Boolean(retDagRaekker(d))

export function claudeWeekView(week, { onSend, onReload, onFri, onRetDag, ret = null, onRetGram, onRetGem, onRetFortryd, onRetMere, onKopi, kopiSpoerg = false, onKopiNej, sending = false, error = '', valg = '',
  aften = null, aftenSpoerg = false, onAftenSpoerg, onAftenNej } = {}) {
  const kopi = kopiView(week, { onKopi, kopiSpoerg, onKopiNej, sending })
  const aftenBrud = Boolean(aften?.brud?.length) && Boolean(onAftenSpoerg)
  if (week.state === 'empty') return h('section', { 'data-claude-week': 'empty', style: { textAlign: 'left' } },
    h('h3', null, 'Forslag fra Claude'), missedLine(week) || h('p', null, 'Intet forslag endnu.'), kopi,
    error && h('p', { role: 'alert' }, error))
  const { kcal, protein } = week.targets
  return h('section', { 'data-claude-week': week.status, style: { textAlign: 'left', overflowWrap: 'anywhere' } },
    h('h3', { style: { marginBottom: 8 } }, 'Forslag fra Claude'),
    missedLine(week),
    h('p', { style: { margin: '0 0 8px' } }, h('span', { role: 'status', 'data-status': week.status, style: maerke }, statusText(week))),
    seenText(week) && h('p', { style: { margin: '0 0 8px' } }, h('span', { role: 'status', 'data-seen': week.seen, style: maerke }, seenText(week))),
    begrundelseTekst(week) && h('p', { style: { margin: '0 0 12px' } }, begrundelseTekst(week)),
    h('p', { style: { margin: '0 0 8px', fontSize: 14 } }, `Mål ${tal(kcal)} kcal · ${tal(protein)} g protein · ugen slutter ${kortDato(week.end)}`),
    h('ul', { style: { listStyle: 'none', padding: 0, margin: 0 } }, ...week.days.map(d => h('li', { key: d.date, 'data-day': d.date,
      'data-meals': d.mealCount, style: { borderTop: '1px solid rgba(127,127,127,.3)' } },
      h('details', ret?.date === d.date ? { open: true } : null,
        h('summary', { style: { minHeight: 44, padding: '10px 0', cursor: 'pointer' } },
          `${d.label} · ${tal(d.kcal)} kcal · ${tal(d.protein)} g protein `,
          h('span', { 'aria-label': d.ok ? 'inden for målet' : 'advarsel' }, d.ok ? '✓' : '⚠')),
        ret?.date === d.date ? retDagView(d, ret, { onRetGram, onRetGem, onRetFortryd, onRetMere }) : [
          d.mealCount ? h('ul', { key: 'm', style: { paddingLeft: 18, margin: '0 0 10px' } }, ...d.meals.map((meal, i, alle) => h('li', { key: i },
            // 4417: tidsrum efter navnet (maaltidsTider), så coachen ser, at aftenen bærer mest.
            h('strong', null, meal.name), tidsrumTekst(alle, i), ': ', meal.portions.map(p => `${p.name} ${tal(p.grams)} g`).join(', '))))
            : h('p', { key: 'm' }, d.state === 'mangler' ? 'Ingen plan.' : d.unreadable ? 'Kan ikke læses.' : '0 måltider.'),
          // 2490/4198: åbner dagens egen editor lige her under dagen med dagens måltider udfyldt (se retDagHer).
          onRetDag && d.mealCount > 0 && h('button', { key: 'r', type: 'button',
            style: { ...button, margin: '0 0 10px' }, 'data-ret-dag': d.date, disabled: Boolean(ret?.saving),
            onClick: () => onRetDag(d) }, 'Ret denne dag')])))),
    ugeMikronaeringView(h, week.mikro),
    // 2137: niveau for fri kcal-pulje; protein ligger altid i basen. Kan sættes, til ugen er sendt.
    h('div', { 'data-fri-niveau': week.friPct ?? 'blandet', role: 'group', 'aria-label': 'Fri pulje', style: { marginTop: 12 } },
      h('p', { style: { margin: '0 0 6px', fontSize: 14 } },
        week.friPct === null ? 'Fri pulje: blandet mellem dagene. Vælg ét niveau.' : week.friPct ? `Fri pulje: ${week.friPct} % af dagens kcal (protein ligger i basen)` : 'Fri pulje: 0 % (helt fast)'),
      week.status !== 'sendt' && onFri && h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 8 } },
        ...FRI_NIVEAUER.map(n => h('button', { key: n, type: 'button', style: { ...button, minHeight: 44, minWidth: 44, fontWeight: week.friPct === n ? 700 : 400 },
          'aria-pressed': week.friPct === n, disabled: sending, onClick: () => onFri(n) }, `${n} %`)))),
    week.status !== 'sendt' && h('div', { style: { marginTop: 12 } },
      week.lock && h('p', { 'data-lock': true, style: { margin: '0 0 8px' } }, week.lock),
      // 4471: hvor mange retter atleten kan vælge mellem, regnet af de rækker "Send uge" skriver.
      valg && !week.lock && h('p', { 'data-valg-linje': true, style: { margin: '0 0 8px', fontSize: 14 } }, valg),
      // 4486: aftenreglen for ugen (mindst 55 % efter kl. 16, højst 2 måltider før kl. 16). Bryder en dag den, nævnes dagen,
      // og første tryk spørger; "Send alligevel" sender ugen, som den er.
      aften && !week.lock && h('div', { 'data-aften-linje': aften.brud.length ? 'brud' : 'ok', style: { margin: '0 0 8px', fontSize: 14 } },
        h('p', { style: { margin: 0 } }, aften.tekst),
        ...aften.brud.map(b => h('p', { key: b.date, 'data-aften-brud': b.date, style: { margin: '4px 0 0' } }, `⚠ ${b.tekst}`))),
      aftenBrud && aftenSpoerg ? h('div', { role: 'group', 'aria-label': 'Send alligevel', 'data-aften-spoerg': true },
        h('p', { style: { margin: '0 0 8px', fontSize: 14 } }, `${aften.brud.length === 1 ? 'Én dag bryder' : `${aften.brud.length} dage bryder`} aftenreglen. Ugen sendes, som den er.`),
        h('div', { style: { display: 'flex', gap: 8 } },
          h('button', { type: 'button', style: { ...primaryButton, flex: 1, minHeight: 44 }, disabled: sending, onClick: onSend }, sending ? 'Sender…' : 'Send alligevel'),
          h('button', { type: 'button', style: { ...button, flex: 1, minHeight: 44 }, disabled: sending, onClick: onAftenNej }, 'Fortryd')))
        : h('button', { type: 'button', style: { ...primaryButton, width: '100%' }, disabled: Boolean(week.lock) || sending,
          onClick: aftenBrud ? onAftenSpoerg : onSend }, sending ? 'Sender…' : 'Send uge til atleten')),
    kopi,
    error && h('p', { role: 'alert' }, error, onReload && ' ',
      onReload && h('button', { type: 'button', style: button, onClick: onReload }, 'Hent ugen igen')))
}

// Monteres kun med en eksplicit klient fra værten (coachens egen session).
export default function ClaudeWeek({ client, athlete, today, onRetMere }) {
  const [state, setState] = React.useState({ week: null, error: '', sending: false, kopiSpoerg: false })
  const [attempt, setAttempt] = React.useState(0)
  // 4198: den dag, coachen retter lige nu ({ date, raekker, saving, error }), eller null.
  const [ret, setRet] = React.useState(null)
  const retLive = React.useRef(null)
  retLive.current = ret
  React.useEffect(() => {
    if (ret?.date) globalThis.document?.querySelector(`[data-ret-panel="${ret.date}"]`)?.scrollIntoView?.({ block: 'start' })
  }, [ret?.date])
  React.useEffect(() => {
    let current = true
    readClaudeWeek({ client, athlete, today })
      .then(week => { if (current) setState({ week, error: '', sending: false }) },
        () => { if (current) setState({ week: null, error: 'Ugen fra Claude kunne ikke læses.', sending: false }) })
    return () => { current = false }
  }, [client, athlete?.id, athlete?.kcal_target, athlete?.protein_target, today, attempt])
  // 4471: linjen over "Send uge" hentes, når ugen er et usendt udkast; ellers står intet.
  const [valgTekst, setValgTekst] = React.useState('')
  const [aftenSpoerg, setAftenSpoerg] = React.useState(null)
  React.useEffect(() => {
    let current = true
    setValgTekst('')
    if (state.week?.state === 'ready' && state.week.status !== 'sendt' && !state.week.lock)
      claudeValgLinje({ client, athlete, today, shown: state.week }).then(t => { if (current && t) setValgTekst(t) }, () => {})
    return () => { current = false }
  }, [client, athlete?.id, today, state.week])
  if (!state.week) return h('section', { 'data-claude-week': 'loading', style: { textAlign: 'left' } },
    h('h3', null, 'Forslag fra Claude'),
    state.error ? h('p', { role: 'alert' }, state.error, ' ',
      h('button', { type: 'button', style: button, onClick: () => setAttempt(n => n + 1) }, 'Prøv igen'))
      : h('p', { role: 'status' }, 'Henter ugen…'))
  // Fund 8 (2856): intet forslag er allerede sagt af kostfanen; et tomt kort gentager det kun.
  // 4191: uden uge står i stedet "Første uge ud fra kostønskerne", der laver ugen som udkast med ét tryk.
  const foerste = state.week.state === 'empty' && h(FoersteUge, { key: 'foerste', client, athlete, today,
    onUge: week => setState({ week, error: '', sending: false, kopiSpoerg: false }) })
  if (state.week.state === 'empty' && !state.week.missed && !visKopi(state.week)) return foerste
  // 4486: aftenreglen regnes af den viste uge (kun læsning). Spørgsmålet gælder kun den uge, det blev stillet for.
  const aften = aftenLinje(state.week)
  const view = claudeWeekView(state.week, { ret, valg: valgTekst, aften, aftenSpoerg: aftenSpoerg === state.week,
    onAftenSpoerg: () => setAftenSpoerg(state.week), onAftenNej: () => setAftenSpoerg(null), sending: state.sending, error: state.error, onReload: () => setAttempt(n => n + 1),
    onRetDag: d => {
      if (state.sending || retLive.current?.saving) return
      if (retDagHer(d, today)) setRet({ date: d.date, raekker: retDagRaekker(d), saving: false, error: '' })
      else { setRet(null); onRetMere?.(d) }
    },
    onRetMere: onRetMere && (d => { if (!retLive.current?.saving) { setRet(null); onRetMere(d) } }),
    onRetGram: (mi, pi, value) => setRet(r => r && !r.saving ? { ...r, error: '', raekker: r.raekker.map((meal, m) => m !== mi ? meal
      // 4261: et tal over vareloftet rettes til loftet (fx 400 g havregryn bliver 100 g).
      : { ...meal, portions: meal.portions.map((p, i) => i !== pi ? p
        : { ...p, grams: holdUnderLoft(value, vareLofter(meal.name, meal.portions.map(x => x.name))[i]) }) }) } : r),
    onRetFortryd: () => setRet(r => r?.saving ? r : null),
    onRetGem: async () => {
      const r = retLive.current, dag = state.week.days.find(d => d.date === r?.date)
      if (!r || r.saving || !dag) return
      setRet({ ...r, saving: true, error: '' })
      try {
        await gemRetDag({ client, athlete, dag, raekker: r.raekker })
        // Dagen læses igen, så den viser de gemte tal; editoren lukker.
        const week = await readClaudeWeek({ client, athlete, today }).catch(() => null)
        if (week) setState(s => ({ ...s, week, error: '' }))
        else setAttempt(n => n + 1)
        setRet(null)
      } catch (error) {
        setRet({ ...r, saving: false, error: error?.message || 'Dagen kunne ikke gemmes. Prøv igen.' })
      }
    },
    kopiSpoerg: state.kopiSpoerg, onKopiNej: () => setState(s => ({ ...s, kopiSpoerg: false })),
    onKopi: async ja => {
      if (state.sending) return
      if (state.week.copy.drafts && !ja) return setState(s => ({ ...s, kopiSpoerg: true, error: '' }))
      setState(s => ({ ...s, sending: true, error: '' }))
      try {
        const { week } = await copyLastWeek({ client, athlete, today, shown: state.week.copy, overwrite: ja === true })
        setState({ week, error: '', sending: false, kopiSpoerg: false })
      } catch (error) {
        setState(s => ({ ...s, sending: false, kopiSpoerg: false, error: error?.message || 'Ugen kunne ikke kopieres. Prøv igen.' }))
      }
    },
    onFri: async pct => {
      if (state.sending || state.week.friPct === pct) return
      setState(s => ({ ...s, sending: true, error: '' }))
      try {
        const { week } = await setClaudeWeekFri({ client, athlete, today, shown: state.week, pct })
        setState({ week, error: '', sending: false })
      } catch (error) {
        setState(s => ({ ...s, sending: false, error: error?.message || 'Niveauet kunne ikke gemmes. Prøv igen.' }))
      }
    }, onSend: async () => {
    if (state.sending || state.week.lock) return
    setState(s => ({ ...s, sending: true, error: '' }))
    try {
      const { sent } = await sendClaudeWeek({ client, athlete, today, shown: state.week })
      setState({ week: sent, error: '', sending: false })
    } catch (error) {
      setState(s => ({ ...s, sending: false, error: error?.message || 'Ugen kunne ikke sendes. Prøv igen.' }))
    }
  } })
  if (state.week.state === 'empty') return h(React.Fragment, null, view, foerste)
  // 4445: under ugen står pr. dag, hvad atleten tilpassede (kost_dag_afvigelser_v1); ingen afvigelser eller ingen tabel: intet.
  // 4455: ved siden af står atletens valgte retter og ønsker ("vil ikke have"), kun læsning; uden valgtabellerne intet.
  const valgOgOensker = h(KostCoachValg4436, { key: 'valg-4455', client, athlete, today })
  const dage = state.week.state === 'ready' && h(KostCoachDag4445, { client, athlete, fra: state.week.start })
  // 4382: er ugen sendt, og intet ligger fra næste mandag, står "Generér næste uge" øverst; Start fra sidste uge står under ugen.
  const valg = naesteUgeValg(state.week, today)
  return valg ? h(React.Fragment, null, h(NaesteUge, { key: `naeste-${valg.start}`, client, athlete, today, valg,
    onUge: week => { setRet(null); setState({ week, error: '', sending: false, kopiSpoerg: false }) } }), view, valgOgOensker, dage)
    : h(React.Fragment, null, view, valgOgOensker, dage)
}
