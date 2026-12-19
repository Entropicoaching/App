import { vaegtVurdering, sidsteVaegt, VAEGT_TJEK_TEKST, VAEGT_SPOERG_TEKST } from '../../../vaegtGraense.mjs'
import { markerKostGem, tagPlanBestilling } from './kostGemSignal.mjs'
import { aabnIUgen, lytAabnIUgen, seUgenBestilt, saetNaesteIUgen, naesteIUgen, lytAabentIUgen, aabentIUgen } from './seUgenSignal.mjs'
import { clearRejectedMeals, flushMealQueue, mealQueueCount, readMealQueue, readRejectedMeals, rememberMealClient, subscribeMealQueue } from '../../nutrition/maaltidKoe.mjs'
import * as React from 'react'
import { NY_KOSTUGE_TEKST } from './nyKostuge.mjs'
import { foodPortion, unitsForFood } from '../../nutrition/controller.mjs'
import { koeTael, statusLinje, statusBidder, hurtigeMaaltider, forslag, iGaarMedPlannavne, spistIgenMedPlannavn, laesDetaljer, gemDetaljer, planVarerLinje, naesteKnapTekst, naesteMaaltid, kbhNu, maalLinje, manglerLinje, andreRetterEndPlan, andenMaengdeAfPlan, kanRetteNogen, iGaarAndreRetter, udenSpisteIDag } from './kostIDagModel.mjs'
import { weightSummary, displayNumber } from '../../nutrition/startModel.mjs'
import { andenMaengde } from './andenMaengdeModel.mjs'
import { loggetIDag, nyMaengde } from './retMaengdeModel.mjs'
import { scaledMeal } from './dayModel.mjs'
import MealRecipe from './MealRecipe.mjs'
import { harOpskrift, kcalProteinLinje } from './maaltidOpskrift.mjs'
import WaterDayLog from './WaterDayLog.mjs'
import { readNextPlanStart } from './upcomingPlanModel.mjs'
import { iDagRaekker, dagstal, nuId, typeNavn } from './iDag4418.mjs'
import VaelgRetter4424 from './VaelgRetter4424.mjs'
import { dagHarAnslaaet } from '../../nutrition/anslaaet.mjs'
import { FRI_STOERRELSER, friStatus, friPost, erFriRaekke, aabneLoggedeIds, loggetRaekkeFor, navnNoegle } from '../friPulje.mjs'
import { ugeFriLinje, readUgeFri } from './ugeFriModel.mjs'
import { manualFields, manualDraftErrors } from '../../nutrition/manualDraft.mjs'
import { parseInputNumber } from '../../../athlete/kostNumbers.mjs'
import { historyDays, historyMacros } from '../../nutrition/historyDays.mjs'
import { mealNutritionText, historyReachedText } from '../../nutrition/view.mjs'
import { mealLabel } from '../../nutrition/mealLabel.mjs'
import { isDayReceipt } from '../../../mealEvidence.mjs'
import { dagMedAfvigelser, vaerdier, logPost } from './variation4425.mjs'
import { useDagAfvigelser, laesUgensMaaltider, TilpasPanel } from './DagensVariation4425.mjs'

// 1899 (Marc 19. nov.): Kost skal være "rigtig simpelt og overskueligt at indtaste";
// detaljerne er et lag, man åbner. Kortet bruger kostloggens egen log og
// dagsplanens egen "Spist som planlagt", så alt gemmes præcis som før.
const h = React.createElement
const { useEffect, useMemo, useRef, useState, useSyncExternalStore } = React
const card = { margin: '16px 0', padding: 16, borderRadius: 12, background: '#24241f', border: '1px solid #414139', color: '#edeae2' }
const control = { minHeight: 44, minWidth: 44, maxWidth: '100%', font: 'inherit', whiteSpace: 'normal', boxSizing: 'border-box',
  background: '#1c1c18', color: '#edeae2', border: '1px solid #414139', borderRadius: 8, padding: '8px 12px', cursor: 'pointer' }
// 2411: "Fjern" skal stå på én linje ved 390 px; rækken ombrydes i stedet.
const fjernKnap = { ...control, whiteSpace: 'nowrap', flexShrink: 0 }
const primary = { ...control, background: '#edeae2', color: '#16160f', border: 0, fontWeight: 600 }
const row = { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }
const label = { margin: '12px 0 0', fontWeight: 600 }
const none = Object.freeze({ loaded: false })
const noSubscribe = () => () => {}
const idleState = Object.freeze({ phase: 'idle' })
const idle = () => idleState
const noneState = () => none
const fmt = value => new Intl.NumberFormat('da-DK', { maximumFractionDigits: 1 }).format(value)
const koeTekst = n => n === 1 ? 'Ét måltid er gemt på telefonen og sendes, når der er net.'
  : `${n} måltider er gemt på telefonen og sendes, når der er net.`
const readyPhase = phase => ['ready', 'saved', 'save-error'].includes(phase)
const WEEKDAYS = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag']
// "fredag 20. november": ugedag og dato uden Intl's "den".
const ugedagDato = day => {
  const d = new Date(day + 'T00:00:00Z')
  return `${WEEKDAYS[d.getUTCDay()]} ${new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(d)}`
}

// Venter, til både kostloggen og dagsplanen er klar (fx efter en genhentning),
// så et hurtigt tryk lige efter et andet ikke afvises.
function whenReady(sources, ms = 10000) {
  const ok = () => sources.every(({ snapshot, ready }) => ready(snapshot?.()))
  if (ok()) return Promise.resolve(true)
  return new Promise(resolve => {
    const stops = []
    const done = value => { clearTimeout(timer); stops.forEach(stop => stop?.()); resolve(value) }
    const timer = setTimeout(() => done(ok()), ms)
    for (const { subscribe } of sources) stops.push(subscribe?.(() => { if (ok()) done(true) }))
  })
}

export default function KostIDag({ tracker, controller, planHenter = false, athleteId, date, weight = {}, water, nyPlan, customNote, client, skjulVaegt = false, ingenPlan = false, seUgen = false, skjult = false, knapper = null, vaelg = null }) {
  const t = useSyncExternalStore(tracker?.subscribe || noSubscribe, tracker?.snapshot || noneState, tracker?.snapshot || noneState)
  const s = useSyncExternalStore(controller?.subscribe || noSubscribe, controller?.snapshot || idle, controller?.snapshot || idle)
  // 2411: under en genhentning (efter gem) bliver loggen et øjeblik "ikke hentet"; behold den senest hentede for samme dag, så headeren ikke blinker til "Henter dagens tal…".
  const sidsteLog = useRef(none)
  // 4241: med Ugen under kortet står loggen (vægt, planmåltider, nyt måltid, vand) bag ét tryk; den er monteret, men skjult.
  const [logAaben, setLogAaben] = useState(false)
  const nu = t?.athleteId === athleteId && t?.date === date ? t : none
  if (nu.loaded) sidsteLog.current = nu
  const sidste = sidsteLog.current.athleteId === athleteId && sidsteLog.current.date === date ? sidsteLog.current : none
  // 3818: fejlede genhentningen, vises de sidste gode tal med "kan være forældet"; under en almindelig genhentning (loading) er de friske nok.
  const log = nu.loaded ? nu : sidste.loaded && t?.phase === 'load-error' ? { ...sidste, foraeldet: true } : sidste
  const [pending, setPending] = useState([])
  const [note, setNote] = useState(null)
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState(null)
  const [vaegt, setVaegt] = useState(null)
  const [ret, setRet] = useState(null)
  const [friKcal, setFriKcal] = useState('')
  // 4158: Egne tal står lige under søgefeltet (før et hop på ca. 6.000 px til kostloggen).
  const [egne, setEgne] = useState(null)
  // 4288: dagbogens "Ret måltid" (egne tal) og "Se historik" bor her; den gamle tracker viser dem ikke længere.
  const [retEgne, setRetEgne] = useState(null)
  const [historik, setHistorik] = useState(false)
  const queue = useRef(Promise.resolve())
  const mangdeRef = useRef(null)
  const groupRef = useRef(null)
  const planGruppeRef = useRef(null)
  const fjernRef = useRef(null)
  const seq = useRef(0)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  const sources = [
    { subscribe: tracker?.subscribe, snapshot: tracker?.snapshot, ready: v => v?.loaded === true && readyPhase(v.phase) && !v.pending },
    ...(controller ? [{ subscribe: controller.subscribe, snapshot: controller.snapshot,
      ready: v => !v || v.mode !== 'plan' || (readyPhase(v.phase) && !v.pending) || v.phase === 'uncertain' }] : []),
  ]
  // Optimistisk: tallet og "Gemmer …" vises straks; trykkene gemmes i rækkefølge.
  // 3409: Prøv igen sender samme intent som første forsøg, så kostloggen bruger samme id i meal_logs,
  // og et første forsøg, der lander sent, aldrig bliver til en række mere.
  // 4294: skjult under en kommende dag eller afmonteret; et tilbageholdt tryk gemmer intet og rydder ikke kladden.
  const skjultRef = useRef(skjult)
  skjultRef.current = skjult
  const laast = () => skjultRef.current || !alive.current
  const run = (navn, values, action, tekst = {}, tryk = null) => {
    if (laast()) return
    const id = ++seq.current
    setPending(list => [...list, { id, navn, values, kunGemte: !!tekst.kunGemte }])
    setNote({ text: tekst.gemmer ?? `Gemmer ${navn}…` })
    queue.current = queue.current.then(async () => {
      const intent = tryk ?? `kost-i-dag:${date}:${Date.now()}:${id}`
      let result = false
      const foer = new Set(readMealQueue(athleteId).map(item => item.id))
      try { result = await whenReady(sources) ? await action(intent) : false } catch { result = false }
      // 3202: intet net; måltidet ligger på telefonen. Prøv igen sender køen, aldrig et nyt måltid.
      if (readMealQueue(athleteId).some(item => !foer.has(item.id))) {
        if (!alive.current) return
        setPending(list => list.filter(item => item.id !== id))
        setNote({ koe: true, text: `${navn} er gemt på telefonen og sendes, når der er net.`, retry: sendKoe })
        return
      }
      const ok = result === true
      // Behold tallet som ventende, til kostloggen har hentet dagen igen, så linjen ikke blinker.
      if (ok) markerKostGem(athleteId, date)
      if (ok) await whenReady(sources, 5000)
      if (!alive.current) return
      setPending(list => list.filter(item => item.id !== id))
      setNote(ok ? { text: tekst.gemt ?? `${navn} gemt.`, intent }
        : result?.note ?? { error: true, text: tekst.fejl ?? `${navn} blev ikke gemt. Tjek forbindelsen og prøv igen.`, retry: () => run(navn, values, action, tekst, intent) })
    })
  }
  const busy = navn => pending.some(item => item.navn === navn)
  // 3202: den lokale kø for måltider. Sendes ved åbning, online og Prøv igen; aldrig i ring.
  const koeAntal = useSyncExternalStore(subscribeMealQueue, () => mealQueueCount(athleteId), () => 0)
  // 3818: køede måltider tæller i dagens sum, også efter genåbning, hvor køen ligger i lageret.
  const koe = useMemo(() => koeAntal ? koeTael(log, readMealQueue(athleteId), date) : [], [koeAntal, log, athleteId, date])
  const [sender, setSender] = useState(false)
  const senderRef = useRef(false)
  const sendKoe = async () => {
    if (senderRef.current || !athleteId) return
    senderRef.current = true; setSender(true)
    let r = { sent: 0, left: 1 }
    try { r = await flushMealQueue(athleteId, client || undefined) } catch { /* bliver liggende */ }
    senderRef.current = false
    if (!alive.current) return
    setSender(false)
    if (r.sent > 0) {
      markerKostGem(athleteId, date)
      tracker?.reload?.(); controller?.load?.()
      setNote(r.left ? { koe: true, text: koeTekst(r.left), retry: sendKoe }
        : { text: r.sent === 1 ? 'Måltidet fra telefonen er sendt.' : `${r.sent} måltider fra telefonen er sendt.` })
    } else if (r.left) setNote({ koe: true, text: koeTekst(r.left), retry: sendKoe })
    visAfvist()
  }
  // 3471: et måltid, serveren afviste, er taget ud af køen; atleten får én besked om det.
  const visAfvist = () => {
    const navne = readRejectedMeals(athleteId)
    if (!navne.length) return false
    clearRejectedMeals(athleteId)
    setNote({ error: true, text: navne.length === 1 ? `${navne[0]} blev afvist af serveren og sendes ikke igen. Log det igen.`
      : `${navne.length} måltider blev afvist af serveren og sendes ikke igen. Log dem igen.` })
    return true
  }
  const sendRef = useRef(sendKoe)
  sendRef.current = sendKoe
  useEffect(() => {
    if (!athleteId) return undefined
    rememberMealClient(athleteId, client)
    visAfvist()
    if (mealQueueCount(athleteId)) void sendRef.current()
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
    const online = () => { if (mealQueueCount(athleteId)) void sendRef.current() }
    window.addEventListener('online', online)
    return () => window.removeEventListener('online', online)
  }, [athleteId, client])

  const planMeals = s?.mode === 'plan' && s.planId && Array.isArray(s.meals) ? s.meals : []
  // 2348: et planmåltid, der er logget på anden vis, står som logget og indgår ikke i "Alt som planlagt".
  const loggedeIds = aabneLoggedeIds(log.logs, planMeals)
  const open = planMeals.filter(meal => !meal.eaten && !meal.blocked && !loggedeIds.has(meal.id))
  const loggedeAlt = planMeals.filter(meal => loggedeIds.has(meal.id))
  const eaten = planMeals.filter(meal => meal.eaten)
  const blocked = planMeals.filter(meal => meal.blocked)
  const gentag = udenSpisteIDag(hurtigeMaaltider(log, 8), planMeals, loggedeIds).slice(0, 4)
  const iGaar = log.loaded && (log.logs?.length ?? 0) === 0 && (log.yesterday?.length ?? 0) > 1 ? iGaarMedPlannavne(log.yesterday, planMeals.map(meal => meal.name)) : []
  const iGaarAndre = iGaar.length > 0 && iGaarAndreRetter(log.yesterday, planMeals)
  const valg = forslag(log, query)
  const valgt = chosen && log.foods?.[chosen.index]?.name === chosen.name ? chosen : null
  const units = valgt ? unitsForFood(log.foods[valgt.index]) : []
  const portion = valgt ? foodPortion(log.foods[valgt.index], valgt.amount, valgt.unit) : null

  // 1921: mængdefeltet ligger under Nyt måltid; åbnes det af Ret g, rulles det på plads.
  useEffect(() => { if (chosen) mangdeRef.current?.scrollIntoView?.({ block: 'nearest' }) }, [chosen?.index])
  const logMeal = meal => run(meal.meal, meal, intent => tracker.log(meal, intent))
  // 2359b: "Spist igen" logger under et åbent planmåltids navn, når kcal og protein ligger inden for 10 %; beskeden fortæller det.
  const spistIgen = meal => {
    const { meal: post, plannavn } = spistIgenMedPlannavn(meal, open)
    if (!plannavn) return logMeal(meal)
    if (busy(plannavn)) return
    run(plannavn, post, intent => tracker.log(post, intent), { gemt: `Gemt som ${plannavn}` })
  }
  // 3946: "Spist som opskriften" går samme vej som "som planlagt", men gemmer altid planens gram (markEatenAsRecipe).
  const spisPlan = (meal, somOpskrift = false) => run(meal.name, meal.values, async () => {
    if (await (somOpskrift ? controller.markEatenAsRecipe(meal.id) : controller.markEaten(meal.id)) === true) return true
    // En uafklaret registrering kan være gemt; den må ikke prøves blindt igen.
    const now = controller.snapshot()
    return now?.phase === 'uncertain' ? { note: { error: true, text: `${meal.name}: ${now.message || 'Registreringen er uafklaret.'} Se måltidet i Ugen.`,
      retry: () => { controller.load?.(); setNote(null) }, retryText: 'Hent dagen igen' } } : false
  })
  // 4425: et måltid, der er skaleret efter dagens afvigelser, gemmes med de nye gram (samme varer som planen).
  const spisMedGram = r => {
    if (Array.isArray(r.skaleret) && typeof controller?.setGrams === 'function') for (const f of r.skaleret) if (f.id) controller.setGrams(r.id, f.id, f.grams)
    spisPlan(r.meal)
  }
  // 4442: et byttet eller spist ude måltid logges med ét tryk i meal_logs under planmåltidets navn (samme vej som Nyt måltid),
  // så det står som spist og tæller i dagens kcal, protein og dagstallet. Coachens sendte uge røres ikke.
  const logAfvigelse = r => {
    const post = r.logPost
    if (!post || typeof tracker?.log !== 'function') return
    run(r.meal.name, post, intent => tracker.log(post, intent), { gemt: `${r.meal.name} er logget med ${post.kcal} kcal og ${post.protein} g protein.` })
  }
  const afvigelser = useDagAfvigelser({ client, athleteId, date, versionId: s?.planId ?? null })
  const [tilpasId, setTilpasId] = useState(null)
  const [ugensMaaltider, setUgensMaaltider] = useState([])
  const aabnTilpas = id => {
    setTilpasId(id)
    if (!ugensMaaltider.length) void laesUgensMaaltider(client, athleteId, date).then(setUgensMaaltider)
  }
  // 3178: Hjems "<måltid> som planlagt" er bestilt; når dagen og planen er hentet, gemmes det her med samme knap-vej.
  const planKlar = log.loaded === true && !planHenter && s?.mode === 'plan' && readyPhase(s.phase) && !s.pending && planMeals.length > 0
  useEffect(() => {
    if (!planKlar) return
    const navn = tagPlanBestilling(athleteId, date)
    if (!navn) return
    const meal = open.find(item => String(item.name ?? '').trim() === navn && item.canSave !== false && !busy(item.name))
    if (meal) spisPlan(meal)
    else if (planMeals.some(item => String(item.name ?? '').trim() === navn && (item.eaten || loggedeIds.has(item.id)))) setNote({ text: `${navn} er allerede logget i dag.` })
    else setNote({ error: true, text: `${navn} blev ikke gemt. Tryk på måltidet herunder.` })
  }, [planKlar, athleteId, date])
  const friNu = s?.mode === 'plan' && s.friKcal > 0 ? s.friKcal : 0
  const friVentende = pending.filter(item => erFriRaekke({ meal: item.navn })).reduce((n, item) => n + (Number(item.values?.kcal) || 0), 0)
  const fri = friNu ? (status => ({ ...status, brugt: status.brugt + friVentende, tilbage: status.tilbage - friVentende,
    over: status.brugt + friVentende > status.pulje }))(friStatus({ friKcal: friNu, logs: log.logs, planNavne: planMeals.map(meal => meal.name) })) : null
  // 2177: ugens base og pulje som coachen ser dem. Planen læses én gang pr. atlet, dag og klient; kostrækkerne igen, når loggen ændres.
  const [ugeFri, setUgeFri] = useState(null)
  const ugePlan = useRef(null)
  const ugeNu = !!fri && !!client && pending.length === 0 && log.loaded === true
  useEffect(() => {
    if (!ugeNu) return undefined
    let live = true
    const key = `${athleteId}|${date}`
    const kendt = ugePlan.current?.key === key && ugePlan.current.client === client ? ugePlan.current.days : null
    readUgeFri({ client, athleteId, date, planDays: kendt, isCurrent: () => live }).then(value => {
      if (!live) return
      if (value) ugePlan.current = { key, client, days: value.dage }
      setUgeFri(value && { key, linje: ugeFriLinje({ dage: value.dage, raekker: value.raekker, today: date }) })
    }, () => { if (live) setUgeFri(null) })
    return () => { live = false }
  }, [ugeNu, client, athleteId, date, log.logs?.length])
  const ugeLinje = ugeNu && ugeFri?.key === `${athleteId}|${date}` ? ugeFri.linje : null
  const logFri = post => { if (!post || laast()) return; run(post.meal, post, intent => tracker.log(post, intent)); setFriKcal('') }
  // 4158: samme felter og validering som kostloggens egen formular (manualDraft) og samme gem som Log fri mad.
  const egneFejl = egne ? manualDraftErrors(egne.values) : []
  const logEgne = () => {
    if (!egne || pending.length > 0 || laast()) return
    if (egneFejl.length) { setEgne({ ...egne, forsoegt: true }); return }
    const post = Object.fromEntries(manualFields.map(([key]) => [key, key === 'meal' ? egne.values.meal.trim() : parseInputNumber(egne.values[key])]))
    run(post.meal, post, intent => tracker.log(post, intent))
    setEgne(null); setQuery('')
  }
  const logFood = () => {
    if (!portion || laast()) return
    const { index, amount, unit } = valgt
    run(portion.meal, portion, intent => tracker.logFood(index, amount, unit, intent))
    setChosen(null); setQuery('')
  }
  // 1923: et logget fødevaremåltid i dag rettes i samme række (kostloggens egen update).
  const planRows = new Set(planMeals.flatMap(meal => meal.logId ? [meal.logId] : []))
  const planNames = new Set(planMeals.map(meal => meal.name))
  const logget = typeof tracker?.update === 'function'
    ? loggetIDag(log, row => planRows.has(row.id) || planNames.has(String(row.meal ?? '').trim())) : []
  const retItem = ret && logget.find(item => item.id === ret.id)
  const retNy = retItem ? nyMaengde(log, retItem, ret.amount) : null
  // 3219: en makro uden tal er ukendt; rettelsen gemmes ikke med et opfundet 0.
  const retUkendt = retNy?.ukendt?.map(k => ({ kcal: 'kcal', protein: 'protein', carb: 'kulhydrat', fat: 'fedt' })[k]).join(', ')
  const gemRet = () => {
    if (!retNy || retUkendt) return
    const { id, row } = retItem, nyt = retNy
    // Kun forskellen vises som ventende, så dagens tal følger med straks.
    run(nyt.meal, { kcal: nyt.kcal - (Number(row.kcal) || 0), protein: nyt.protein - (Number(row.protein) || 0) },
      intent => tracker.update(id, nyt, intent))
    setRet(null)
  }
  // 1924: et spist planmåltid rettes til en ny samlet mængde i samme række; kostplanens
  // kvittering følger med, så måltidet stadig står som spist.
  const kanRettePlan = typeof controller?.adjustEaten === 'function' && typeof tracker?.update === 'function'
  const gramTotal = meal => meal.foods.reduce((sum, food) => sum + (Number(food.grams) || 0), 0)
  const retPlan = ret?.plan && kanRettePlan ? eaten.find(meal => meal.id === ret.plan && meal.logId) : null
  const planNy = retPlan ? scaledMeal(retPlan.foods, ret.amount) : null
  const gemPlan = () => {
    if (!planNy) return
    const meal = retPlan, nyt = planNy, navn = `${meal.name} · ${fmt(nyt.grams)} g`
    run(navn, { kcal: nyt.values.kcal - meal.values.kcal, protein: nyt.values.protein - meal.values.protein }, async intent => {
      if (await controller.adjustEaten(meal.id, nyt.grams, (rowId, value) => tracker.update(rowId, value, intent)) === true) return true
      const now = controller.snapshot()
      return now?.phase === 'uncertain' ? { note: { error: true, text: `${meal.name}: ${now.message} Se måltidet i Ugen.`,
        retry: () => { controller.load?.(); setNote(null) }, retryText: 'Hent dagen igen' } } : false
    })
    setRet(null)
  }
  // 1936: et forkert logget måltid fjernes direkte her med kostloggens egen sletning (samme remove som laget);
  // Fortryd lægger præcis rækken tilbage. Et planmåltid sættes tilbage som planlagt, hvis mængden ikke var rettet.
  const removable = new Set(log.removableIds ?? [])
  const fjernbare = typeof tracker?.remove === 'function' ? (log.logs ?? []).filter(row => removable.has(row.id)) : []
  const fjernbarIds = new Set(fjernbare.map(row => row.id))
  // 1940: hvert måltid står ét sted. Et spist planmåltid har Ret og Fjern i sin egen række under kostplanen;
  // alt andet står i én liste, Logget i dag, med Fjern i samme række.
  const planRaekker = new Set(kanRettePlan ? eaten.flatMap(meal => meal.logId ? [meal.logId] : []) : [])
  const redigerbare = new Set(logget.map(item => item.id))
  // 4288: en række uden fødevaregram rettes med egne tal (samme felter og update som dagbogens Ret måltid).
  const egneRedigerbare = new Set(typeof tracker?.update === 'function' ? (log.editableIds ?? []).filter(id => !redigerbare.has(id)) : [])
  const listen = (log.logs ?? []).filter(row => !planRaekker.has(row.id) && (fjernbarIds.has(row.id) || redigerbare.has(row.id) || egneRedigerbare.has(row.id)))
  const retEgneRaekke = retEgne && egneRedigerbare.has(retEgne.id) ? (log.logs ?? []).find(row => row.id === retEgne.id) : null
  const retEgneFejl = retEgneRaekke ? manualDraftErrors(retEgne.values) : []
  const gemRetEgne = () => {
    if (!retEgneRaekke || pending.length > 0) return
    if (retEgneFejl.length) { setRetEgne({ ...retEgne, forsoegt: true }); return }
    const row = retEgneRaekke
    const nyt = Object.fromEntries(manualFields.map(([key]) => [key, key === 'meal' ? retEgne.values.meal.trim() : parseInputNumber(retEgne.values[key])]))
    run(nyt.meal, { kcal: nyt.kcal - (Number(row.kcal) || 0), protein: nyt.protein - (Number(row.protein) || 0) },
      intent => tracker.update(row.id, nyt, intent), { gemmer: `Retter ${nyt.meal}…`, gemt: `${nyt.meal} er rettet.`, fejl: `${nyt.meal} blev ikke rettet. Prøv igen.` })
    setRetEgne(null)
  }
  const fjern = row => {
    const navn = String(row.meal ?? '').trim()
    const planMeal = eaten.find(meal => meal.logId === row.id)
    const værdi = { kcal: -(Number(row.kcal) || 0), protein: -(Number(row.protein) || 0) }
    const gen = { meal: row.meal, kcal: row.kcal, protein: row.protein, carb: row.carb, fat: row.fat }
    run(navn, værdi, async intent => {
      if (await tracker.remove(row.id, intent) !== true) return false
      fjernRef.current = { intent, row: gen, planMeal: planMeal && planMeal.values.kcal === Number(row.kcal) && planMeal.values.protein === Number(row.protein) ? planMeal.id : null }
      return true
    }, { gemmer: `Fjerner ${navn}…`, gemt: `${navn} er fjernet.`, fejl: `${navn} blev ikke fjernet. Det er stadig gemt.` })
  }
  const fortrydFjern = async () => {
    if (!fjernRef.current) return
    const { row, planMeal } = fjernRef.current
    const navn = String(row.meal ?? '').trim()
    fjernRef.current = null
    setNote({ text: `Sætter ${navn} tilbage…` })
    let ok = false
    const foer = new Set(readMealQueue(athleteId).map(item => item.id))
    try {
      ok = planMeal && controller?.markEaten ? await controller.markEaten(planMeal) === true : await tracker.log(row, `kost-i-dag-fortryd-fjern:${date}:${Date.now()}`) === true
    } catch { ok = false }
    // 3445: uden net ligger måltidet i køen (som i run); "log det igen" ville sende det to gange.
    if (!ok && readMealQueue(athleteId).some(item => !foer.has(item.id))) {
      if (alive.current) setNote({ koe: true, text: `${navn} er gemt på telefonen og sendes, når der er net.`, retry: sendKoe })
      return
    }
    if (alive.current) setNote(ok ? { text: `${navn} er sat tilbage.` } : { error: true, text: `${navn} blev ikke sat tilbage. Log det igen under Nyt måltid.` })
  }
  const choose = ({ index, food }) => {
    const units = unitsForFood(food), unit = units.length > 1 ? 1 : 0
    setChosen({ index, name: food.name, unit, amount: unit ? '1' : String(tracker?.foodAmount?.(index) ?? 100) })
  }

  // Vægt: ejerens logWeight rydder feltet ved succes og beholder det ved fejl.
  const { weightInput = '', onWeightInput, logWeight, savingWeight } = weight
  // Ordre 2370 (fund 5): Hjem har vægtrækken, og Vis detaljer har Din vægt; hurtigkortet gentager den ikke.
  const kanVeje = skjulVaegt !== true && typeof logWeight === 'function' && typeof onWeightInput === 'function'
  useEffect(() => {
    if (vaegt?.phase !== 'checking' || savingWeight === true) return undefined
    if (weightInput === '') { setVaegt({ phase: 'saved', value: vaegt.value }); return undefined }
    // Ejerens rydning kan komme en gengivelse senere; først derefter er det en fejl.
    const timer = setTimeout(() => setVaegt({ phase: 'error', value: vaegt.value }), 1500)
    return () => clearTimeout(timer)
  }, [vaegt, weightInput, savingWeight])
  const henterNu = !log.loaded || planHenter || (!!controller && (s?.phase === 'idle' || s?.phase === 'loading'))
  // 4383: næste måltid efter planens rækkefølge og (for i dag) dansk tid; ikke kun første uspiste.
  const kbh = kbhNu()
  const naeste = naesteMaaltid(planMeals, meal => open.includes(meal), kbh.date === date ? kbh.minut : null)
  // 4418: med Ugen bag en knap står dagens måltider selv øverst; Næste-knappen og Ugens foldede næste måltid (4301) er væk.
  const naesteIUgenId = null
  // 4362: måltidet, der står åbent i Ugen lige nu (ret, tal, Spist); så gentager Næste-knappen det ikke.
  const aabentId = useSyncExternalStore(lytAabentIUgen, aabentIUgen, aabentIUgen)
  useEffect(() => {
    saetNaesteIUgen(naesteIUgenId)
    return () => { if (naesteIUgen() === naesteIUgenId) saetNaesteIUgen(null) }
  }, [naesteIUgenId])
  const saveWeight = async event => {
    event.preventDefault()
    const value = String(weightInput).trim()
    if (!kanVeje || !value || savingWeight === true || vaegt?.phase === 'saving') return
    const tal = Number(value.replace(',', '.'))
    if (!(tal > 0)) { setVaegt({ phase: 'invalid', value }); return }
    // Ordre 3234: under 30 eller over 250 kg gemmes ikke (feltet beholder tallet); over 3 kg fra sidste vejning spørges ét tryk.
    const vurdering = vaegtVurdering(tal, sidsteVaegt(weight.weightLogs, date))
    if (vurdering === 'tjek') { setVaegt({ phase: 'tjek', value }); return }
    if (vurdering === 'spoerg' && !(vaegt?.phase === 'spoerg' && vaegt.value === value)) { setVaegt({ phase: 'spoerg', value }); return }
    setVaegt({ phase: 'saving', value })
    try { await logWeight() } catch { /* ejeren viser fejlen; feltet er bevaret */ }
    if (alive.current) setVaegt({ phase: 'checking', value })
  }
  // 4229: beskeden skriver tallet med komma som resten af appen ("82.4" blev stående med punktum).
  const kgTekst = value => { const n = Number(String(value).replace(',', '.')); return Number.isFinite(n) ? displayNumber(n) : value }
  const vaegtTekst = vaegt?.phase === 'saving' || vaegt?.phase === 'checking' ? `Gemmer ${kgTekst(vaegt.value)} kg…`
    : vaegt?.phase === 'saved' ? `Vægt gemt: ${kgTekst(vaegt.value)} kg.`
      : vaegt?.phase === 'error' ? 'Vægten blev ikke gemt. Prøv igen.'
        : vaegt?.phase === 'invalid' ? 'Skriv en vægt over 0 kg.'
          : vaegt?.phase === 'tjek' ? VAEGT_TJEK_TEKST : vaegt?.phase === 'spoerg' ? `${kgTekst(vaegt.value)} kg er langt fra sidst. ${VAEGT_SPOERG_TEKST}` : ''

  // 3150 (Marc 7. dec.): vægten kan skrives og ses i Kost; samme ejer (logWeight) som Hjem, intet nyt lager.
  const vaegtOpsummering = kanVeje ? weightSummary(weight.weightStatus?.state === 'ready' ? weight.weightLogs : [], athleteId, date) : null
  // 3726: en fejlet eller igangværende læsning er ikke "ingen vægt"; uden status (ældre kaldere) er det som før.
  const vaegtLaesning = weight.weightStatus?.state
  // 3751: en gammel vægt må ikke ligne dagens; "i dag" eller dato som "3. dec." (3770: fra et andet år med årstal).
  const vaegtLinje = !kanVeje ? '' : vaegtLaesning === 'error' ? 'Vægten kunne ikke hentes.'
    : vaegtLaesning === 'loading' ? 'Henter vægt…'
      : vaegtOpsummering?.latest ? `Vægt: ${displayNumber(vaegtOpsummering.latest.weight)} kg (${vaegtOpsummering.latest.date === date ? 'i dag' : new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', year: vaegtOpsummering.latest.date < date.slice(0, 4) ? 'numeric' : undefined, timeZone: 'UTC' }).format(new Date(vaegtOpsummering.latest.date))})` : 'Skriv dagens vægt'
  // 4273: ugens ændring står sammen med snittet, så vejningen over ugen ses ét sted uden at åbne detaljer.
  const vaegtSnit = vaegtOpsummering?.average != null && vaegtOpsummering.days >= 2
    ? `Snit 7 dage: ${displayNumber(vaegtOpsummering.average)} kg${vaegtOpsummering.comparison ? `, ${vaegtOpsummering.comparison}` : ''}` : ''
  // 4418: vægten står kun i loggen (4318's "Vej dig" i toppen af kortet er væk), så loggen viser selv dagens vægt.
  const vaegtLinjeIBlok = vaegtLinje
  const vaegtBesked = vaegtTekst
  const vaegtBlok = kanVeje && h('div', { 'data-kost-i-dag-vaegt': '', style: { marginTop: 8 } },
    (vaegtLinjeIBlok || vaegtSnit) && h('p', { style: { margin: 0, fontWeight: 600 } }, vaegtLinjeIBlok,
      vaegtSnit && h('span', { style: { fontWeight: 400, opacity: 0.85 } }, vaegtLinjeIBlok ? ` · ${vaegtSnit}` : vaegtSnit)),
    vaegtLaesning === 'error' && typeof weight.retryWeight === 'function'
      && h('button', { type: 'button', style: { ...control, marginTop: 8 }, onClick: () => weight.retryWeight() }, 'Hent vægt igen'),
    h('form', { onSubmit: saveWeight, style: { ...row, alignItems: 'center', marginTop: 12 } },
      h('label', { style: { fontWeight: 600 }, htmlFor: `kost-i-dag-vaegt-${athleteId}` }, 'Vægt'),
      h('input', { id: `kost-i-dag-vaegt-${athleteId}`, type: 'text', inputMode: 'decimal', value: weightInput, placeholder: 'kg',
        'aria-label': 'Vægt i kg', disabled: savingWeight === true, style: { ...control, cursor: 'text', width: '6rem' },
        onChange: event => { onWeightInput(event.currentTarget.value); if (vaegt && vaegt.phase !== 'saving' && vaegt.phase !== 'checking') setVaegt(null) } }),
      h('button', { type: 'submit', style: control, disabled: savingWeight === true }, vaegt?.phase === 'spoerg' ? VAEGT_SPOERG_TEKST : 'Gem vægt'),
      vaegtBesked && h('span', { role: ['error', 'invalid', 'tjek', 'spoerg'].includes(vaegt?.phase) ? 'alert' : 'status' }, vaegtBesked)))

  // Ordre 4474: vælgerens indgang øverst i kortet. Samme plads (andet barn) i alle tre visninger, så vælgeren ikke monteres igen.
  // margin 0 -16px: en åben vælger får kortets fulde bredde; indgangen rykker selv ind.
  const vaelgPlads = h('div', { key: 'vaelg-plads', 'data-kost-vaelg-plads': '', style: { margin: '0 -16px' } }, vaelg)
  // 3783: fejler første læsning (ingen tidligere log for dagen), siges det her; fejlen i "Uge og indkøb" ligger i et lukket lag.
  if (!log.loaded && nu.phase === 'load-error') return h('section', { 'aria-label': 'Kost i dag', 'data-kost-i-dag': '', 'data-kost-i-dag-fejl': '', style: card },
    h('h2', { style: { margin: '0 0 4px', color: '#edeae2', fontFamily: "'Playfair Display', Georgia, serif", fontSize: 24, lineHeight: 1.15, fontWeight: 400 } }, 'Kost i dag'),
    vaelgPlads,
    h('p', { role: 'alert', style: { margin: 0, fontWeight: 600 } }, 'Kostloggen kunne ikke hentes.'),
    typeof tracker?.load === 'function' && h('button', { type: 'button', style: { ...control, minHeight: 44, marginTop: 8 }, onClick: () => tracker.load() }, 'Hent igen'),
    knapper)
  // 2461: mens dagen og planen hentes, vises en rolig pladsholder i stedet for "0 af ... kcal" og en tom liste.
  const henter = henterNu
  if (henter) return h('section', { 'aria-label': 'Kost i dag', 'data-kost-i-dag': '', 'data-kost-i-dag-henter': '', style: card },
    h('h2', { style: { margin: '0 0 4px', color: '#edeae2', fontFamily: "'Playfair Display', Georgia, serif", fontSize: 24, lineHeight: 1.15, fontWeight: 400 } }, 'Kost i dag'),
    vaelgPlads,
    h('p', { role: 'status', 'aria-busy': true, style: { margin: 0, minHeight: 120 } }, 'Henter dagens kost…'))
  // 4418 (Marc 18. dec.: "den forvirrer [atleten]"; 15. dec.: "forvent ikke altid brugeren sætter sig og læser alt i kronologisk
  // rækkefølge, det skal være intuitivt"): med Ugen bag en knap er kortet "I dag": dagens måltider i tidsrækkefølge (ét tryk = spist),
  // et lille dagstal, Indkøb og Ugen som to knapper (knapper fra KostLag) og én knap til loggen. Også uden plan i dag.
  const kompakt = seUgen
  const raekkerPlan = kompakt ? iDagRaekker(planMeals, { spist: meal => !!meal.eaten || loggedeIds.has(meal.id) }) : []
  // 4425 (Marc 18. dec.: "en mulighed for individuel variation på dagen alt efter hvad der passer i livet"): atletens afvigelser
  // lægges oven på coachens måltider (som aldrig ændres), og resten af dagen skaleres i gram mod planens egne kcal og protein.
  const planSum = vaerdier(planMeals.flatMap(meal => meal.foods ?? []))
  // 4442: et planmåltid logget under sit navn (fx spist ude) regnes med de loggede tal, når resten af dagen rettes til.
  const loggetTal = meal => {
    // 4450: rækken findes på navn og tidspunkt (meal_logs har ingen måltids-id), så to rækker med samme navn ikke blandes.
    const row = loggetRaekkeFor(log.logs, meal, planMeals)
    return row ? { kcal: Number(row.kcal) || 0, protein: Number(row.protein) || 0 } : null
  }
  const variation = kompakt && afvigelser.handlinger.length > 0 && planMeals.length > 0
    ? dagMedAfvigelser(planMeals, afvigelser.handlinger, { maal: planSum, spist: meal => !!meal.eaten || loggedeIds.has(meal.id), nuMinut: kbhNu().date === date ? kbhNu().minut : null,
      spistTal: meal => loggedeIds.has(meal.id) ? loggetTal(meal) : null }) : null
  const tid = minut => `${String(Math.floor(minut / 60)).padStart(2, '0')}:${String(minut % 60).padStart(2, '0')}`
  const raekker = !variation ? raekkerPlan : variation.maaltider.map(v => {
    const r = raekkerPlan.find(x => x.id === v.id)
    if (!r) return null
    if (v.forbi) return r
    const vis = { ...r.meal, foods: v.foods }, tal = vaerdier(v.foods), aaben = v.status === 'aaben' || v.status === 'spist'
    // 4442: byttet og spist ude logges med ét tryk (logPost); spist med en afvigelse viser de loggede tal.
    const post = !r.spist ? logPost(v, r.meal.name) : null
    const spistAfvig = v.status === 'spist' && v.afvigelse
    return { ...r, minut: v.minut, tid: tid(v.minut), overskrift: r.overskrift.replace(/^kl\. \d{2}:\d{2}/, `kl. ${tid(v.minut)}`),
      afvigelse: v.afvigelse, status4425: v.status, ret: v.ret ?? (v.afvigelse === 'Byttet' ? null : r.ret),
      varer: aaben && v.status !== 'spist' ? planVarerLinje(vis) : spistAfvig ? null : v.status === 'spist' ? r.varer : null,
      tal: aaben && v.status !== 'spist' && v.foods.length ? `${Math.round(tal.kcal)} kcal · ${Math.round(tal.protein)} g protein` : v.status === 'ude' ? `ca. ${Math.round(v.fast.kcal)} kcal · ${Math.round(v.fast.protein)} g protein`
        : spistAfvig && v.logget ? `${Math.round(v.logget.kcal)} kcal · ${Math.round(v.logget.protein)} g protein` : v.status === 'spist' ? r.tal : null,
      fjernet: v.fjernet?.length ? `Uden ${v.fjernet.join(' og ').toLowerCase()} i dag (for lidt til at give mening).` : null,
      logPost: post, spaerret: r.spaerret || (!aaben && !post) || (v.afvigelse === 'Byttet' && !post && !r.spist), skaleret: v.skaleret === true && !post ? v.foods : null }
  }).filter(Boolean)
  // Brugertesten (4418: "appen siger ikke selv, hvad der er nu"): dagens næste måltid efter klokken har mærket Spis nu.
  const kbhIDag = kbhNu()
  const LOG_SOM_SPIST = 'Log som spist'
  const spisNu = nuId(raekker, kbhIDag.date === date ? kbhIDag.minut : null)
  // 4418: ingen tekst står to gange; to måltider af samme type får klokkeslættet med.
  const typeAf = r => String(typeNavn(r.meal?.name) ?? 'måltid').toLowerCase()
  const tilpasTekst = r => raekker.filter(x => typeAf(x) === typeAf(r)).length > 1 ? `Tilpas ${typeAf(r)} kl. ${r.tid}` : `Tilpas ${typeAf(r)}`
  const maaltidKnap = { ...control, width: '100%', textAlign: 'left', display: 'grid', gridTemplateColumns: '1fr auto', columnGap: 12, rowGap: 2, alignItems: 'center', padding: '10px 12px' }
  const iDagListe = raekker.length > 0 && h('ol', { 'data-i-dag-liste': '', style: { listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'grid', gap: 8 } },
    ...raekker.map(r => {
      const gemmer = busy(r.meal.name)
      const status = r.spist ? '✓ Spist' : gemmer ? 'Gemmer…' : r.afvigelse && r.spaerret ? r.afvigelse : r.spaerret ? 'Se Ugen' : r.logPost ? LOG_SOM_SPIST : r.id === spisNu ? 'Spis nu ○' : '○'
      const kanTilpasse = !r.spist && !gemmer && (!r.meal?.blocked && r.meal?.canSave !== false)
      const naeste = raekker.slice(raekker.indexOf(r) + 1).find(x => !x.spist && !x.spaerret && !x.afvigelse)
      return h('li', { key: r.id, 'data-afvigelse': r.afvigelse || undefined },
        h('button', { type: 'button', 'data-i-dag-maaltid': r.id, 'data-tid': r.tid, 'data-i-dag-spist': r.spist ? '' : undefined, 'data-i-dag-nu': r.id === spisNu ? '' : undefined,
          'aria-pressed': r.spist, disabled: r.spist || r.spaerret || gemmer,
          style: { ...maaltidKnap, ...(r.id === spisNu ? { border: '2px solid var(--gold, #e0b252)' } : {}), opacity: r.spist ? 0.7 : 1, cursor: r.spist || r.spaerret ? 'default' : 'pointer' },
          onClick: () => { if (!r.spist && !r.spaerret && !gemmer) r.logPost ? logAfvigelse(r) : spisMedGram(r) } },
        h('span', { style: { fontSize: 13, opacity: 0.8 } }, r.overskrift),
        // Ordre 4449: spist ude og byttet logges med et tryk; det står som en knap "Log som spist", ikke kun "Log ○".
        status === LOG_SOM_SPIST ? h('span', { 'data-log-som-spist': '', style: { gridRow: 1, gridColumn: 2, fontWeight: 700, whiteSpace: 'nowrap', fontSize: 14,
          padding: '6px 10px', borderRadius: 8, background: 'var(--gold, #e0b252)', color: '#16160f' } }, status) :
        h('span', { 'aria-hidden': status === '○' ? true : undefined, style: { gridRow: 1, gridColumn: 2, fontWeight: 600, whiteSpace: 'nowrap', fontSize: status === '○' ? 22 : 14, color: r.spist || r.id === spisNu ? 'var(--gold, #e0b252)' : undefined } }, status),
        r.ret && h('span', { style: { gridColumn: '1 / -1', fontWeight: 600 } }, r.ret),
        r.varer && h('span', { style: { gridColumn: '1 / -1', fontWeight: r.ret ? 400 : 600 } }, r.varer),
        r.tal && h('span', { style: { gridColumn: '1 / -1', fontSize: 14, opacity: 0.85 } }, r.tal),
        r.fjernet && h('span', { 'data-fjernet': '', style: { gridColumn: '1 / -1', fontSize: 13, opacity: 0.85 } }, r.fjernet),
        r.afvigelse && !r.spaerret && h('span', { style: { gridColumn: '1 / -1', fontSize: 13, color: 'var(--gold, #e0b252)' } }, r.afvigelse)),
        kanTilpasse && tilpasId !== r.id && h('button', { type: 'button', 'data-tilpas-knap': r.id,
          style: { ...control, minHeight: 36, padding: '2px 10px', marginTop: 4, fontSize: 14 }, onClick: () => aabnTilpas(r.id) }, tilpasTekst(r)),
        tilpasId === r.id && h(TilpasPanel, { meal: r.meal, minut: r.minut, naeste: naeste?.meal ?? null, ugensMaaltider, tilfoej: afvigelser.tilfoej,
          fortryd: afvigelser.fortryd, harAfvigelse: !!r.afvigelse, luk: () => setTilpasId(null) }))
    }),
    variation && h('li', { key: 'besked-4425', 'data-variation-besked': '', role: 'status', style: { fontWeight: 600 } },
      variation.besked ?? (variation.kunFlyt ? 'Dagens kcal og protein er de samme.' : 'Resten af dagen er rettet til, så du stadig rammer dagens kcal og protein.')),
    // 4487: blød advarsel, når en flytning giver flere end 2 måltider før kl. 16; flytningen er gemt alligevel.
    variation?.foer16 && h('li', { key: 'foer16-4487', 'data-foer16-advarsel': '', role: 'status', style: { fontSize: 14, color: 'var(--gold, #e0b252)' } }, variation.foer16))
  // Fast højde: beskeden skifter uden at flytte knapperne.
  // 4241: i det kompakte kort står beskederne (kø, fortryd) over log-knappen og fylder kun, når der er en besked.
  const beskeder = h('div', { style: { minHeight: kompakt && !note && !(koeAntal > 0) ? 0 : 24, marginTop: 4 } },
      note && h('p', { role: note.error ? 'alert' : 'status', 'aria-live': 'polite', style: { margin: 0, fontWeight: note.error ? 600 : 400 } }, note.text),
      note?.retry && h('button', { type: 'button', style: { ...control, minHeight: 32, padding: '2px 10px', marginTop: 4 }, disabled: note.koe && sender, onClick: note.retry }, note.retryText || 'Prøv igen'),
      // 3202: måltider, der ligger på telefonen (også efter genåbning), står her, til de er sendt.
      koeAntal > 0 && !note?.koe && h('p', { 'data-kost-koe': koeAntal, role: 'status', style: { margin: '4px 0 0', fontWeight: 600 } }, koeTekst(koeAntal)),
      koeAntal > 0 && !note?.koe && h('button', { type: 'button', style: { ...control, minHeight: 32, padding: '2px 10px', marginTop: 4 }, disabled: sender, onClick: sendKoe }, 'Prøv igen'),
      // Kostloggens egen fortrydelse (5 sekunder) for et forkert tryk.
      // 1933: Alt fra i går fortryder alle sine rækker, så længe den sidste rækkes fortrydelse (5 sekunder) gælder.
      note?.intent && groupRef.current?.intent === note.intent && log.undo?.token === groupRef.current.token && typeof tracker?.undoRows === 'function' && h('button', { type: 'button',
        style: { ...control, minHeight: 32, padding: '2px 10px', marginTop: 4 }, disabled: pending.length > 0,
        onClick: async () => {
          const { ids } = groupRef.current
          const antal = await tracker.undoRows(ids, `kost-i-dag-fortryd:${date}:${Date.now()}`)
          if (alive.current) setNote(antal === ids.length ? { text: `${ids.length} måltider fra i går er fortrudt.` }
            : { error: true, text: `${antal} af ${ids.length} måltider fra i går blev fortrudt. Resten er stadig gemt; se Logget i dag.` })
        } }, 'Fortryd'),
      // 2156: Alt som planlagt fortryder alle sine planrækker (markEaten giver ingen kort fortrydelse; rækkeiderne læses fra kostplanen).
      note?.intent && planGruppeRef.current?.intent === note.intent && typeof tracker?.undoRows === 'function' && h('button', { type: 'button',
        style: { ...control, minHeight: 32, padding: '2px 10px', marginTop: 4 }, disabled: pending.length > 0,
        onClick: async () => {
          const { mealIds } = planGruppeRef.current
          const ids = (controller?.snapshot?.().meals ?? []).filter(meal => mealIds.includes(meal.id) && meal.logId).map(meal => meal.logId)
          planGruppeRef.current = null
          const antal = ids.length > 0 ? await tracker.undoRows(ids, `kost-i-dag-fortryd:${date}:${Date.now()}`) : 0
          if (alive.current) setNote(antal === mealIds.length ? { text: `${mealIds.length} planmåltider er fortrudt.` }
            : { error: true, text: `${antal} af ${mealIds.length} planmåltider blev fortrudt. Resten er stadig gemt; se Logget i dag.` })
        } }, 'Fortryd'),
      note?.intent && fjernRef.current?.intent === note.intent && h('button', { type: 'button',
        style: { ...control, minHeight: 32, padding: '2px 10px', marginTop: 4 }, disabled: pending.length > 0, onClick: fortrydFjern }, 'Fortryd'),
      note?.intent && log.undo?.token === note.intent && typeof tracker?.undoLog === 'function' && h('button', { type: 'button',
        style: { ...control, minHeight: 32, padding: '2px 10px', marginTop: 4 }, disabled: pending.length > 0,
        onClick: async () => {
          const navn = log.undo.meal
          const ok = await tracker.undoLog(note.intent, `kost-i-dag-fortryd:${date}:${Date.now()}`)
          if (alive.current) setNote(ok === true ? { text: `${navn} er fortrudt.` } : { error: true, text: `${navn} blev ikke fortrudt. Det er stadig gemt.` })
        } }, 'Fortryd'))
  const naesteTekst = naesteKnapTekst(naeste)
  // 4251: knappen nævner retten på én linje (afkortet med ... ved smal skærm); uden ret skjules den.
  const naesteBlok = naeste && naesteTekst ? naeste.id === aabentId ? null : h('button', { type: 'button', 'data-kost-naeste': naeste.id, 'aria-label': `Åbn ${naesteTekst.replace(/^Næste: /, 'næste måltid: ')}`,
    style: { ...control, width: '100%', marginTop: 8, textAlign: 'left', display: 'grid', gap: 2, minWidth: 0 },
    onClick: () => { if (!aabnIUgen(naeste.id)) setLogAaben(true) } },
  h('span', { style: { fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, `${naesteTekst} ›`),
  (kcalProteinLinje(naeste) || planVarerLinje(naeste)) && h('small', { style: { opacity: 0.8, fontSize: 13 } }, kcalProteinLinje(naeste) || planVarerLinje(naeste)))
    : !naeste && planMeals.length > 0 && blocked.length === 0 && (open.length === 0
      ? h('p', { 'data-kost-alt-spist': '', style: { margin: '8px 0 0' } }, 'Alle dagens måltider fra planen er spist.')
      // 4383: dagens sidste måltid er spist; tidligere måltider står stadig i Ugen, men foreslås ikke som næste.
      : h('p', { 'data-kost-sidste-spist': '', style: { margin: '8px 0 0' } }, 'Dagens sidste måltid fra planen er spist.'))
  return h('section', { 'aria-label': 'Kost i dag', 'data-kost-i-dag': '', style: card },
    // Ordre 2370 (fund 9): samme serif-overskrift som Hjem og Beskeder; tallet brydes jævnt, så protein ikke står alene.
    h('h2', { style: { margin: '0 0 4px', color: '#edeae2', fontFamily: "'Playfair Display', Georgia, serif", fontSize: 24, lineHeight: 1.15, fontWeight: 400 } }, kompakt ? 'I dag' : 'Kost i dag'),
    // 4418: dagens måltider står først. 4474: kun vælgerens indgang står over dem, når der er retter at vælge imellem.
    vaelgPlads,
    iDagListe,
    kompakt && ingenPlan && h('p', { 'data-kost-ingen-plan': '', style: { margin: 0 } }, INGEN_PLAN_KORT),
    kompakt && nyPlan && h('div', { 'data-kost-ny-plan': nyPlan.date, style: { ...row, alignItems: 'center' } },
      h('span', null, `Ny kostplan fra ${ugedagDato(nyPlan.date)}`),
      h('button', { type: 'button', style: { ...control, minHeight: 44 }, onClick: nyPlan.onOpen }, 'Se planen')),
    kompakt && beskeder,
    h('p', { 'data-kost-i-dag-tal': '', 'data-i-dag-tal': kompakt ? '' : undefined,
      style: kompakt ? { margin: '10px 0 0', fontSize: 14, opacity: 0.85, textWrap: 'balance' } : { margin: 0, fontSize: '1.05em', textWrap: 'balance' } },
      // 4176: tal og enhed brydes aldrig; kun mellem bidderne. 4418: i I dag uden "I dag" foran (overskriften siger det).
      ...statusBidder(kompakt ? dagstal(statusLinje(log, pending, koe)) : statusLinje(log, pending, koe)).map((del, i) => i % 2 ? del : h('span', { key: i, 'data-tal-bid': '', style: { whiteSpace: 'nowrap' } }, del))),
    // Ordre 3003: pakke uden plan i dag. Kun tekst; vises ikke under hentning, ved læsefejl eller sammen med nyUge-linjen.
    !kompakt && ingenPlan && h('p', { 'data-kost-ingen-plan': '', style: { margin: '2px 0 0', opacity: 0.85 } }, INGEN_PLAN_TEKST),
    // 4418: Indkøb og Ugen som to knapper under dagstallet (KostLag ejer dem).
    kompakt && knapper,
    !kompakt && manglerLinje(log, pending, koe) && h('p', { 'data-kost-i-dag-mangler': '', style: { margin: '2px 0 0', fontWeight: 600 } }, manglerLinje(log, pending, koe)),
    maalLinje(log) && h('p', { 'data-kost-i-dag-maal': '', style: { margin: '2px 0 0', opacity: 0.85 } }, maalLinje(log)),
    // 4264: Næste nævner retten for alle dage med en plan, også uden Ugen under kortet. 4418: i I dag står måltiderne selv.
    !kompakt && !ingenPlan && naesteBlok,
    kompakt && h('button', { type: 'button', 'data-kost-log-knap': '', 'aria-expanded': logAaben, 'aria-controls': `kost-i-dag-log-${athleteId}`,
      style: { ...control, width: '100%', marginTop: 8 }, onClick: () => setLogAaben(!logAaben) }, logAaben ? LOG_LUK : LOG_AABN),
    h(kompakt ? 'div' : React.Fragment, kompakt ? { id: `kost-i-dag-log-${athleteId}`, hidden: !logAaben, 'data-kost-log': logAaben ? 'aaben' : 'lukket' } : null,
    vaegtBlok,
    // 1916: en sendt uge, der starter senere, står som én linje; "Se planen" åbner den i laget.
    !kompakt && nyPlan && h('div', { 'data-kost-ny-plan': nyPlan.date, style: { ...row, alignItems: 'center' } },
      h('span', null, `Ny kostplan fra ${ugedagDato(nyPlan.date)}`),
      h('button', { type: 'button', style: { ...control, minHeight: 44 }, onClick: nyPlan.onOpen }, 'Se planen')),
    !kompakt && beskeder,

    // 4418: i I dag logges hvert planmåltid med ét tryk på måltidet; loggen har kun Alt som planlagt (ingen enkelte måltider igen).
    (kompakt ? open.length > 1 || eaten.length > 0 || loggedeAlt.length > 0 : open.length > 0 || eaten.length > 0 || loggedeAlt.length > 0) && h('p', { style: label }, 'Fra din kostplan'),
    !kompakt && open.length > 1 && h('small', { style: { display: 'block', opacity: 0.75, fontSize: 12, margin: '0 0 6px' } }, 'Tryk på ét måltid, eller på Alt som planlagt for alle på én gang.'),
    open.length > 0 && h('div', { style: row },
      // 4241: i det kompakte kort står hvert måltid kun i Ugen (Ugens måltid har Spist); her står kun Alt som planlagt synligt.
      ...open.map(meal => h('span', { key: meal.id, hidden: kompakt, style: { display: kompakt ? 'none' : 'inline-flex', flexDirection: 'column', gap: 2, maxWidth: '100%' } },
      h('button', { type: 'button', style: open.length > 1 ? control : primary,
        disabled: busy(meal.name) || meal.canSave === false,
        'aria-label': `${meal.name}: spist som planlagt`,
        onClick: () => spisPlan(meal) },
      busy(meal.name) ? `Gemmer ${meal.name}…` : `${meal.name} som planlagt`),
      // 2369: hvad der skal spises, uden at åbne Vis detaljer.
      (harOpskrift(meal) ? kcalProteinLinje(meal) : planVarerLinje(meal)) && h('small', { style: { opacity: 0.75, fontSize: 12, lineHeight: 1.3 } }, harOpskrift(meal) ? kcalProteinLinje(meal) : planVarerLinje(meal)),
      // 3955 (fund 5): "Se opskrift" ved måltidet, når planen har opskrift_id; ukendt id viser ingenting.
      meal.opskriftId && h(MealRecipe, { meal, disabled: busy(meal.name) || meal.canSave === false,
        onSpistOpskrift: typeof controller?.markEatenAsRecipe === 'function' ? () => spisPlan(meal, true) : undefined }))),
      // 2156: ét tryk for resten af dagens åbne planmåltider; samme markEaten pr. måltid, ét Fortryd for gruppen.
      // Ordre 2370 (fund 4): Alt som planlagt er den ene primære knap og står øverst; de enkelte måltider er sekundære.
      open.length > 1 && h('button', { type: 'button', style: { ...primary, order: -1, width: '100%' }, disabled: pending.length > 0 || open.some(meal => meal.canSave === false),
        onClick: () => {
          // Prøv igen bruger samme gruppe; måltider, der allerede er gemt, logges ikke igen.
          const maaltider = open.map(meal => ({ id: meal.id, name: meal.name })), gemt = new Set()
          run(`${maaltider.length} planmåltider`, open.reduce((sum, meal) => ({ kcal: sum.kcal + meal.values.kcal, protein: sum.protein + meal.values.protein }), { kcal: 0, protein: 0 }),
            async intent => {
              for (const meal of maaltider) {
                if (gemt.has(meal.id)) continue
                if (await controller.markEaten(meal.id) !== true) {
                  // En uafklaret registrering kan være gemt; den må ikke prøves blindt igen.
                  const now = controller.snapshot()
                  return now?.phase === 'uncertain' ? { note: { error: true, text: `${meal.name}: ${now.message || 'Registreringen er uafklaret.'} Se måltidet i Ugen.`,
                    retry: () => { controller.load?.(); setNote(null) }, retryText: 'Hent dagen igen' } } : false
                }
                gemt.add(meal.id)
                // Næste måltid venter, til kostplanen har hentet dagen igen og rækken har fået sit rigtige id.
                const hentet = { subscribe: controller.subscribe, snapshot: controller.snapshot, ready: v => !!v?.meals?.find(item => item.id === meal.id)?.logId }
                if (!await whenReady([...sources, hentet])) return false
              }
              planGruppeRef.current = { intent, mealIds: maaltider.map(meal => meal.id) }
              return true
            }, { gemt: `${maaltider.length} planmåltider gemt som planlagt.`, kunGemte: true })
        } }, `Alt som planlagt (${open.length})`)),
    loggedeAlt.length > 0 && h('p', { style: { margin: '8px 0 0' } }, `Logget: ${loggedeAlt.map(meal => meal.name).join(', ')}`),
    // 2387: planmåltider, der er logget som andre retter end planen, beholder planens linje med varer.
    ...loggedeAlt.map(meal => [meal, (log.logs ?? []).find(row => String(row.meal ?? '').trim() === String(meal.name ?? '').trim() && andreRetterEndPlan(row, meal))])
      .filter(([, row]) => row)
      // 4001: en rettet portion (samme mad, skaleret ens) står som anden mængde, ikke som andre retter.
      .map(([meal, row]) => h('p', { key: 'andre-' + meal.id, 'data-kost-andre-retter': meal.id, 'data-kost-anden-maengde': andenMaengdeAfPlan(row, meal) ? '' : undefined, style: { margin: '4px 0 0', opacity: 0.85 } },
        andenMaengdeAfPlan(row, meal)
          ? `${meal.name}: logget med en anden mængde end planen (${fmt(row.kcal)} af ${fmt(meal.values.kcal)} kcal).`
          : `${meal.name}: logget som andre retter end planen. Planen: ${planVarerLinje(meal) ?? fmt(meal.values.kcal) + ' kcal'}`)),
    eaten.length > 0 && !kanRettePlan && h('p', { style: { margin: '8px 0 0' } }, `Spist: ${eaten.map(meal => meal.name).join(', ')}`),
    // 1924: tryk på et spist planmåltid åbner mængden udfyldt; Gem retter samme række.
    // 4173: rækken "Spist: Frokost · 270 g" sagde ikke, at et tryk retter gram; ledeteksten som ved Logget i dag.
    eaten.length > 0 && kanRettePlan && h('p', { 'data-kost-spist-ret': '', style: label }, 'Spist fra planen · tryk for at rette gram'),
    eaten.length > 0 && kanRettePlan && h('div', { style: row },
      ...eaten.map(meal => {
        const ret = h('button', { key: meal.id, type: 'button', style: control, disabled: !meal.logId || pending.length > 0,
          'aria-label': `Ret mængde: ${meal.name}`, 'aria-pressed': retPlan?.id === meal.id,
          onClick: () => setRet(retPlan?.id === meal.id ? null : { plan: meal.id, amount: String(Math.round(gramTotal(meal) * 10) / 10).replace('.', ',') }) },
        `Spist: ${meal.name} · ${fmt(gramTotal(meal))} g`)
        const raekke = fjernbare.find(item => item.id === meal.logId)
        // 1940: Fjern i samme række som planmåltidets Ret.
        return !raekke ? ret : h('span', { key: meal.id, style: { display: 'inline-flex', flexWrap: 'wrap', gap: 4, maxWidth: '100%' } }, ret,
          h('button', { type: 'button', style: fjernKnap, disabled: pending.length > 0, 'aria-label': `Fjern måltid: ${String(raekke.meal ?? '').trim()}`,
            onClick: () => fjern(raekke) }, 'Fjern'))
      })),
    // 4229: feltet får fokus med tallet markeret, så det nye tal skrives direkte; Enter gemmer (formular).
    retPlan && h('form', { role: 'group', 'aria-label': `Ret mængde: ${retPlan.name}`, style: { ...row, alignItems: 'center' },
      onSubmit: event => { event.preventDefault(); if (planNy && pending.length === 0) gemPlan() } },
      h('input', { type: 'text', inputMode: 'decimal', value: ret.amount, 'aria-label': `Ny mængde ${retPlan.name}`, autoFocus: true,
        onFocus: event => event.currentTarget.select?.(),
        style: { ...control, cursor: 'text', width: '5.5rem' }, onChange: event => setRet({ ...ret, amount: event.currentTarget.value }) }),
      h('span', null, 'g'),
      h('button', { type: 'button', style: primary, disabled: !planNy || pending.length > 0, 'aria-label': `Gem ${retPlan.name}`, onClick: gemPlan },
        planNy ? `Gem · ${fmt(planNy.values.kcal)} kcal` : 'Gem'),
      h('button', { type: 'button', style: { ...control, background: 'transparent' }, onClick: () => setRet(null) }, 'Annuller')),
    !kompakt && blocked.length > 0 && h('p', { style: { margin: '8px 0 0' } }, `${blocked.map(meal => meal.name).join(', ')} skal kontrolleres: åbn måltidet i Ugen.`),

    // 2137: fast base plus fri kcal-pulje. Kun når coachen har sat et niveau over 0 %; ellers vises intet nyt.
    fri && h('div', { 'data-kost-fri': fri.pulje, role: 'group', 'aria-label': 'Fri pulje i dag' },
      h('p', { style: label }, `Fri i dag: ${fmt(fri.pulje)} kcal`),
      h('p', { 'data-kost-fri-status': '', style: { margin: '4px 0 0' } },
        fri.over ? `Brugt ${fmt(fri.brugt)} kcal, ${fmt(-fri.tilbage)} over puljen.` : `Brugt ${fmt(fri.brugt)} kcal, ${fmt(fri.tilbage)} tilbage.`),
      ugeLinje && h('p', { 'data-kost-fri-uge': '', style: { margin: '4px 0 0', opacity: 0.85 } }, ugeLinje),
      h('div', { style: row },
        ...FRI_STOERRELSER.map(item => h('button', { key: item.id, type: 'button', style: control, disabled: busy(`Fri: ${item.id}`),
          'aria-label': `Fri mad ${item.navn.toLowerCase()}, ${item.kcal} kcal`, onClick: () => logFri(friPost(item.id)) },
        `${item.navn} · ${item.kcal} kcal`))),
      h('div', { style: { ...row, alignItems: 'center' } },
        h('input', { type: 'text', inputMode: 'numeric', value: friKcal, 'aria-label': 'Fri mad i kcal', placeholder: 'kcal',
          style: { ...control, cursor: 'text', width: '5.5rem' }, onChange: event => setFriKcal(event.currentTarget.value) }),
        h('button', { type: 'button', style: primary, disabled: !friPost(null, friKcal) || pending.length > 0, 'aria-label': 'Log fri mad',
          onClick: () => logFri(friPost(null, friKcal)) }, 'Log fri mad'))),

    (iGaar.length > 0 || gentag.length > 0) && h('p', { style: label }, 'Spist igen'),
    (iGaar.length > 0 || gentag.length > 0) && h('div', { style: row },
      iGaar.length > 0 && h('button', { type: 'button', style: primary, disabled: pending.length > 0,
        onClick: () => {
          // 1934: Prøv igen bruger samme gruppe; rækker, der allerede er gemt, logges ikke igen.
          const gruppe = { gemt: new Set(), ids: [] }
          run(`${iGaar.length} måltider fra i går`, iGaar.reduce((sum, meal) => ({ kcal: sum.kcal + meal.kcal, protein: sum.protein + meal.protein }), { kcal: 0, protein: 0 }),
            async intent => {
            // 1933: rækkeiderne gemmes, så ét Fortryd kan fjerne hele gruppen igen.
            for (const [i, meal] of iGaar.entries()) {
              if (gruppe.gemt.has(i)) continue
              const iKoe = readMealQueue(athleteId).length
              if (await tracker.log(meal, `${intent}:${i}`) !== true) {
                // 3202: intet net; rækken ligger på telefonen, og resten af gruppen lægges ved siden af.
                if (readMealQueue(athleteId).length > iKoe) { gruppe.gemt.add(i); continue }
                return false
              }
              gruppe.gemt.add(i)
              if (!await whenReady(sources)) return false
              const undo = tracker.snapshot?.()?.undo
              if (undo?.token === `${intent}:${i}` && undo.rowId) gruppe.ids.push(undo.rowId)
            }
            if (gruppe.ids.length === iGaar.length) groupRef.current = { intent, token: `${intent}:${iGaar.length - 1}`, ids: gruppe.ids }
            return true
          }, { get fejl() { return gruppe.gemt.size > 0 ? `${gruppe.gemt.size} af ${iGaar.length} måltider fra i går blev gemt. Tryk Prøv igen for resten.` : undefined } })
        } },
      iGaarAndre ? 'Spis som i går (andre retter end planen)' : `Alt fra i går (${iGaar.length})`),
      ...gentag.map(meal => {
        // 2604: samme navn flere gange i listen får kcal, så knapperne kan skilles ad.
        const navn = gentag.filter(item => item.meal === meal.meal).length > 1 && Number.isFinite(meal.kcal) ? `${meal.meal} · ${fmt(meal.kcal)} kcal` : meal.meal
        const anden = andenMaengde(log, meal)
        const igen = h('button', { key: JSON.stringify([meal.meal, meal.kcal, meal.protein]), type: 'button', style: control,
          disabled: busy(meal.meal) || busy(spistIgenMedPlannavn(meal, open).plannavn), 'aria-label': `Spist igen: ${navn}`, onClick: () => spistIgen(meal) }, navn)
        // 1921: samme måltid med en anden mængde; felt og Log står straks åbne (3 tryk mod 4).
        return !anden ? igen : h('span', { key: JSON.stringify([meal.meal, meal.kcal, meal.protein]), style: { display: 'inline-flex', gap: 4 } }, igen,
          h('button', { type: 'button', style: control, disabled: busy(meal.meal), 'aria-label': `Anden mængde: ${meal.meal}`,
            onClick: () => { setChosen(anden); setQuery('') } }, 'Ret g'))
      })),

    // 1923: tryk på et logget måltid åbner mængden udfyldt; Gem retter samme række.
    // 1940: samme række har Fjern (1936, Fortryd i beskeden); ingen bekræftelsesdialog.
    listen.length > 0 && h('p', { style: label }, kanRetteNogen(listen, redigerbare) || egneRedigerbare.size > 0 ? 'Logget i dag · tryk på navnet for at rette mængden' : 'Logget i dag'),
    listen.length > 0 && h('ul', { style: { listStyle: 'none', margin: '8px 0 0', padding: 0 } },
      ...listen.map(raekke => {
        const navn = String(raekke.meal ?? '').trim(), item = logget.find(x => x.id === raekke.id)
        return h('li', { key: raekke.id, style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 4 } },
          item ? h('button', { type: 'button', style: { ...control, minWidth: 0, overflowWrap: 'anywhere', textAlign: 'left' }, disabled: pending.length > 0,
            'aria-label': `Ret mængde: ${item.row.meal}`, 'aria-pressed': retItem?.id === item.id,
            onClick: () => setRet(retItem?.id === item.id ? null : { id: item.id, amount: String(item.grams) }) }, item.row.meal)
            : egneRedigerbare.has(raekke.id) ? h('button', { type: 'button', style: { ...control, minWidth: 0, overflowWrap: 'anywhere', textAlign: 'left' }, disabled: pending.length > 0,
              'aria-label': `Ret måltid: ${navn}`, 'aria-pressed': retEgne?.id === raekke.id,
              onClick: () => setRetEgne(retEgne?.id === raekke.id ? null : { id: raekke.id, forsoegt: false,
                values: Object.fromEntries(manualFields.map(([key]) => [key, raekke[key] == null ? '' : String(raekke[key])])) }) }, navn)
            : h('span', { style: { minWidth: 0, overflowWrap: 'anywhere' } }, navn),
          fjernbarIds.has(raekke.id) && h('button', { type: 'button', style: fjernKnap, disabled: pending.length > 0, 'aria-label': `Fjern måltid: ${navn}`,
            onClick: () => fjern(raekke) }, 'Fjern'))
      })),
    retItem && h('div', { role: 'group', 'aria-label': `Ret mængde: ${retItem.name}`, style: { ...row, alignItems: 'center' } },
      h('input', { type: 'text', inputMode: 'decimal', value: ret.amount, 'aria-label': `Ny mængde ${retItem.name}`,
        style: { ...control, cursor: 'text', width: '5.5rem' }, onChange: event => setRet({ ...ret, amount: event.currentTarget.value }) }),
      h('span', null, 'g'),
      h('button', { type: 'button', style: primary, disabled: !retNy || !!retUkendt || pending.length > 0, 'aria-label': `Gem ${retItem.name}`, onClick: gemRet },
        retUkendt ? `Ukendt ${retUkendt}: ret med egne tal` : retNy ? `Gem · ${fmt(retNy.kcal)} kcal` : 'Gem'),
      h('button', { type: 'button', style: { ...control, background: 'transparent' }, onClick: () => setRet(null) }, 'Annuller')),
    retEgneRaekke && h('div', { role: 'group', 'aria-label': `Ret måltid: ${String(retEgneRaekke.meal ?? '').trim()}`, style: { marginTop: 8, display: 'grid', gap: 8 } },
      ...manualFields.map(([key, navn]) => h('label', { key, style: { display: 'grid', gap: 4 } }, navn,
        h('input', { type: 'text', inputMode: key === 'meal' ? 'text' : 'decimal', value: retEgne.values[key] ?? '', autoComplete: 'off', 'aria-label': navn,
          'aria-invalid': retEgne.forsoegt && retEgneFejl.some(e => e.key === key) ? 'true' : 'false',
          style: { ...control, cursor: 'text', width: '100%' },
          onChange: event => { const value = event.currentTarget.value; setRetEgne(nu => nu && { ...nu, values: { ...nu.values, [key]: value } }) } }))),
      retEgne.forsoegt && retEgneFejl.length > 0 && h('p', { role: 'status', style: { margin: 0 } }, [
        retEgneFejl.some(e => e.missing) ? `Mangler: ${retEgneFejl.filter(e => e.missing).map(e => e.label).join(', ')}.` : '',
        retEgneFejl.some(e => !e.missing) ? `Angiv gyldige værdier: ${retEgneFejl.filter(e => !e.missing).map(e => e.label).join(', ')}.` : ''].filter(Boolean).join(' ')),
      h('div', { style: row },
        h('button', { type: 'button', style: primary, disabled: pending.length > 0, onClick: gemRetEgne }, 'Gem ændring'),
        h('button', { type: 'button', style: { ...control, background: 'transparent' }, onClick: () => setRetEgne(null) }, 'Annuller rettelse'))),
    // 4288: historikken fra den gamle dagbog (seneste 30 dage), samme tal og tekster.
    log.loaded && Array.isArray(log.historyRows) && h('button', { type: 'button', style: { ...control, marginTop: 12 }, 'aria-expanded': historik,
      onClick: () => setHistorik(!historik) }, 'Se historik'),
    historik && Array.isArray(log.historyRows) && h(Historik, { rows: log.historyRows, targets: log.profileTargets || log.targets }),

    water,

    h('p', { style: label }, h('label', { htmlFor: `kost-i-dag-nyt-${athleteId}` }, 'Nyt måltid')),
    h('input', { id: `kost-i-dag-nyt-${athleteId}`, type: 'search', value: query, autoComplete: 'off',
      placeholder: 'Skriv fx skyr, banan eller kylling', 'aria-label': 'Nyt måltid',
      style: { ...control, cursor: 'text', width: '100%', marginTop: 8 },
      onChange: event => { setQuery(event.currentTarget.value); setChosen(null) } }),
    query.trim().length >= 2 && !valgt && h('div', { role: 'group', 'aria-label': 'Forslag', style: row },
      ...valg.meals.map(meal => h('button', { key: 'm' + JSON.stringify([meal.meal, meal.kcal]), type: 'button', style: control,
        'aria-label': `Log ${meal.meal}`, onClick: () => { if (laast()) return; logMeal(meal); setQuery('') } }, meal.meal)),
      ...valg.foods.map(item => h('button', { key: 'f' + item.index, type: 'button', style: control,
        'aria-label': `Vælg ${item.food.name}`, onClick: () => choose(item) }, item.food.name)),
      h('button', { type: 'button', style: { ...control, background: 'transparent' }, 'aria-expanded': !!egne,
        onClick: () => egne ? setEgne(null) : typeof tracker?.log === 'function' ? setEgne({ values: { meal: query.trim() }, forsoegt: false }) : setNote({ error: true, text: 'Kostloggen er ikke klar. Prøv igen om lidt.' }) },
        valg.meals.length || valg.foods.length ? 'Egne tal' : 'Ikke fundet: notér med egne tal')),
    egne && h('div', { role: 'group', 'aria-label': 'Egne tal', 'data-egne-tal': '', style: { marginTop: 8, display: 'grid', gap: 8 } },
      ...manualFields.map(([key, navn]) => h('label', { key, style: { display: 'grid', gap: 4 } }, navn,
        h('input', { type: 'text', inputMode: key === 'meal' ? 'text' : 'decimal', value: egne.values[key] ?? '', autoComplete: 'off',
          'aria-invalid': egne.forsoegt && egneFejl.some(e => e.key === key) ? 'true' : 'false',
          style: { ...control, cursor: 'text', width: '100%' },
          onChange: event => { const value = event.currentTarget.value; setEgne(nu => nu && { ...nu, values: { ...nu.values, [key]: value } }) } }))),
      egne.forsoegt && egneFejl.length > 0 && h('p', { role: 'status', style: { margin: 0 } }, [
        egneFejl.some(e => e.missing) ? `Mangler: ${egneFejl.filter(e => e.missing).map(e => e.label).join(', ')}.` : '',
        egneFejl.some(e => !e.missing) ? `Angiv gyldige værdier: ${egneFejl.filter(e => !e.missing).map(e => e.label).join(', ')}.` : ''].filter(Boolean).join(' ')),
      h('div', { style: row },
        h('button', { type: 'button', style: primary, disabled: pending.length > 0, onClick: logEgne }, pending.length > 0 ? 'Gemmer…' : 'Log egne tal'),
        h('button', { type: 'button', style: { ...control, background: 'transparent' }, onClick: () => setEgne(null) }, 'Fortryd'))),
    customNote && h('p', { role: 'status', style: { margin: '8px 0 0' } }, customNote),
    valgt && h('div', { ref: mangdeRef, role: 'group', 'aria-label': `Mængde: ${valgt.name}`, style: { ...row, alignItems: 'center' } },
      h('input', { type: 'text', inputMode: 'decimal', value: valgt.amount, 'aria-label': `Mængde ${valgt.name}`,
        style: { ...control, cursor: 'text', width: '5.5rem' },
        onChange: event => setChosen({ ...valgt, amount: event.currentTarget.value }) }),
      units.length > 1 ? h('select', { value: String(valgt.unit), 'aria-label': `Enhed ${valgt.name}`, style: control,
        onChange: event => setChosen({ ...valgt, unit: Number(event.currentTarget.value), amount: event.currentTarget.value === '0' ? String(tracker?.foodAmount?.(valgt.index) ?? 100) : '1' }) },
      ...units.map((unit, i) => h('option', { key: unit.label, value: String(i) }, unit.label))) : h('span', null, 'g'),
      h('button', { type: 'button', style: primary, disabled: !portion, 'aria-label': `Log ${valgt.name}`, onClick: logFood },
        portion ? `Log · ${fmt(portion.kcal)} kcal` : 'Log'),
      h('button', { type: 'button', style: { ...control, background: 'transparent' }, onClick: () => setChosen(null) }, 'Fortryd'))))
}

const historikDato = new Intl.DateTimeFormat('da-DK', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
// 4288: Se historik flyttet fra den gamle dagbog (view.mjs); samme beregning (historyDays, historyMacros) og samme tekster.
function Historik({ rows, targets }) {
  const days = historyDays(rows, targets), macros = historyMacros(rows)
  return h('div', { 'data-kost-historik': '', style: { marginTop: 8 } },
    h('h3', { style: { margin: '8px 0 4px', fontSize: '1.05rem' } }, 'Historik · seneste 30 dage'),
    h('p', { style: { margin: 0, opacity: 0.85, fontSize: 13 } }, 'Sammenligning bruger profilens nuværende mål, ikke historiske planmål.'),
    !days.length && h('p', { style: { margin: '4px 0 0' } }, 'Ingen registreringer i perioden.'),
    ...days.map(day => {
      const dayMacros = macros.get(day.date), reached = historyReachedText(day.reached)
      return h('section', { key: day.date, style: { marginTop: 8 } },
        h('h4', { style: { margin: 0 } }, h('time', { dateTime: day.date }, historikDato.format(new Date(day.date + 'T00:00:00Z')))),
        h('p', { style: { margin: 0, opacity: 0.85 } }, day.kcal === null || day.protein === null ? 'Næringsdata skal kontrolleres'
          : `${displayNumber(day.kcal)} kcal · ${displayNumber(day.protein)} g protein`),
        dayMacros && day.kcal !== null && h('p', { style: { margin: 0, opacity: 0.85 } }, dagHarAnslaaet(rows, day.date) ? `Kulhydrat ca. ${displayNumber(dayMacros.carb)} g · fedt ca. ${displayNumber(dayMacros.fat)} g (anslået)` : `Kulhydrat ${displayNumber(dayMacros.carb)} g · fedt ${displayNumber(dayMacros.fat)} g`),
        reached && h('p', { style: { margin: 0, fontSize: 13, color: reached === 'Mål nået' ? 'var(--gold)' : 'var(--ink)' } }, reached),
        h('ul', { style: { margin: '4px 0 0', paddingLeft: 18 } },
          ...rows.filter(row => row.date === day.date && !isDayReceipt(row)).map((row, i) => h('li', { key: row.id ?? i }, mealLabel(row.meal) + ' · ' + mealNutritionText(row)))))
    }))
}

// 4241: knappen i det kompakte kort åbner loggen for i dag (vægt, planmåltider, nyt måltid og vand).
export const LOG_AABN = 'Log mad eller vægt i dag'
export const LOG_LUK = 'Luk log for i dag'
// 4233: laget rummer nu kun det, der ikke står i Kost i dag eller Ugen (kostlog, vægt, kostvane, vand); navnet siger det.
// 4288: vægt, nyt måltid, dagbogens Ret og Fjern, historik og vand står nu kun i Kost i dag; laget har kostvane, favoritter, skabeloner og Ugeplan.
export const LAG_NAVN = 'Kostvane, favoritter og ugeplan'
export const LAG_SKJUL = 'Skjul kostlog'
export const INGEN_PLAN_TEKST = 'Ingen kostplan fra din coach i dag. Du kan stadig logge mad og vand.'
// 4418: i I dag står knappen til loggen lige under; teksten siger kun, at der ingen plan er.
export const INGEN_PLAN_KORT = 'Ingen kostplan i dag.'

const device = () => { try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null } }

// Laget "Vis detaljer": alt det gamle står uændret og monteret i children; det
// skjules kun. Valget huskes pr. atlet på enheden. Uden en skrivbar dag i dag
// (fremtidig dato, anden dag) vises laget åbent som før.
export function KostLag({ quick, bevarIDag = false, preview, athleteId, date, checkin, controller, planHenter = false, weight, water,
  noPlanToday = false, client, onShowPlan, planSeen = false, planRevision, onSeen, nyUge = false, ugeOverblik = null, indkoeb = null, children }) {
  const [details, setDetails] = useState(() => ({ athleteId, open: laesDetaljer(device(), athleteId) }))
  // 4418: Ugen står bag en knap ved siden af Indkøb; Hjems "Se ugens måltider" (4152) åbner den.
  const [ugeAaben, setUgeAaben] = useState(() => seUgenBestilt())
  // Åbner noget et måltid i Ugen (aabnIUgen), vises Ugen.
  useEffect(() => lytAabnIUgen(() => setUgeAaben(true)), [])
  const detailsOpen = details.athleteId === athleteId ? details.open : laesDetaljer(device(), athleteId)
  const setOpen = next => { gemDetaljer(device(), athleteId, next); setDetails({ athleteId, open: next }) }
  const layerOpen = !quick || detailsOpen || preview
  // 1916: læs den næste sendte uge kun, når Kost i dag er vist uden planmåltider.
  // Kun læsning; fejl eller ingen plan giver ingen linje.
  const wantNext = quick && noPlanToday && typeof onShowPlan === 'function'
  // Én læsning pr. atlet, dag og klient: StrictMode og et midlertidigt skjult Kost i dag læser ikke igen.
  const [next, setNext] = useState(null)
  const nextRead = useRef(null)
  useEffect(() => {
    if (!wantNext) return undefined
    let live = true
    const r = nextRead.current
    // 3457: en læsefejl glemmes, så næste gang Kost i dag vises, læses igen.
    const fresh = () => { const entry = { athleteId, date, client }
      entry.promise = readNextPlanStart({ client, athleteId, today: date, onFail: () => { if (nextRead.current === entry) nextRead.current = null } })
      return (nextRead.current = entry) }
    const read = r?.athleteId === athleteId && r?.date === date && r?.client === client ? r : fresh()
    void read.promise.then(start => { if (live) setNext({ athleteId, date, client, start }) })
    return () => { live = false }
  }, [wantNext, client, athleteId, date])
  const nextStart = wantNext && next?.athleteId === athleteId && next?.date === date && next?.client === client ? next.start : null
  // Laget åbnes kun for denne visning; atletens husket valg for "Vis detaljer" ændres ikke.
  // 1914: Se planen viser den sendte uge og tæller som set.
  const nyPlan = nextStart ? { date: nextStart, onOpen: () => { setDetails({ athleteId, open: true }); onShowPlan(nextStart); onSeen?.() } } : null
  // 1914: set-mærket, når dagens planmåltider står synligt (KostDayFrame giver planSeen),
  // eller når atleten åbner det gamle kostplankort bag "Vis detaljer".
  const seenNow = planSeen || (quick && detailsOpen)
  // 3597: en gensendt dag er en ny planversion; den markeres, når den står synligt.
  useEffect(() => { if (seenNow) onSeen?.(planRevision) }, [seenNow, onSeen, planRevision])
  // 4288: vandet står ét sted: i loggen i Kost i dag, når den vises; ellers nederst i laget som før.
  const waterLog = h('div', { key: 'vand', 'data-kost-vand-log': '' }, h(WaterDayLog, { ...water, compact: false }))
  // 3983: den allerede læste næste plan (nextStart) gives videre til kostvanekortet som planKommende (7 dage); ingen ny læsning.
  const kids = [].concat(children).map(kid => nextStart && React.isValidElement(kid) && kid.key === 'kostvane' ? React.cloneElement(kid, { planKommende: 7 }) : kid)
  // 4418 (Marc 18. dec.: "den forvirrer"): under dagens måltider står Indkøb og Ugen som to knapper; Ugen vises først ved tryk.
  const medKnapper = quick && !!ugeOverblik
  const knapper = medKnapper ? h('div', { 'data-kost-knapper': '', style: { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 } },
    React.isValidElement(indkoeb) ? React.cloneElement(indkoeb, { taet: true }) : indkoeb,
    h('button', { type: 'button', 'data-kost-ugen-knap': '', 'aria-expanded': ugeAaben, style: control, onClick: () => setUgeAaben(!ugeAaben) }, ugeAaben ? 'Luk Ugen' : 'Ugen')) : null
  return h('div', { style: { textAlign: 'left' } },
    // Ordre 2145: kostklient, hul efter sidste sendte dag. Står over alt andet, så Kost ikke ser tom ud.
    nyUge && h('section', { 'data-ny-kostuge': '', role: 'status', 'aria-label': NY_KOSTUGE_TEKST, style: card },
      h('h2', { style: { margin: '0 0 8px', fontSize: '1.15rem' } }, NY_KOSTUGE_TEKST),
      h('p', { style: { margin: 0 } }, 'Du kan stadig logge mad og vægt her, indtil den er sendt.')),
    // 4288: "Nyt måltid" og Egne tal bruger kun kostloggens log (tracker.log); intet åbner den gamle formular.
    // 4294: under en kommende dag (bevarIDag) står kortet skjult og monteret, så kladden i Nyt måltid overlever; vandet står så i laget.
    (quick || bevarIDag) && h('div', { key: 'kost-i-dag', hidden: !quick, inert: !quick || undefined, 'data-kost-i-dag-ramme': quick ? 'vist' : 'skjult' },
      h(KostIDag, { planHenter, tracker: checkin, controller, athleteId, date, weight, client, water: quick ? waterLog : null, nyPlan, ingenPlan: noPlanToday && !nyUge, seUgen: !!ugeOverblik, skjult: !quick, knapper,
        // 4424 + 4474: "Vælg dine retter" står øverst i I dag-kortet, når der er retter at vælge imellem (ellers intet).
        vaelg: quick && client ? h(VaelgRetter4424, { key: 'vaelg-4424', client, athleteId, today: date }) : null })),
    // 4233: indkøb som én knap "Indkøb (N varer)"; listen hentes efter behov. 4418: med Ugen står den i kortet (knapper).
    !medKnapper && indkoeb,
    // 4101: Ugen (alle ugens måltider på ét blik) står i Kost, uden for laget. 4418: monteret, men skjult til tryk på Ugen.
    medKnapper ? h('div', { key: 'ugen-lag', hidden: !ugeAaben, 'data-kost-ugen': ugeAaben ? 'aaben' : 'lukket' }, ugeOverblik) : ugeOverblik,
    quick && h('div', { style: { padding: '0 16px 8px' } },
      h('button', { type: 'button', style: control, 'aria-expanded': layerOpen, 'aria-controls': `kost-detaljer-${athleteId}`,
        onClick: () => setOpen(!detailsOpen) }, layerOpen ? LAG_SKJUL : LAG_NAVN)),
    // Ordre 3102 + 3959: vandkortet ligger nederst i det åbne lag, bag en lukket knap.
    h('div', { id: `kost-detaljer-${athleteId}`, hidden: !layerOpen, 'data-kost-detaljer': layerOpen ? 'aaben' : 'lukket' },
      ...kids,
      // 3959 (fund 10): væskemålet ligger nederst bag en lukket knap, så kostvane og indkøb står øverst. Intet fjernet.
      layerOpen && !quick && h('details', { key: 'vand-lag', 'data-kost-vand': '' },
        h('summary', { style: { ...control, cursor: 'pointer', display: 'flex', alignItems: 'center' } }, 'Vand og væskemål'), waterLog)))
}
