import * as React from 'react'
import { KostplanAtletView } from './KostplanAtlet.mjs'
import UpcomingPlan from './UpcomingPlan.mjs'
import KostvaneCheckin from './KostvaneCheckin.mjs'
import VaegtMaal from './VaegtMaal.mjs'
import DinUge from './DinUge.mjs'
import UgeOverblik from './UgeOverblik.mjs'
import { KostLag } from './KostIDag.mjs'
import { previewDates } from './upcomingPlanModel.mjs'
import { calendarDay } from '../../../calendarDate.js'

const { useState, useSyncExternalStore } = React

const idle = Object.freeze({ phase: 'idle' })
const snapshot = () => idle
const subscribe = () => () => {}
// The app's global headings and native controls are light-theme; this frame sits
// on the dark athlete page above the styled diary.
const control = { minHeight: 44, minWidth: 44, font: 'inherit', whiteSpace: 'normal', background: '#1c1c18', color: '#edeae2', border: '1px solid #414139', borderRadius: 8, padding: '8px 14px' }
const heading = { color: '#edeae2' }
const dayLabel = (today, day) => {
  const n = Math.round((Date.parse(day + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000)
  return n === 0 ? 'I dag' : n === 1 ? 'I morgen' : 'Om ' + n + ' dage'
}

// A new capability is committed for each visible current-day session. Retained
// callbacks cannot become valid again when returning from a future preview.
function FoodLogEntry({ entry, gateRef, trackerFold }) {
  const capability = React.useMemo(() => ({ entry }), [entry])
  React.useLayoutEffect(() => {
    gateRef.current = capability
    return () => { if (gateRef.current === capability) gateRef.current = null }
  }, [capability, gateRef])
  const [unavailable, setUnavailable] = useState(false)
  return React.createElement('div', { style: { padding: '0 16px 16px' } },
    React.createElement('button', { type: 'button', style: control, onClick: () => {
      if (gateRef.current !== capability) return
      setUnavailable(entry.openFoodLog(trackerFold.current) !== true)
    } }, 'Log mad'),
    unavailable && React.createElement('p', { role: 'status' }, 'Kostloggen er ikke klar til at åbne. Prøv igen, når den er tilgængelig.'))
}

export default function KostDayFrame({ controller, tracker, athleteId, date, client, currentDay, foodEntry, checkin, weightLogs, weightStatus, weight, shopping, onSeen, kostKlient = false, nyUge = false, koen }) {
  const [selection, setSelection] = useState(null)
  const owned = selection && selection.athleteId === athleteId && selection.today === date && selection.client === client
  // 1916: "Se planen" kan vælge en sendt uges start ud over de 3 dage; den kommer så med i listen.
  const planStart = owned ? selection.planStart : undefined
  const dates = previewDates(date, planStart)
  const selected = owned && dates.includes(selection.date) ? selection.date : date
  const preview = selected !== date
  const waterGate = React.useRef(null)
  const foodGate = React.useRef(null)
  const trackerFold = React.useRef(null)
  const selectDate = event => {
    const next = event.currentTarget.value
    if (dates.includes(next) && next !== selected) {
      // Retire retained intake callbacks before React commits the preview.
      waterGate.current = null
      foodGate.current = null
      setSelection({ athleteId, today: date, client, date: next, planStart })
    }
  }
  const showPlan = start => {
    if (!previewDates(date, start).includes(start) || start === date) return
    waterGate.current = null
    foodGate.current = null
    setSelection({ athleteId, today: date, client, date: start, planStart: start })
  }
  const s = useSyncExternalStore(controller?.subscribe || subscribe, controller?.snapshot || snapshot, controller?.snapshot || snapshot)
  const loading = ['idle', 'loading'].includes(s.phase)
  const failed = s.phase === 'load-error'
  const empty = s.phase === 'ready' && s.mode === 'tracker'
  const plan = s.mode === 'plan'
  const status = loading ? 'Henter din kostplan…'
    : failed ? 'Kostplanen kunne ikke hentes. Det er endnu ikke afklaret, om du har en aktiv plan.'
      : empty ? 'Du har ingen aktiv kostplan fra din coach for denne dag.'
        : plan ? 'Din godkendte kostplan vises nedenfor.' : 'Kostplanens status er ikke afklaret.'
  // 1916: dagen er hentet uden planmåltider; først da må Kost i dag nævne en kommende uge.
  const mealsShown = !preview && plan && !!s.planId && Array.isArray(s.meals) && s.meals.length > 0
  const noPlanToday = !preview && !loading && !failed && !mealsShown && (empty || (plan && s.phase === 'ready'))
  // 1914: dagens planmåltider står synligt (i Kost i dag eller i kostplanens kort); så har atleten set den sendte uge.
  const planSeen = mealsShown
  let foodDayAvailable = !preview && foodEntry && date === calendarDay(new Date())
  if (foodDayAvailable && typeof currentDay === 'function') {
    try { foodDayAvailable = currentDay() === date } catch { foodDayAvailable = false }
  }
  // 4205: dagens spiste planmåltider vises som ✓ på kortene i Ugen (kun læsning).
  // Ingen ny hook her: KostDayFrames prøver stubber React med kun de hooks, rammen bruger.
  // 4229: med dagsmodellens spiste tal (rettede gram), så Ugens "Spist" er det samme som Kost i dag.
  const spistIds = new Map(plan && Array.isArray(s.meals) ? s.meals.filter(meal => meal.eaten).map(meal => [meal.id, meal.values]) : [])
  // 1899: "Kost i dag" øverst; alt herunder ligger uændret i laget "Vis detaljer" (KostLag ejer valget).
  return React.createElement(KostLag, { quick: !!foodDayAvailable, preview, athleteId, date, checkin, controller: plan ? controller : null, planHenter: loading,
    weight, foodEntry, foodGate, trackerFold, noPlanToday, client, onShowPlan: showPlan, planSeen, planRevision: s.planRevision, onSeen, nyUge: nyUge === true && !preview, ugeOverblik: !preview && client && athleteId ? React.createElement(UgeOverblik, { key: 'uge-overblik', athleteId, date, client, koen, dage: true, spist: spistIds }) : null, water: { enabled: !preview, athleteId, date, client, currentDay, gateRef: waterGate } },
    // 3002 (Marc 6. dec.): Din uge står øverst i Uge og indkøb, før kostvanekortet og Vælg plandato (vandmålet over den ejer KostLag).
    ...(foodDayAvailable && checkin ? [React.createElement(DinUge, { key: 'din-uge', tracker: checkin })] : []),
    // U1: today's habit card; then the date picker and the "Log mad" entry; the full diary stays below.
    ...(foodDayAvailable && checkin ? [React.createElement(KostvaneCheckin, { key: 'kostvane', tracker: checkin, athleteId, date, client, udenEnergi: true, udenTrin: true, planDage: mealsShown ? 7 : undefined, planNames: mealsShown ? s.meals.map(meal => meal.name) : [] })] : []),
    dates.length > 1 && React.createElement('label', { key: 'plandato', style: { display: 'block', padding: 16 } }, 'Vælg plandato',
      React.createElement('select', { value: selected, 'aria-label': 'Vælg plandato', style: { ...control, display: 'block', marginTop: 8, maxWidth: '100%' },
        onChange: selectDate }, ...dates.map(day => React.createElement('option', { key: day, value: day },
        `${dayLabel(date, day)} · ${new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(day + 'T00:00:00Z'))}`)))),
    ...(foodDayAvailable ? [
      React.createElement(FoodLogEntry, { key: 'food-entry', entry: foodEntry, gateRef: foodGate, trackerFold })] : []),
    // 2862 (fund 4): indkøbslisten står øverst i Uge og indkøb (efter kostvanekortet og Log mad), før kostplan og kostlog.
    ...(shopping ? [shopping] : []),
    preview && React.createElement(UpcomingPlan, { athleteId, today: date, date: selected, client, planStart }),
    // This subtree keeps its identity while browsing. No load, date change or
    // disposal reaches today's diary, drafts, receipts or nested week planner.
    React.createElement('div', { key: 'today', hidden: preview, inert: preview ? true : undefined },
    React.createElement('section', { 'aria-label': 'Kostplan fra din coach', 'aria-busy': loading,
      style: { padding: 16, overflowWrap: 'anywhere' } },
      React.createElement('h2', { style: heading }, 'Kostplan fra din coach'),
      plan && s.phase === 'ready' && s.planId && s.planRevision && React.createElement(VaegtMaal, { athleteId, date, client, planId: s.planId, revision: s.planRevision, weightLogs, weightStatus }),
      React.createElement('p', { role: failed ? 'alert' : 'status', 'aria-live': 'polite' }, status),
      empty && React.createElement('p', null, 'Bed din coach om at tildele en kostplan, hvis du ønsker en. Skriv under Beskeder, når du er færdig med din kostlog.'),
      !plan && !empty && React.createElement('p', null, 'Du kan stadig logge mad og bruge din lokale Ugeplan og indkøbsliste nedenfor.'),
      (empty || failed || (plan && s.phase === 'ready')) && typeof controller?.load === 'function' && React.createElement('button', {
        type: 'button', style: control, onClick: controller.load }, 'Hent kostplan igen')),
    plan && React.createElement(KostplanAtletView, { enabled: true, snapshot: s,
      onRetry: controller.load, onEaten: controller.markEaten, onEdit: controller.toggleEdit,
      onGrams: controller.setGrams, onConfirmNotLogged: controller.confirmNotLogged,
      koen,
      tracker: React.createElement('p', null, 'Åbn Kostlog og vejning nedenfor for at kontrollere måltidet.') }),
    // Keep both the React host and all imperative/nested React content in place
    // across status transitions. The diary is usable before a plan is assigned.
    // 2862: indkøbslisten står øverst i laget (ikke her).
    React.createElement('details', { key: 'tracker', open: true, ref: trackerFold },
      React.createElement('summary', { style: { minHeight: 44, padding: 12, cursor: 'pointer' } }, 'Kostlog og vejning'), tracker)))
}
