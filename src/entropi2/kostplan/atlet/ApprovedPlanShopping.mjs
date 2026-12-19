import { createElement as h, useLayoutEffect, useMemo, useState } from 'react'
import { createApprovedShopping } from './approvedShoppingController.mjs'
import { danskDato, shoppingWindow, preparationSuffix, shoppingNumber, shoppingItemText, maxShoppingText } from './approvedShoppingModel.mjs'
import { indkoebOverskrift } from '../kunIndkoeb4419.mjs'
import { lineBought, rowTekst, shoppingLines, indkoebAntal } from './shoppingGroups.mjs'
import { printShoppingList } from '../../nutrition/indkoeb/print.mjs'
import { laesFaellesAftensmad, vedFaellesMaaltid } from '../faelles/faellesKlient.mjs'
import HusstandIndkoeb from './HusstandIndkoeb4394.mjs'
import { valgetsDage, vedValg } from './vaelgModel4424.mjs'

const control = { minHeight: 44, font: 'inherit', maxWidth: '100%', whiteSpace: 'normal', background: '#1c1c18', color: '#edeae2', border: '1px solid #414139', borderRadius: 8, padding: '8px 14px' }
const vaelgDage = 'Vælg kalenderdage. Alle godkendte måltider og portioner for hver valgt dag tælles med. Mængderne gælder den angivne tilberedning; der omregnes ikke til råvarer.'
const line = item => `${item.names.join(' / ')}: ${shoppingNumber(item.grams)} g.${preparationSuffix(item.preparation)}`
// 3954: danskDato ender på punktum ("15. dec."); sætningens eget punktum må ikke fordobles.
const datoListe = dates => dates.map(danskDato).join(', ').replace(/[.]$/, '')
const currentDayMatches = scope => {
  try { return !scope.currentDay || scope.currentDay() === scope.today } catch { return false }
}

// 4233 (Marc 15. dec.: indkøbslisten skal være "noget man kan hente efter behov"): på atletens Kost står listen lukket
// som én knap med antal varer; listen tegnes først ved tryk. Antallet er hele listens varer for de valgte dage.
// 4462: tæller listen andre dage end valgets dage (Færdig), siger knappen det.
const andreEndValg = s => s?.valgDage?.length > 0 && (s.dates.some(d => !s.valgDage.includes(d)) || s.valgDage.some(d => !s.dates.includes(d)))
export const indkoebKnapTekst = s => s?.complete && Array.isArray(s.result?.items)
  ? `Indkøb (${indkoebAntal(s.result.items)} ${indkoebAntal(s.result.items) === 1 ? 'vare' : 'varer'}${andreEndValg(s) ? ', også andre dage' : ''})`
  : s?.phase === 'loading' ? 'Indkøb (henter…)' : 'Indkøb'

// 4462 (Marc 18. dec. kl. 20:41: kosten "forvirrer" en atlet): Indkøb tæller som standard valgets dage, som Færdig.
// Er der valgt andre dage, står det, hvilke; null uden valg.
export function valgDageNote(s) {
  const valg = s?.valgDage ?? []
  if (!valg.length || !Array.isArray(s?.dates)) return null
  const andre = s.dates.filter(d => !valg.includes(d)), mangler = valg.filter(d => !s.dates.includes(d))
  if (!andre.length && !mangler.length) return `Samme dage som dine valgte retter: ${datoListe(valg)}.`
  return [andre.length && `Også andre dage end dine valgte retter: ${datoListe(andre)}.`,
    mangler.length && `Dine valgte retter gælder også: ${datoListe(mangler)}, som ikke er med.`].filter(Boolean).join(' ')
}

// 4491: status i hverdagssprog (ingen "Mangler at købe: 11 af 11"): ingen købt, nogle købt, alt købt, ental.
export const indkoebStatusTekst = (antal, koebt) => koebt >= antal ? 'Alt er købt'
  : koebt > 0 ? `${koebt} af ${antal} købt` : `Køb ${antal} ${antal === 1 ? 'vare' : 'varer'}`
export const indkoebKnapSkjult = s => Boolean(s?.complete) && Array.isArray(s.result?.items) && s.result.items.length === 0

// 4293: varelinjer pr. afdeling. Rækkens plads (første vare) skelner linjer med ens tekst; ét tryk krydser alle linjens varer.
function varerListe(grupper, navn, s, controller) {
  return h('ul', { 'aria-label': navn, style: { listStyle: 'none', padding: 0, margin: 0 } }, ...grupper.filter(g => g.lines.length).map(g => h('li', { key: g.afdeling, 'data-shopping-afdeling': g.afdeling },
    h('h3', { style: { color: '#edeae2', fontSize: '1rem', margin: '12px 0 2px' } }, g.afdeling),
    h('ul', { 'aria-label': g.afdeling, style: { listStyle: 'none', padding: 0, margin: 0 } }, ...g.lines.map(line => {
      const checked = lineBought(line, s.purchases.bought), tekst = rowTekst(line)
      const itemLabel = `${tekst} Vare ${line.indexes[0] + 1} af ${s.result.items.length}.`
      return h('li', { key: line.key, 'data-shopping-index': line.indexes[0], style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBlock: 2 } },
        h('button', { type: 'button', role: 'checkbox', 'aria-checked': checked, 'aria-label': `Købt: ${itemLabel}`,
          style: { ...control, minWidth: 44, padding: '4px 10px' }, onClick: () => controller.markBoughtMany(line.indexes, !checked, s.result) }, checked ? '☑' : '☐'),
        h('div', { style: { flex: '1 1 16rem', minWidth: 0, maxWidth: '100%' } },
          h('span', { style: checked ? { textDecoration: 'line-through', opacity: 0.6 } : undefined }, tekst)))
    })))))
}

export default function ApprovedPlanShopping(props) {
  if (props.enabled !== true || props.readOnly === true) return null
  return h(ShoppingSession, props)
}

// 4165: husstand=true læser husstandens fælles aftensmad; de dage står eget aftensmåltid ikke på listen.
// 4394: samlet=true lægger husstandens samlede liste (coachens kobling) bag samme Indkøb-tryk.
function ShoppingSession({ athleteId, today, client, currentDay, clipboard, storage, husstand = false, samlet = false, foldet: efterBehov = false, taet = false }) {
  const [aaben, setAaben] = useState(false)
  const scope = useMemo(() => ({ athleteId, today, client, currentDay, storage, husstand }), [athleteId, today, client, currentDay, storage, husstand])
  const [record, setRecord] = useState(null)
  const [allBought, setAllBought] = useState(null)
  useLayoutEffect(() => {
    let active = true, controller
    try {
      controller = createApprovedShopping({ enabled: true, athleteId, today, client, storage,
        // 4462: på Kost i dag er standardvalget valgets dage (samme dage som Færdig).
        ...(efterBehov === true ? { valgDage: () => valgetsDage({ client, athleteId, today }) } : {}),
        ...(husstand === true ? { faellesAftensmad: valgte => laesFaellesAftensmad(client, valgte) } : {}),
        isCurrent: () => active && currentDayMatches(scope) })
    } catch { setRecord({ scope, controller: null }); return undefined }
    const update = () => setRecord({ scope, controller, snapshot: controller.snapshot() })
    const unsubscribe = controller.subscribe(update)
    // 4170: vælges eller fjernes en fælles aftensret, hentes indkøbsgrundlaget igen straks (samme som knappen).
    const stopFaelles = husstand === true ? vedFaellesMaaltid(c => { if (active && c === client) void controller.load() }) : () => {}
    // 4462: et nyt valg af ret ændrer listen; hentes igen straks, så knappen og Færdig tæller det samme.
    const stopValg = vedValg(c => { if (active && c === client) void controller.load() })
    update(); void controller.load()
    return () => { active = false; stopFaelles(); stopValg(); unsubscribe(); controller.dispose() }
  }, [scope, athleteId, today, client, storage, husstand, efterBehov])
  const matches = record?.scope === scope && currentDayMatches(scope)
  const controller = matches ? record.controller : null, s = controller ? record.snapshot : null
  // 3966: knapperne bygges af samme base som controlleren (planugens første dag, hvis den starter efter i dag).
  const dates = shoppingWindow(s?.base ?? today).filter(date => !s?.outside?.includes(date))
  // Ordre 1546: uden aktiv kostplan står beskeden kun øverst på Kost; indkøb foldes ind.
  const foldet = s?.phase === 'no-plan'
  // 4264: en komplet liste med 0 varer giver ingen knap.
  if (efterBehov && !aaben && indkoebKnapSkjult(s)) return null
  // 4418: taet = knappen står i I dag ved siden af Ugen, uden egen margen.
  if (efterBehov && !aaben) return h('div', { 'data-indkoeb-knap': '', style: { padding: taet ? 0 : '0 16px 8px' } },
    h('button', { type: 'button', style: control, 'aria-expanded': false, onClick: () => setAaben(true) }, indkoebKnapTekst(s)))
  // 4293: i butikken står varerne øverst lige under Luk indkøb; dage, kopiér og print følger efter listen.
  const forrest = efterBehov && s?.complete === true
  const varer = () => {
    if (!s?.complete) return null
    // 3954: afdelinger som i skillens liste, kogte varer i tørvægt, kompakte rækker. Købt-markeringen bruger varens plads i result.items.
    // 4293: én linje pr. vare med samlet mængde; ét tryk krydser linjen af, og den falder ned i den sammenfoldede "I kurven".
    const grupper = shoppingLines(s.result.items), koebt = line => lineBought(line, s.purchases.bought)
    const iKurven = grupper.flatMap(g => g.lines).filter(koebt).length
    return h('div', { key: 'varer', 'data-shopping-varer': '' },
      h('p', { role: 'status' }, indkoebStatusTekst(s.result.items.length, s.purchases.bought.length)),
      varerListe(grupper.map(g => ({ ...g, lines: g.lines.filter(l => !koebt(l)) })), 'Samlet bruttobehov', s, controller),
      iKurven > 0 && h('details', { 'data-i-kurven': '', style: { marginBlock: 8 } },
        h('summary', { style: { ...control, cursor: 'pointer' } }, `I kurven (${iKurven})`),
        varerListe(grupper.map(g => ({ ...g, lines: g.lines.filter(koebt) })), 'I kurven', s, controller)))
  }
  const overskrift = indkoebOverskrift(s?.uge ?? [])
  const krop = (...born) => foldet ? [h('details', { key: 'indkoeb-foldet' },
    h('summary', { style: { minHeight: 44, cursor: 'pointer', color: '#edeae2' } }, overskrift), ...born)] : born
  return h('section', { 'aria-label': 'Indkøb fra kostplanen', style: { padding: 16, width: '100%', maxWidth: '42rem', boxSizing: 'border-box', overflowWrap: 'anywhere', textAlign: 'left' } },
    efterBehov && h('button', { type: 'button', style: control, 'aria-expanded': true, onClick: () => setAaben(false) }, 'Luk indkøb'),
    // 4419: overskriften siger, hvilken uge listen gælder (den sendte uge, som Kost også viser).
    !foldet && h('h2', { style: { color: '#edeae2' } }, overskrift),
    forrest && varer(),
    samlet === true && h(HusstandIndkoeb, { key: 'husstand', client, athleteId, today }),
    ...krop(
    // 3170: skærmen forklarer bruttobehov i atletens ord; kopiteksten (grossLabel) er uændret.
    h('p', null, 'Bruttobehov: hele mængden til de valgte dage. Det, du har hjemme, er ikke trukket fra.'),
    // Ordre 2127: forklaringen står åben, mens der ikke er nogen liste; med en liste ligger den foldet i "Om listen".
    !s?.complete && h('p', null, vaelgDage),
    h('fieldset', null, h('legend', null, 'Dage til indkøb'),
      // 2373: hele ugen med ét tryk.
      h('button', { type: 'button', style: control, disabled: !controller,
        onClick: () => void controller?.choose(dates) }, 'Hele ugen'),
      ...dates.map(date => h('label', { key: date, style: { display: 'inline-flex', alignItems: 'center', gap: 4, minHeight: 44, marginRight: 12 } },
        h('input', { type: 'checkbox', 'aria-label': `Indkøb ${danskDato(date)}`, checked: s?.dates.includes(date) ?? false,
          disabled: !controller,
          onChange: event => {
            const before = controller?.snapshot().dates ?? []
            const selected = event.currentTarget.checked ? [...new Set([...before, date])] : before.filter(d => d !== date)
            void controller?.choose(selected)
          } }), danskDato(date)))),
    !s && h('p', { role: 'status' }, 'Indkøbsgrundlaget er ikke tilgængeligt for den aktuelle atlet og dag.'),
    s && h('div', { 'aria-live': 'polite', 'data-shopping-complete': String(s.complete) },
      h('p', null, `Valgte dage: ${datoListe(s.dates) || 'ingen'}.`),
      valgDageNote(s) && h('p', { role: 'note', 'data-indkoeb-valgdage': andreEndValg(s) ? 'andre' : 'samme' }, valgDageNote(s)),
      s.complete && s.result.days.some(d => d.faellesAftensmad) && h('p', { role: 'note', 'data-faelles-aftensmad': '' },
        `Fælles aftensmad i husstanden ${s.result.days.filter(d => d.faellesAftensmad).map(d => danskDato(d.date)).join(', ')}: dit eget aftensmåltid de dage er ikke med. Den fælles aftensmad står på den fælles indkøbsliste under Fælles.`),
      s.phase === 'loading' && h('p', { role: 'status' }, 'Henter godkendte planer… Listen er ufuldstændig.'),
      s.phase === 'empty-selection' && h('p', null, 'Vælg mindst én dag.'),
      s.phase === 'no-plan' && h('p', { role: 'status' }, 'Indkøbslisten laves ud fra planen, når din coach har aktiveret den.'),
      s.affected.length > 0 && h('div', { role: s.phase === 'loading' ? 'status' : 'alert' },
        h('p', null, 'Listen er ufuldstændig. Berørte datoer:'),
        h('ul', null, ...s.affected.map(d => h('li', { key: d.date }, `${danskDato(d.date)}: ${d.reason}.`)))),
      h('button', { type: 'button', style: control, onClick: () => controller.load() }, 'Hent indkøbsgrundlag igen'),
      s.complete && h('div', null,
        // Ordre 2127: forklaringer og versionslinjer er foldet, ikke fjernet; advarslen om lokal lagring står åbent.
        h('details', null,
          h('summary', { style: { ...control, cursor: 'pointer' } }, 'Om listen: dage, versioner og måltider'),
          h('p', null, vaelgDage),
          h('p', null, 'Alle valgte datoer er læst fra godkendte versioner. Listen angiver grambehov, ikke dokumenteret næringsdækning.'),
          // 4001: danskDato ender på punktum; "dec.. Måltider" må ikke opstå.
          ...s.result.days.map(d => h('p', { key: d.date },
            `${danskDato(d.date)}: version ${d.versionNumber} (${d.versionId}), gældende fra ${datoListe([d.effectiveFrom])}. Måltider: ${d.mealNames.join(', ')}.`)),
          h('p', null, 'Købt-markeringer er kun lokale i denne browser på denne enhed. De registrerer ikke spist mad, bekræfter ikke lager, reducerer ikke grambehov og synkroniseres ikke til coachen.'),
          s.purchases.persistent && h('p', { role: 'status' }, 'Markeringer gemmes lokalt ved ændring. Kopiering medtager altid hele bruttolisten.'),
          // Ordre 2380: forklaringen til Kopiér-knapperne ligger her, så knapperne står øverst uden tekst imellem.
          h('p', null, 'Den korte liste indeholder datoer, varer, gram og tilberedning. Kopiér indkøbsliste medtager også alle kilder og godkendte versioner.')),
        !s.purchases.persistent && h('p', { role: 'status' }, 'Lokal lagring er ikke tilgængelig eller kunne ikke bekræftes. Markeringer gælder kun i denne åbne visning. Kopiering medtager altid hele bruttolisten.'),
        h('button', { type: 'button', style: s.copyPending ? { ...control, opacity: 0.6 } : control, disabled: s.copyPending, onClick: () => controller.copy(clipboard, s.result) }, 'Kopiér indkøbsliste'),
        h('button', { type: 'button', style: s.copyPending ? { ...control, opacity: 0.6 } : control, disabled: s.copyPending,
          onClick: () => controller.copyCompact(clipboard, s.result) }, 'Kopiér kort indkøbsliste'),
        s.compactCopyStatus === 'pending' && h('p', { role: 'status' }, 'Kopierer kort indkøbsliste…'),
        s.compactCopyStatus === 'copied' && h('p', { role: 'status' }, 'Kort indkøbsliste kopieret.'),
        s.compactCopyStatus === 'failed' && h('div', null,
          h('p', { role: 'alert' }, 'Kopiering af den korte liste kunne ikke bekræftes. Markér og kopiér den korte tekst nedenfor.'),
          h('label', null, 'Kort indkøbsliste til manuel kopiering',
            h('textarea', { readOnly: true, value: s.compactCopyText, rows: 8, maxLength: maxShoppingText,
              onFocus: event => event.currentTarget.select?.(),
              style: { width: '100%', maxHeight: '16rem', boxSizing: 'border-box' } }))),
        s.copyStatus === 'pending' && h('p', { role: 'status' }, 'Kopierer…'),
        s.copyStatus === 'copied' && h('p', { role: 'status' }, 'Kopieret.'),
        s.copyStatus === 'failed' && h('div', null,
          h('p', { role: 'alert' }, 'Kopiering kunne ikke bekræftes. Prøv igen, eller markér og kopiér teksten nedenfor.'),
          h('label', null, 'Indkøbsliste til manuel kopiering',
            h('textarea', { readOnly: true, value: s.copyText, rows: 8, maxLength: maxShoppingText,
              onFocus: event => event.currentTarget.select?.(),
              style: { width: '100%', maxHeight: '16rem', boxSizing: 'border-box' } }))),
        !forrest && varer(),
        h('button', { type: 'button', style: control, onClick: () => {
          const items = shoppingLines(s.result.items).flatMap(g => g.lines).filter(l => !lineBought(l, s.purchases.bought)).map(l => ({ name: l.visning.navn, text: rowTekst(l) }))
          setAllBought(!items.length && s.purchases.bought)
          if (items.length) printShoppingList({ title: 'Indkøb fra kostplanen', subtitle: `Dage: ${datoListe(s.dates)}. Kogte varer er regnet om til tørvægt.`, items })
        } }, 'Print indkøbsliste'),
        // 3713: Print svarer altid.
        allBought === s.purchases.bought && h('p', { role: 'status' }, 'Alt er købt, intet at printe.'),
        // Ordre 2380: alle kilder og varegrundlag samlet bag ét lukket "Kilder"; intet indhold fjernet.
        h('details', { 'data-shopping-kilder': '' },
          h('summary', { style: { ...control, cursor: 'pointer' } }, 'Kilder'),
          h('p', null, 'Kilde og varegrundlag for hver vare på listen.'),
          h('ul', { 'aria-label': 'Kilde og varegrundlag pr. vare', style: { paddingLeft: 20 } }, ...s.result.items.map(item =>
            h('li', { key: item.key, style: { marginBlock: 8 } },
              h('strong', null, line(item)),
              h('p', { style: { margin: '4px 0 0' } }, shoppingItemText(item))))))))))
}
