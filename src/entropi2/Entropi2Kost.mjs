import { createElement, useEffect, useRef, useState } from 'react'
import { sharePlanCapabilityProbes } from './kostplan/planAdapter.mjs'
import { mountNutritionScreen } from './nutrition/index.mjs'
import { loadEntropi2Styles } from './styles.mjs'
import { mountExistingTracker } from './kostplan/atlet/trackerAdapter.mjs'
import { createKostDaySession } from './kostplan/atlet/daySession.mjs'
import KostDayFrame from './kostplan/atlet/KostDayFrame.mjs'
import ApprovedPlanShopping from './kostplan/atlet/ApprovedPlanShopping.mjs'
import KostFaelles from './kostplan/faelles/KostFaelles.mjs'
import { iHusstand } from './kostplan/faelles/faellesKlient.mjs'
import KostPraeferencer from './kostplan/praeferencer/KostPraeferencer.mjs'
import { markSentWeekSeen, markOncePerVersion } from './kostplan/atlet/markSeen.mjs'
import { laesKostHul } from './kostplan/atlet/nyKostuge.mjs'
import { calendarDay } from '../calendarDate.js'
import { startDayClock } from './dayClock.mjs'

// Montering af kostskærmen med de aktuelle vægtprops. Navigation går altid til den nyeste handler.
export function mountKost(host, { athlete, date, client, foods, storage, contracts }, latest, weight = {}) {
  const mount = contracts ? mountExistingTracker : mountNutritionScreen
  return mount(host, {
    enabled: true, contracts, kompakt: true,
    // 2942: med kostloggens checkin viser KostDayFrame Din uge øverst i Uge og indkøb; trackeren viser den så ikke igen.
    ...(contracts ? { dinUgeUdenfor: true } : {}),
    entropi2: true, athlete, date, client, foods, storage,
    onNavigate: route => latest.current.onNavigate?.(route),
    onCoach: () => latest.current.onCoach?.(),
    // Entropi 2: følger skærmen dags dato, bestemmes datoen ved gemning; ellers den valgte dato.
    currentDay: () => (typeof latest.current.currentDay === 'function' ? latest.current.currentDay() : date),
    onDayChanged: day => latest.current.onDayChanged?.(day),
    ...weight,
  })
}

// APP-KOST-START1: vægtprops videresendes uden genmontering. OFF-cleanup har ingen updateWeight.
export function forwardKostWeight(cleanup, { weightLogs, weightInput, onWeightInput, logWeight, savingWeight, weightStatus, retryWeight } = {}) {
  cleanup?.updateWeight?.({ weightLogs, weightInput, onWeightInput, logWeight, savingWeight, weightStatus, retryWeight })
}

// React may replace the outer host when the optional disclosure appears.
// The session moves its existing imperative content into that host, preserving
// unfinished tracker input, pending writes and weight handlers.
export function KostTrackerHost({ session, screen, weight }) {
  const root = useRef(null)
  useEffect(() => {
    if (!session || !root.current) return undefined
    return session.attachTracker(root.current, weight)
  }, [session])
  const { weightLogs, weightInput, onWeightInput, logWeight, savingWeight, weightStatus, retryWeight } = weight
  useEffect(() => {
    forwardKostWeight(screen.current, { weightLogs, weightInput, onWeightInput, logWeight, savingWeight, weightStatus, retryWeight })
  }, [weightLogs, weightInput, onWeightInput, logWeight, savingWeight, weightStatus, retryWeight])
  return createElement('div', { ref: root, 'data-entropi2-kost': '' },
    !session && createElement('p', { role: 'status', style: { padding: 16 } },
      'Henter kostlog og vejning… Her kan du logge dagens mad og vejning og arbejde videre med din lokale Ugeplan.'))
}

// 4232: for en familie (accepteret i en husstand) står Fælles, familiens liste og aftensmad, øverst under Kost; ellers
// nederst som før. faelles har nøglen 'faelles' og samme nøgle begge steder, så den flyttes og ikke monteres igen, når svaret kommer.
export function FaellesOeverst({ client, athleteId, dele, faelles }) {
  // 4243: null = svaret kendes ikke endnu; så vises intet Fælles-kort (ellers står det nederst og hopper til toppen).
  const [familie, setFamilie] = useState(null)
  useEffect(() => {
    let aktiv = true
    setFamilie(null)
    if (client && athleteId) void iHusstand(client, athleteId).then(ja => { if (aktiv) setFamilie(ja) })
    else setFamilie(false)
    return () => { aktiv = false }
  }, [client, athleteId])
  return createElement('div', null, ...(familie === null ? dele : familie ? [faelles, ...dele] : [...dele, faelles]))
}

// Independent read-only shopping state; the normal tracker remains mounted.
// 4233: indkøb står som én knap "Indkøb (N varer)" under Ugen (KostLag), uden for laget; listen tegnes ved tryk.
function KostShoppingFrame(props) {
  return createElement(FaellesOeverst, { client: props.client, athleteId: props.athleteId, dele: [
    createElement(KostDayFrame, { key: 'dag', ...props, shopping: createElement(ApprovedPlanShopping, { key: 'shopping', enabled: true, athleteId: props.athleteId,
      today: props.date, client: props.client, currentDay: props.currentDay, husstand: true, foldet: true }) }),
    // 4191: de seks kostønsker (som skillen entropi-kost). Vises kun, når tabellen findes.
    // 4233: skemaet ligger bag én lukket knap, så det ikke fylder Kost (1032 px åbent ved 390 px).
    createElement(KostPraeferencer, { key: 'praef', client: props.client, athleteId: props.athleteId, hvem: 'du', foldet: true })],
    // 4099: Fælles (husstand). Vises kun, når husstandens tabeller findes.
    faelles: createElement(KostFaelles, { key: 'faelles', enabled: true, athleteId: props.athleteId, today: props.date, client: props.client }) })
}

// 3677: et nyt foods-array med samme indhold må ikke genmontere trackeren (en halvskrevet registrering tabes).
// Samme reference giver samme svar; ny reference sammenlignes på indholdet og beholder den gamle liste, hvis intet er ændret.
export function useStabilFoods(foods) {
  const kept = useRef({ foods, noegle: undefined })
  if (kept.current.foods !== foods) {
    let noegle
    try { noegle = JSON.stringify(foods) } catch { noegle = undefined }
    if (noegle === undefined || noegle !== kept.current.noegle) kept.current = { foods, noegle }
  } else if (kept.current.noegle === undefined) {
    try { kept.current.noegle = JSON.stringify(foods) } catch { /* ikke serialiserbar: reference gælder */ }
  }
  return kept.current.foods
}

// React-ramme om én atlet/dag. Vægtopdateringer erstatter ikke dagssessionen.
export default function Entropi2Kost({ enabled = false, athlete, date, client, foods: foodsProp, onNavigate, onCoach,
  weightLogs, weightInput, onWeightInput, logWeight, savingWeight, weightStatus, retryWeight, currentDay, onDayChanged }) {
  const foods = useStabilFoods(foodsProp)
  const planClient = enabled === true && athlete?.id ? sharePlanCapabilityProbes(client) : client
  const screen = useRef(null)
  const [session, setSession] = useState(null)
  const [checkin, setCheckin] = useState(null)
  // Ordre 2145: kostklient uden træning og hul efter sidste sendte kostuge; kun svaret for den viste atlet bruges.
  const [hul, setHul] = useState(null)
  const latest = useRef({ onNavigate, onCoach, currentDay, onDayChanged })
  const nyesteAtlet = useRef(athlete)
  // 3412: eget dagsur, så hul og ny-uge-banner læses med den nye dag, når skærmen står åben over midnat.
  const [idag, setIdag] = useState(calendarDay(new Date()))
  useEffect(() => {
    if (enabled !== true) return undefined
    setIdag(calendarDay(new Date()))
    return startDayClock({ today: () => calendarDay(new Date()), onDay: setIdag })
  }, [enabled])
  // 3819: skærmen står åben, mens coachen aktiverer en plan; ved fokus eller når appen bliver synlig igen læses hul og plan
  // forfra (ingen kald i tomgang).
  const [fokus, setFokus] = useState(0)
  useEffect(() => {
    if (enabled !== true || typeof document === 'undefined') return undefined
    const igen = () => { if (document.visibilityState !== 'hidden') setFokus(n => n + 1) }
    document.addEventListener('visibilitychange', igen)
    window.addEventListener('focus', igen)
    return () => { document.removeEventListener('visibilitychange', igen); window.removeEventListener('focus', igen) }
  }, [enabled])
  const weight = { weightLogs, weightInput, onWeightInput, logWeight, savingWeight, weightStatus, retryWeight }
  useEffect(() => { latest.current = { onNavigate, onCoach, currentDay, onDayChanged }; nyesteAtlet.current = athlete })
  useEffect(() => { if (enabled === true) loadEntropi2Styles() }, [enabled])
  useEffect(() => {
    if (enabled !== true || !athlete?.id) return undefined
    let active = true
    const today = idag || calendarDay(new Date())
    Promise.resolve(laesKostHul({ athlete, today, client })).then(
      value => { if (active) setHul({ athleteId: athlete.id, ...value }) }, () => { if (active) setHul(null) })
    return () => { active = false }
  }, [enabled, athlete?.id, athlete?.kostPakke, client, idag, fokus])
  useEffect(() => {
    if (enabled !== true || !athlete?.id) return undefined
    // Resolve from this effect's client owner. The memoized boundary is also
    // used by render/shopping, while the tracker keeps the original client.
    const planClient = sharePlanCapabilityProbes(client)
    const storage = typeof localStorage === 'undefined' ? undefined : localStorage
    const day = createKostDaySession({ enabled: true, athleteId: athlete.id, date, client: planClient, storage,
      onDiaryChanged: () => screen.current?.refresh?.(),
      currentDay: () => (typeof latest.current.currentDay === 'function' ? latest.current.currentDay() : date) })
    let trackerHost, cleanup, active = true
    // Capture this exact session and cleanup, never a later screen owner.
    const foodEntry = { openFoodLog(outer) {
      if (!active || !cleanup || screen.current !== cleanup || !trackerHost?.isConnected) return false
      return cleanup.openFoodLog?.(outer) === true
    } }
    // Set-mærket til coachen (1914): skrives først, når atleten ser planen (KostDayFrame
    // kalder markSeen), højst én gang pr. åbning og planversion (3597: en gensendt dag er en ny version) og aldrig med en fejl på skærmen.
    // Den rå klient bruges, ikke kapacitetsproberne.
    const markVersion = markOncePerVersion(() => markSentWeekSeen({ client, athleteId: athlete.id, date }))
    const markSeen = revision => { if (active) markVersion(revision) }
    setSession({ ...day, foodEntry, markSeen, attachTracker(container, currentWeight) {
      if (!trackerHost) {
        const target = container.ownerDocument.createElement('div')
        // 3412: monteres trackeren efter et målskift, bruges de nyeste mål for samme atlet.
        const nyeste = nyesteAtlet.current?.id === athlete.id ? nyesteAtlet.current : athlete
        cleanup = mountKost(target, { athlete: nyeste, date, client, foods, storage, contracts: day.contracts }, latest, currentWeight)
        trackerHost = target
        screen.current = cleanup
        if (active && cleanup?.checkin) setCheckin({ athleteId: athlete.id, date, tracker: cleanup.checkin })
      }
      container.append(trackerHost)
      return () => { if (trackerHost.parentElement === container) trackerHost.remove() }
    } })
    void day.controller.load()
    const genlaes = () => { if (active && document.visibilityState !== 'hidden') void day.controller.load() }
    if (typeof document !== 'undefined') { document.addEventListener('visibilitychange', genlaes); window.addEventListener('focus', genlaes) }
    return () => { active = false; if (typeof document !== 'undefined') { document.removeEventListener('visibilitychange', genlaes); window.removeEventListener('focus', genlaes) } setCheckin(null); day.dispose(); if (screen.current === cleanup) screen.current = null; cleanup?.() }
  }, [enabled, athlete?.id, date, client, foods])
  // 3412: ændrede mål går ind i den åbne tracker uden genmontering, så en ugemt indtastning bliver.
  const kcalTarget = athlete?.kcal_target, proteinTarget = athlete?.protein_target
  useEffect(() => {
    screen.current?.updateTargets?.({ kcal_target: kcalTarget, protein_target: proteinTarget })
  }, [kcalTarget, proteinTarget])
  const current = session?.athleteId === athlete?.id && session?.date === date && session?.client === planClient ? session : null
  return enabled === true && athlete?.id ? createElement(KostShoppingFrame, { controller: current?.controller, athleteId: athlete.id, date, client: planClient, currentDay,
    // 4163: køn kun til at vælge NNR-værdi for mænd eller kvinder i kostens vitaminer.
    koen: athlete.sex,
    weightLogs, weightStatus, weight,
    kostKlient: hul?.athleteId === athlete.id && hul.kostKlient === true, nyUge: hul?.athleteId === athlete.id && hul.nyUge === true,
    foodEntry: current?.foodEntry, onSeen: current?.markSeen,
    checkin: checkin?.athleteId === athlete?.id && checkin?.date === date && current ? checkin.tracker : null, tracker: createElement(KostTrackerHost, { session: current, screen, weight }) }) : null
}
