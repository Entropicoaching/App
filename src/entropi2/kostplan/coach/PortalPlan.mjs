import { antalOrd } from '../../antalOrd.mjs'
import * as React from 'react'
import PlanActivation from './activation.mjs'
import MealDraftImport from './MealDraftImport.mjs'
import PlanDayOverview from './PlanDayOverview.mjs'
import UgeOverblik from '../atlet/UgeOverblik.mjs'
import ClaudeWeek from './ClaudeWeek.mjs'
import UgeOpskrifter from './UgeOpskrifter.mjs'
import { openPortalPlan } from './portalModel.mjs'
import { coachPlanView, recipeChoice } from './view.mjs'
import { FOODS } from '../foedevarer/index.mjs'
import { loadCoachFoods } from '../foedevarer/frida55Loader.mjs'
import { loadExtendedCoachFoods, checkedExtendedCoachFoods } from '../foedevarer/frida55ExtendedLoader.mjs'
import { identifier, day, planDate, number, catalogFoods } from './model.mjs'
import { recipeItems, portalNutritionReport } from './connections.mjs'
import { nutritionReportView } from '../rapport/reportView.mjs'
import KostJustering from '../justering/KostJustering.mjs'
import { portalAdjustment, choosePortalAdjustment } from './adjustment.mjs'
import { control, button, primaryButton, formCss } from './formStyles.mjs'
import { profileCalculation } from './gramPlan.mjs'
import { vareLofter, holdUnderLoft, loftTekst } from '../portioner.mjs'
import { planContextView } from './planContextView.mjs'
import { antalTilGenerer, anbefalTekst } from '../maaltidsRegler.mjs'
import { husKobling, kobletKcal, kobletValg, laesAften, gemAften, kobletKandidater, fordelingOk } from '../kobletAften4420.mjs'
import { laesCoachHusstande } from '../praeferencer/praefKlient.mjs'
import { activeReportScope, startActiveReport, activeReportView } from './activeReport.mjs'

const h = React.createElement
const meals = ['Morgenmad', 'Frokost', 'Aftensmad']
// 4298 (Marc 15. dec.: "oplever stadig der er urealtiske måltider"): coachen kan vælge 3 til 6 måltider ved Generér;
// mellemmåltiderne lægges ind som tomme måltider, og generatoren holder antallet. Intet valg giver Generér som før.
const ANTAL_NAVNE = { 3: meals, 4: ['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad'],
  5: ['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad', 'Mellemmåltid 2'],
  6: ['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad', 'Mellemmåltid 2', 'Mellemmåltid 3'] }
const medAntal = (template, antal) => !ANTAL_NAVNE[antal] ? template : ANTAL_NAVNE[antal].map((name, i) =>
  template.find(meal => meal.name === name) ?? { id: `meal-${meals.length + i}`, name, items: [] })
// 4321: editorens rækker som skabelon til Generér (start()); tomme rækker tæller ikke i gramgeneratoren.
// KONTROL 4319: efter en aktiveret dag med 3 måltider udfylder "Ret denne dag" editoren med dagens varer på ±20 %; med
// valgt antal måltider blev de stående og låste 3.000 kcal til 2.532. Vælger coachen antal, tæller dagens urørte rækker
// (fraDag) ikke som coachens valg, så Generér bygger som første gang; rækker, coachen har rettet eller tilføjet, bliver.
export function forslagSkabelon(rows, antal, gramGenerator) {
  const nyDag = gramGenerator && Boolean(ANTAL_NAVNE[antal])
  const template = rows.map((items, index) => ({ id: `meal-${index}`, name: meals[index],
    items: (gramGenerator ? items.filter(item => !(item.foodId === ''
      && (item.minGrams ?? '') === '' && (item.maxGrams ?? '') === '') && !(nyDag && item.fraDag)) : items)
      .map(({ fraDag, ...item }) => item) }))
  return gramGenerator ? medAntal(template, antal) : template
}
// 4321: en række, coachen retter, er coachens eget valg og mister fraDag.
export const retVare = (item, key, value) => {
  const { fraDag, ...rest } = item
  return { ...rest, [key]: value }
}
const foods = catalogFoods(FOODS)
// 4261: vareloftet for skabelonens rækker i ét måltid (tom fødevare har intet loft).
const skabelonLofter = (mi, items) => vareLofter(meals[mi], items.map(item => FOODS.find(food => food.id === item.foodId)?.name ?? ''))

// 3473: planen har kun gram pr. portion; generatoren kraever min/max i trin paa 5 g, saa grænserne er +-20 % rundet ud.
// Min og max faar hver sin vaerdi, ogsaa for gram der ikke gaar op i 5 (fx 87 g), saa "Generér" kan ramme malet.
function graenser(grams) {
  const g = Number(grams)
  const min = Math.min(1000, Math.max(5, Math.floor(g * 0.8 / 5) * 5))
  const max = Math.min(1000, Math.max(min + 5, Math.ceil(g * 1.2 / 5) * 5))
  return { minGrams: String(Math.min(min, max - 5)), maxGrams: String(max) }
}

// 3473: "Ret denne dag" genopbygger editoren. Under gemning eller aktivering sker intet; med ugemte rettelser skal coachen sige ja.
export function retDagTilladt(live, spoerg) {
  if (!live) return true
  if (live.busy || live.activationPending) return false
  if (!live.dirty) return true
  return typeof spoerg === 'function' && spoerg('Du har ugemte rettelser i kostplanen. Vil du kassere dem og rette denne dag?') === true
}

// 2490: en sendt dags måltider som editorens rækker, så ét måltid kan rettes uden at bygge dagen forfra.
// Kun når dagen har højst tre måltider og alle fødevarer findes i editorens katalog; ellers står editoren tom som før.
export function dagTilRaekker(dag) {
  const ids = new Set(FOODS.map(food => food.id))
  const maaltider = dag?.meals
  if (!Array.isArray(maaltider) || !maaltider.length || maaltider.length > meals.length) return null
  // 4321: fraDag markerer en række, coachen ikke selv har valgt eller rettet (change() fjerner mærket).
  const raekker = maaltider.map(meal => meal.portions.map(p => ({ foodId: p.foodId, grams: String(p.grams), ...graenser(p.grams), fraDag: true })))
  if (raekker.some(items => !items.length || items.length > 12 || items.some(item => !ids.has(item.foodId) || !(Number(item.grams) > 0)))) return null
  return meals.map((_, i) => raekker[i] ?? [{ foodId: '', grams: '' }])
}

// Mounted only in the enabled coach tab. The keyed parent resets all local UI
// immediately on coach, athlete or date changes; opening does not write anything.
export default function PortalPlan(props = {}) {
  if (props.enabled !== true) return null
  const { athlete, today, session } = props
  if (!identifier(athlete?.id) || !identifier(session?.user?.id) || !day(today)) return null
  return h(ScopedPortalPlan, { key: JSON.stringify([session.user.id, athlete.id, today]),
    coachId: session.user.id, athlete, date: today, nutritionRead: props.nutritionRead,
    client: props.client, loadClient: props.loadClient, loadReferenceFoods: props.loadReferenceFoods,
    loadExtendedReferenceFoods: props.loadExtendedReferenceFoods, weekClient: props.weekClient, weightLogs: props.weightLogs, onLoggedDays: props.onLoggedDays })
}

// Mounted directly in Kost & mål, independently of opening the meal editor.
// All state belongs to the current coach/athlete/date and exact evidence snapshot.
export function PortalKostJustering(props = {}) {
  if (props.enabled !== true) return null
  if (props.loading || props.loadError) return null
  const options = { enabled: true, coachId: props.coachId, athleteId: props.athlete?.id,
    date: props.date, receipt: props.nutritionRead }
  const proposal = portalAdjustment(options)
  if (!proposal) return null
  return h(ScopedKostJustering, { key: JSON.stringify(proposal.snapshot), options, proposal })
}

function ScopedKostJustering({ options, proposal }) {
  const [result, setResult] = React.useState(null)
  const [error, setError] = React.useState(false)
  const chosen = React.useRef(false)
  const s = result?.snapshot ?? proposal.snapshot
  const readiness = s.evidence.readiness
  return h('div', null,
    h(KostJustering, { enabled: true, snapshot: s, error,
      onDecision: (decision, shown) => {
        if (chosen.current) return
        chosen.current = true
        try { setResult(choosePortalAdjustment(options, shown, decision)) }
        catch { setError(true) }
      } }),
    !error && h('p', null, `Efterlevelse: ${s.evidence.diet.completeDays} ${antalOrd(s.evidence.diet.completeDays, 'bekræftet kostdag', 'bekræftede kostdage')} i perioden. Dagsform: ${readiness
      ? `energi ${readiness.energy}/5, sult ${readiness.hunger}/5` : 'ikke registreret'}.`),
    !error && h('p', null, 'Valget gælder kun denne åbne visning. Der gemmes eller aktiveres ingen plan.'))
}

function ScopedPortalPlan(props) {
  const [opened, setOpened] = React.useState(false)
  const [expanded, setExpanded] = React.useState(false)
  const [retOpen, setRetOpen] = React.useState(false)
  const [referenceRequested, setReferenceRequested] = React.useState(false)
  const [extendedRequested, setExtendedRequested] = React.useState(false)
  const [prefill, setPrefill] = React.useState(null)
  const retRef = React.useRef(null)
  // The catalogue choice is made before any editor/controller is constructed.
  // A retained launch callback cannot replace an already opened session.
  const chosen = React.useRef(false)
  const current = React.useRef(true)
  const disclosure = React.useRef(null)
  const [refresh, setRefresh] = React.useState(0)
  // 3473: editorens seneste tilstand, saa "Ret denne dag" ikke genopbygger editoren midt i gem/aktivering eller over ugemte rettelser.
  const editorState = React.useRef(null)
  const [date, setDate] = React.useState(props.date)
  // The disclosure needs no effect before interaction. A host ref retires launch
  // callbacks synchronously at detachment, including StrictMode ref replays.
  // U10b: with the host's own client, Claude's week comes first and the manual
  // builder (and its local four-day overview) moves behind "Ret".
  // 4198: "Ret denne dag" retter gram lige under dagen (ClaudeWeek); herfra åbner "Flere rettelser" den udfyldte editor som før.
  const week = props.weekClient && h(ClaudeWeek, { client: props.weekClient, athlete: props.athlete, today: props.date,
    onRetMere: dag => {
      if (!current.current) return
      if (!retDagTilladt(editorState.current, globalThis.confirm)) return
      setPrefill({ date: dag.date, rows: dagTilRaekker(dag) })
      setDate(dag.date); setRetOpen(true); retRef.current?.setAttribute('open', '')
      if (!chosen.current) { chosen.current = true; setReferenceRequested(true) }
      setExpanded(true); setOpened(true)
    } })
  const builder = [
    opened && React.createElement(PlanDayOverview, { enabled: true, coachId: props.coachId, athleteId: props.athlete.id,
      today: props.date, selectedDate: date, onContinue: () => {
        if (!current.current) return
        chosen.current = true
        // Only this explicit action opens the existing native host. Ordinary
        // manual sessions remain uncontrolled, with their editor kept mounted.
        disclosure.current?.setAttribute('open', '')
        setExpanded(true); setOpened(true)
      } }),
    !opened && React.createElement('button', { type: 'button', style: button, onClick: () => {
      if (!current.current || chosen.current) return
      chosen.current = true
      setReferenceRequested(true); setExpanded(true); setOpened(true)
    } }, 'Åbn kostplan med Frida-fødevarer'),
    !opened && React.createElement('button', { type: 'button', style: button, onClick: () => {
      if (!current.current || chosen.current) return
      chosen.current = true
      setExtendedRequested(true); setReferenceRequested(true); setExpanded(true); setOpened(true)
    } }, 'Åbn kostplan med 120 Frida-fødevarer'),
    !opened && h('p', null, 'Vælg 120 Frida-referencefødevarer til denne editor, eller brug den almindelige Kostplan. Det valgte katalog bevares, mens editoren er åben.'),
    React.createElement('details', { ref: disclosure, open: referenceRequested ? expanded : undefined, className: 'e2-portal-plan', style: { marginTop: 16, textAlign: 'left', overflowWrap: 'anywhere' },
    onToggle: event => {
      if (!current.current) return
      const open = event.currentTarget.open
      if (open) chosen.current = true
      setExpanded(open)
      if (open) setOpened(true)
    } },
    h('summary', { style: { minHeight: 44, padding: '12px 0', cursor: 'pointer' } }, 'Kostplan'),
    h('style', { dangerouslySetInnerHTML: { __html: formCss } }),
    opened && h(extendedRequested ? ExtendedReferencePlanEditor : referenceRequested ? ReferencePlanEditor : PlanEditor, { ...props, stateRef: editorState, prefillRows: prefill?.date === date ? prefill.rows : null, active: expanded, date, today: props.date, onDate: setDate, onActivated: () => setRefresh(value => value + 1),
      key: JSON.stringify([date, prefill?.date === date ? prefill.rows : null, props.athlete.age, props.athlete.bodyweight, props.athlete.goal,
        profileCalculation(props.athlete, date)]) }))]
  const status = [
    date !== props.date && h('p', null, `Koststatus og registrering nedenfor gælder ${props.date}, ikke den valgte plandato.`),
    h(ActiveReport, { ...props, enabled: true, refresh, draftVisible: opened && expanded && (!week || retOpen), foldReport: Boolean(week) })]
  return React.createElement('div', { ref: node => { current.current = node !== null } },
    ...(week ? [...status, week, h(UgeOverblik, { key: 'uge-overblik', athleteId: props.athlete.id, date: props.date, client: props.weekClient }), h(UgeOpskrifter, { client: props.weekClient, athlete: props.athlete, today: props.date, mealLogs: props.nutritionRead?.state === 'ready' && props.nutritionRead.complete === true && props.nutritionRead.athleteId === props.athlete.id
        ? props.nutritionRead.mealLogs?.filter(row => row?.athlete_id === props.athlete.id) : undefined }), h('details', { 'data-ret': true, ref: retRef, style: { marginTop: 16, textAlign: 'left' }, onToggle: event => setRetOpen(event.currentTarget.open) },
      h('summary', { style: { minHeight: 44, padding: '12px 0', cursor: 'pointer' } }, 'Ret'), ...builder)]
      : [...status, ...builder]))
}

export function PortalNutritionReport(props = {}) {
  if (props.enabled !== true) return null
  const report = portalNutritionReport({ enabled: true, coachId: props.coachId,
    athleteId: props.athlete?.id, date: props.date, receipt: props.nutritionRead })
  if (!report) return null
  return h('details', null,
    h('summary', { style: { minHeight: 44, padding: '12px 0', cursor: 'pointer' } }, 'Kostrapport'),
    nutritionReportView(h, { enabled: true, ...report }))
}

// Resolve the catalogue before constructing the one editor/controller session.
// In particular, arrival must never replace a controller with typed fields or a
// reserved activation. Closing retires pending work; a ready editor is retained.
function ReferencePlanEditor(props) {
  const [reference, setReference] = React.useState(null)
  const [attempt, setAttempt] = React.useState(0)
  const load = props.loadReferenceFoods ?? loadCoachFoods
  // Loading is the absence of a result for this request, not an effect update.
  // A close/reopen, retry or loader change retires the previous error as well.
  const request = React.useMemo(() => ({ active: props.active, load, attempt }), [props.active, load, attempt])
  const failed = reference?.request === request && reference?.state === 'error'
  React.useLayoutEffect(() => {
    if (!request.active || reference?.catalog) return
    let current = true
    Promise.resolve().then(() => {
      if (!current) return null
      return request.load()
    }).then(catalog => {
      if (!current) return
      if (!Array.isArray(catalog) || catalog.length !== FOODS.length + 40
        || !catalogFoods(catalog) || !FOODS.every((food, i) => food === catalog[i])) throw Error('Invalid reference catalogue')
      setReference({ state: 'ready', catalog })
    }).catch(() => {
      if (!current) return
      setReference({ state: 'error', request })
    })
    return () => { current = false }
  }, [request, reference?.catalog])
  return h('div', null,
    !reference?.catalog && !failed && h('p', { role: 'status' }, 'Indlæser referencefødevarer til måltidseditoren…'),
    failed && h('p', { role: 'alert' },
      'Referencefødevarer er ikke tilgængelige. Din gemte kladde er bevaret.',
      !reference.catalog && h('button', { type: 'button', style: button, disabled: !props.active,
        onClick: () => setAttempt(value => value + 1) }, 'Prøv referencefødevarer igen')),
    reference?.catalog && h(PlanEditor, { ...props, catalog: reference.catalog, referenceReady: reference.state === 'ready' }))
}

function ExtendedReferencePlanEditor(props) {
  const [reference, setReference] = React.useState(null)
  const [attempt, setAttempt] = React.useState(0)
  const load = props.loadExtendedReferenceFoods ?? loadExtendedCoachFoods
  const request = React.useMemo(() => ({ active: props.active, load, attempt, client: props.client, loadClient: props.loadClient }),
    [props.active, load, attempt, props.client, props.loadClient])
  const failed = reference?.request === request && reference?.state === 'error'
  React.useLayoutEffect(() => {
    if (!request.active || reference?.catalog) return
    let current = true
    Promise.resolve().then(() => current ? request.load() : null).then(async catalog => {
      if (!current) return
      const checked = await checkedExtendedCoachFoods(catalog)
      if (current) setReference({ state: 'ready', catalog: checked })
    }).catch(() => {
      if (current) setReference({ state: 'error', request })
    })
    return () => { current = false }
  }, [request, reference?.catalog])
  return h('div', null,
    h('p', { 'data-frida-extended-reference': true }, 'Denne editor bruger kun 120 Frida-referencefødevarer. Almindelige opskrifter kan mangle i dette udvalg. Gennemsnitsværdier pr. 100 g i navngiven tilstand, herunder anslåede/beregnede/lånte værdier; ikke eksakt mærkevare eller individuel måling.'),
    !reference?.catalog && !failed && h('p', { role: 'status' }, 'Indlæser 120 Frida-fødevarer…'),
    failed && h('p', { role: 'alert' }, 'De 120 Frida-fødevarer kunne ikke indlæses. Ingen editor er erstattet.',
      h('button', { type: 'button', style: button, disabled: !props.active,
        onClick: () => setAttempt(value => value + 1) }, 'Prøv 120 Frida-fødevarer igen')),
    reference?.catalog && h(PlanEditor, { ...props, catalog: reference.catalog, extendedReferenceReady: true }))
}

// 3718: first activation and retry report a change only when the controller
// confirms a newly published version (a receipt or a matching server read).
// A rejected guard or an unconfirmed write leaves publishedVersion unchanged.
export async function confirmedActivation(controller, action, onActivated) {
  const previous = controller.snapshot().publishedVersion
  const activated = await controller[action]()
  const after = controller.snapshot()
  if (after.publishedVersion !== null && after.publishedVersion !== previous && !after.activationPending) onActivated?.()
  return activated
}

function PlanEditor(props) {
  const [opened, setOpened] = React.useState(() => openPortalPlan({ enabled: true, ...props }))
  const oensker = React.useRef([])
  const [rows, setRows] = React.useState(() => props.prefillRows ?? meals.map(() => [{ foodId: '', grams: '' }]))
  const [error, setError] = React.useState('')
  const [antal, setAntal] = React.useState('')
  const [notes, setNotes] = React.useState({ preferences: '', allergies: '', budget: '' })
  const snapshot = React.useSyncExternalStore(opened.controller.subscribe, opened.controller.snapshot, opened.controller.snapshot)
  const gramGenerator = snapshot.gramGenerator
  // 4420: er atleten koblet (husstand med en anden atlet med kcal-mål), får Generér uden valg antallet efter begges mål,
  // og aftensmaden låses til husstandens ret for dagen, når den anden allerede har fået sin (egne gram).
  const [kobling, setKobling] = React.useState(null)
  React.useEffect(() => {
    let aktiv = true
    laesCoachHusstande(props.weekClient).then(rows => kobletKcal(props.weekClient, husKobling(rows, props.athlete?.id)))
      .then(k => { if (aktiv) setKobling(k ?? null) })
    return () => { aktiv = false }
  }, [props.weekClient, props.athlete?.id])
  // 4447: atletens ønsker og "vil ikke have" (kost_oensker_v1) gælder i Generér. Uden tabellen (før migrationen) eller
  // ved læsefejl er Generér som før.
  React.useEffect(() => {
    let aktiv = true
    const id = props.athlete?.id
    new Promise(resolve => resolve(id && props.weekClient?.from?.('kost_oensker_v1').select('slags,maaltid,varer,tekst,created_at').eq('athlete_id', id)
      .order('created_at', { ascending: false }).limit(200)))
      .then(svar => { if (aktiv && Array.isArray(svar?.data) && !svar.error) { oensker.current = svar.data; opened.controller.setOensker?.(svar.data) } }, () => {})
    return () => { aktiv = false }
  }, [props.weekClient, props.athlete?.id, opened.controller])
  const kcal = snapshot.suggestion?.kcal, valg = (!antal && kobletValg(kcal, kobling)) || antalTilGenerer(antal, kcal)
  const lager = () => { try { return globalThis.localStorage } catch { return null } }
  const aftenDag = props.today
  if (props.stateRef) props.stateRef.current = snapshot
  // 4261: coachens min/max kan ikke stå over vareloftet; skifter fødevaren, rettes begge grænser til dens loft.
  const change = (mi, ii, key, value) => setRows(old => old.map((meal, m) => {
    if (m !== mi) return meal
    const ny = meal.map((item, i) => i !== ii ? item : retVare(item, key, value))
    const loft = skabelonLofter(mi, ny)[ii]
    return ny.map((item, i) => i !== ii ? item : Object.fromEntries(Object.entries(item)
      .map(([k, v]) => [k, k === 'minGrams' || k === 'maxGrams' ? holdUnderLoft(v, loft) : v])))
  }))
  const start = event => {
    event.preventDefault()
    // 4396: uden valg vælger Generér selv antal måltider efter kcal-målet (antalTilGenerer i maaltidsRegler.mjs).
    const template = forslagSkabelon(rows, gramGenerator ? valg.antal : antal, gramGenerator)
    if (gramGenerator) {
      const fast = kobling && template.find(meal => /aften/i.test(meal.name))?.items.length === 0 ? laesAften(lager(), kobling.husstandId, aftenDag) : null
      setError('')
      if (fast) {
        // 4420: den første skabelon, hvis plan holder 4417's fordeling, bruges; ellers den første.
        const kandidater = kobletKandidater(n => forslagSkabelon(rows, String(n), true), Number(valg.antal), fast.ids,
          Number(kcal) > Number(fast.kcal) ? fast.gram : null, { valgtAntal: Boolean(antal) })
        const ok = kandidater.some(k => opened.controller.generate(k, { holdAntal: valg.hold, aften: valg.aften === true })
          && opened.controller.snapshot().generation?.status === 'matched' && fordelingOk(opened.controller.snapshot().meals))
        if (!ok) opened.controller.generate(kandidater[0], { holdAntal: valg.hold, aften: valg.aften === true })
        return
      }
      if (opened.controller.generate(template, { holdAntal: valg.hold, aften: valg.aften === true }) && kobling) gemAften(lager(), kobling.husstandId, aftenDag, opened.controller.snapshot().meals, kcal)
      return
    }
    if (template.some(meal => !meal.items.length || meal.items.some(item => !FOODS.some(food => food.id === item.foodId)
      || !(number(item.grams, 10000) > 0)) || new Set(meal.items.map(item => item.foodId)).size !== meal.items.length)) {
      setError('Vælg fødevarer og gram over 0 i hvert måltid. Brug hver fødevare én gang pr. måltid.'); return
    }
    const next = openPortalPlan({ enabled: true, ...props, template, oensker: oensker.current })
    // Preserve explicit target edits made in the existing coach view.
    for (const [field, value] of Object.entries(snapshot.form)) next.controller.set(field, value)
    next.controller.setAdvice(snapshot.portionGuidance)
    if (!next.controller.generate()) { setError(next.controller.snapshot().error); return }
    setError(''); setOpened(next)
  }
  // Read live state in the handler: an event captured before save/reservation
  // must not switch the scope while that operation is in flight.
  const current = React.useRef(true)
  const liveController = React.useRef(opened.controller)
  React.useLayoutEffect(() => {
    current.current = true; liveController.current = opened.controller
    return () => { current.current = false }
  }, [opened.controller])
  return h('div', null,
    h('label', { style: { display: 'grid', gap: '0.25rem' } }, 'Plandato',
      h('input', { name: 'plan-date', type: 'date', style: control, value: props.date,
        min: '1900-01-07', max: '9999-12-24', disabled: Boolean(snapshot.busy || snapshot.activationPending),
        onChange: event => {
          const live = liveController.current.snapshot(), value = event.currentTarget.value
          if (current.current && !live.busy && !live.activationPending && planDate(value)) props.onDate(value)
        } })),
    h('p', { role: 'status' }, `Kladden og aktiveringen gælder ${props.date}. Gem hver dato og aktivér den særskilt. Datoændring åbner datoens senest gemte kladde; ugemte rettelser følger ikke med.`),
    props.date > props.today && h('p', { 'data-future-plan': true },
      'Fremtidig plandag: grundlaget nedenfor er den aktuelt kendte profil, herunder eventuelt oplyst træningsbelastning. Det bekræfter ikke fremtidens træning, dagsform eller indtag. Fremtidigt indtag er ukendt; dagens kostregistrering er ikke evidens for denne dato. Ingen nye tal anbefales automatisk ved datovalg.'),
    h(PlanActivation, { controller: opened.controller, athleteId: props.athlete.id, date: props.date,
      client: props.client, loadClient: props.loadClient, onActivated: props.onActivated }),
    opened.loadError && h('p', { role: 'alert' }, opened.loadError),
    planContextView(h, { athlete: props.athlete, date: props.date, snapshot, notes,
      onNote: (key, value) => setNotes(old => ({ ...old, [key]: value.slice(0, 600) })) }),
    opened.suggestion && !snapshot.meals.length && h('p', { 'data-maal-forslag': true },
      `Målene er udfyldt ud fra ${String(opened.suggestion.weight).replace('.', ',')} kg: vedligehold 30 kcal pr. kg, `
      + (opened.suggestion.proteinFromTarget ? 'protein fra atletens proteinmål' : 'protein 1,9 g pr. kg')
      + ', fedt 0,8 g pr. kg. Ret tallene, hvis du vil.'),
    coachPlanView(h, snapshot, { ...opened.controller,
      generate: () => opened.controller.generate(snapshot.manualImport && gramGenerator
        ? meals.map((name, i) => ({ id: `meal-${i}`, name, items: [] })) : undefined),
      activate: () => confirmedActivation(opened.controller, 'activate', props.onActivated),
      retryActivation: () => confirmedActivation(opened.controller, 'retryActivation', props.onActivated) }),
    props.referenceReady && h('p', { 'data-frida-reference': true },
      'I måltidsformularen kan du vælge 40 generiske referencefødevarer fra ',
      h('a', { href: 'https://doi.org/10.11583/DTU.29500682.v8', target: '_blank', rel: 'noreferrer' }, 'DTU Frida5.5'),
      ' (CC BY 4.0). Gennemsnitsværdier pr. 100 g spiselig del i den navngivne tilstand; nogle er anslået eller beregnet. Ikke præcist mærkevareindhold. Manglende værdier er ukendte. Gramgeneratoren bruger det oprindelige katalog.'),
    h(MealDraftImport, { controller: opened.controller, snapshot, coachId: props.coachId }),
    !props.extendedReferenceReady && !snapshot.meals.length && h('form', { onSubmit: start },
      h('h3', null, 'Vælg måltider til forslaget'),
      h('p', null, gramGenerator
        ? 'Vælg fødevarer og portionsgrænser, eller lad måltider stå tomme for forslag.'
        : 'Vælg fødevarer og angiv gram i hvert måltid.'),
      ...rows.map((items, mi) => h('fieldset', { key: mi, style: { minWidth: 0, marginBottom: 12 } },
        h('legend', null, meals[mi]),
        !gramGenerator && recipeChoice(h, { foods, name: `template-recipe-${mi}`, mealName: meals[mi],
          onChoose: recipeId => {
            const selected = recipeItems(recipeId, foods)
            if (!selected) { setError('Opskriften kunne ikke åbnes. Vælg fødevarer manuelt.'); return }
            setRows(old => old.map((meal, m) => m === mi ? selected : meal)); setError('')
          } }),
        ...items.map((item, ii) => h('div', { key: ii, style: { marginBottom: 12 } },
          h('label', null, `Fødevare ${ii + 1}`, h('select', { style: control, value: item.foodId,
            name: `template-food-${mi}-${ii}`, onChange: e => change(mi, ii, 'foodId', e.currentTarget.value) },
            h('option', { value: '' }, 'Vælg fødevare'),
            ...FOODS.map(food => h('option', { key: food.id, value: food.id }, food.name)))),
          gramGenerator ? h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 10rem), 1fr))', gap: 8 } },
            ...[['minGrams', 'Mindst'], ['maxGrams', 'Højst']].map(([key, title]) => h('label', { key }, `${title} gram af fødevare ${ii + 1} i ${meals[mi]}`,
              h('input', { style: control, type: 'text', inputMode: 'numeric', value: item[key] ?? '',
                name: `template-${key}-${mi}-${ii}`, onChange: e => change(mi, ii, key, e.currentTarget.value) }))),
            ((loft, tekst = loftTekst(FOODS.find(food => food.id === item.foodId)?.name ?? '', item.maxGrams, loft)) => tekst
              && h('span', { 'data-vare-loft': loft, style: { gridColumn: '1 / -1', fontSize: '0.875em' } }, tekst))(skabelonLofter(mi, items)[ii]))
          : h('label', null, 'Gram', h('input', { style: control, type: 'text', inputMode: 'decimal', value: item.grams,
            name: `template-grams-${mi}-${ii}`, onChange: e => change(mi, ii, 'grams', e.currentTarget.value) })),
          items.length > 1 && h('button', { type: 'button', style: { ...button, width: '100%' },
            onClick: () => setRows(old => old.map((meal, m) => m !== mi ? meal : meal.filter((_, i) => i !== ii))) }, 'Fjern fødevare'))),
        items.length < 12 && h('button', { type: 'button', style: { ...button, width: '100%' },
          onClick: () => setRows(old => old.map((meal, m) => m !== mi ? meal : [...meal, { foodId: '', grams: '' }])) }, 'Tilføj fødevare'))),
      error && h('p', { role: 'alert' }, error),
      gramGenerator && h('label', { style: { display: 'grid', gap: '0.25rem', marginBottom: 8 } }, 'Antal måltider',
        h('select', { name: 'maaltidstal', style: control, value: antal, onChange: e => setAntal(e.currentTarget.value) },
          h('option', { value: '' }, 'Som forslaget'), ...[3, 4, 5, 6].map(n => h('option', { key: n, value: String(n) }, `${n} måltider`)))),
      gramGenerator && !antal && valg.hold && h('p', { 'data-auto-antal': valg.antal, style: { margin: '0 0 8px' } },
        `Forslaget får ${valg.antal} måltider ved ${Math.round(kcal).toLocaleString('da-DK')} kcal.`),
      gramGenerator && kobling && h('p', { 'data-koblet-aften': laesAften(lager(), kobling.husstandId, aftenDag) ? 'laast' : 'ny', style: { margin: '0 0 8px' } },
        laesAften(lager(), kobling.husstandId, aftenDag) ? 'Koblet kost: aftensmaden er husstandens ret i dag, kl. 18-19.30, med egne gram.'
          : 'Koblet kost: denne aftensmad bliver husstandens ret i dag, kl. 18-19.30; den koblede får samme ret med egne gram.'),
      gramGenerator && valg.anbefal && h('p', { 'data-anbefalet-antal': valg.anbefal, style: { margin: '0 0 8px' } },
        `${anbefalTekst(valg.anbefal, kcal)}. `,
        h('button', { type: 'button', style: button, onClick: () => setAntal(String(valg.anbefal)) }, `Skift til ${valg.anbefal}`)),
      h('button', { type: 'submit', style: { ...primaryButton, width: '100%' } }, gramGenerator ? 'Generér forslag' : 'Brug måltider og generér dagsplan')))
}

function ActiveReportSession(props) {
  const [result, setResult] = React.useState(null)
  const [attempt, setAttempt] = React.useState(0)
  React.useEffect(() => startActiveReport({ ...props, athleteId: props.athlete.id, receipt: props.nutritionRead },
    value => {
      // Ordre 3950: ugens loggede dage melder sig til kostfanen, så de to tekster er enige.
      props.onLoggedDays?.(value?.state === 'ready' ? value.report?.week?.loggedDays ?? 0 : null)
      setResult({ value, receipt: props.nutritionRead, client: props.client, loadClient: props.loadClient, attempt })
    }),
  [props.coachId, props.athlete.id, props.date, props.nutritionRead, props.client, props.loadClient, attempt])
  if (result?.receipt !== props.nutritionRead || result?.client !== props.client
    || result?.loadClient !== props.loadClient || result?.attempt !== attempt) return null
  return activeReportView(h, result.value, () => setAttempt(value => value + 1), props.draftVisible === true, props.foldReport === true)
}

export function ActiveReport(props = {}) {
  if (props.enabled !== true) return null
  if (!activeReportScope({ enabled: true, coachId: props.coachId, athleteId: props.athlete?.id,
    date: props.date, receipt: props.nutritionRead })) return null
  return h(ActiveReportSession, { ...props, key: JSON.stringify([props.coachId, props.athlete.id, props.date, props.refresh]) })
}
