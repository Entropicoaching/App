import * as React from 'react'
import { kostvane, readDone, saveDone, maalForPlan } from './kostvaneModel.mjs'
import { useDayRow } from '../../u7/useDayRow.mjs'
import { u7Enabled } from '../../u7/flag.mjs'
import { iGaarMedPlannavne } from './kostIDagModel.mjs'
import { dropDayDone, flushMealQueue, isDayDoneQueued, queueDayDone, subscribeMealQueue } from '../../nutrition/maaltidKoe.mjs'

const h = React.createElement
const { useEffect, useRef, useState, useSyncExternalStore } = React
const card = { margin: 16, padding: 16, borderRadius: 12, background: '#24241f', border: '1px solid #414139', color: '#edeae2' }
const primary = { minHeight: 48, width: '100%', font: 'inherit', fontWeight: 600, background: '#edeae2', color: '#16160f', border: 0, borderRadius: 10, padding: '10px 14px', marginTop: 8 }
const none = Object.freeze({ loaded: false })
const noSubscribe = () => () => {}
// Read the local "done" mark once per athlete/day; remounts (day changes,
// StrictMode) never read storage again.
const doneCache = new Map()
const knownDone = (device, athleteId, date) => {
  const key = athleteId + '|' + date
  if (!doneCache.has(key)) doneCache.set(key, readDone(device, athleteId, date))
  return doneCache.get(key)
}

function Dots({ dage, planDage }) {
  const count = Math.min(dage.length, 7)
  return h('div', { 'aria-hidden': true, style: { display: 'flex', gap: 6, margin: '8px 0' } },
    ...Array.from({ length: Math.max(maalForPlan(planDage), count) }, (_, i) => h('span', { key: i, style: {
      width: 14, height: 14, borderRadius: 7, display: 'inline-block',
      background: i < count ? '#5fb38a' : 'transparent', border: '2px solid ' + (i < count ? '#5fb38a' : '#6b6b60') } })))
}

// Dagens kostvane: tre korte trin. Bruger kostloggens egen controller (log, snapshot),
// så måltiderne gemmes i de samme logs som i dag. "Færdig for i dag" er kun lokal.
export default function KostvaneCheckin({ tracker, athleteId, date, storage, client, u7DayData, planNames, udenEnergi = false, planDage, planKommende, udenTrin = false }) {
  const s = useSyncExternalStore(tracker?.subscribe || noSubscribe, tracker?.snapshot || (() => none), tracker?.snapshot || (() => none))
  const device = storage === undefined ? (typeof localStorage === 'undefined' ? null : localStorage) : storage
  const [done, setDone] = useState(() => knownDone(device, athleteId, date))
  const [copy, setCopy] = useState(null)
  // U7: med tabellen følger "færdig for i dag" med til en ny telefon og ses af coachen.
  const day = useDayRow({ enabled: u7Enabled('dayData', u7DayData), client, athleteId, date, storage: device })
  const serverDone = day.status === 'ready' && day.row?.kost_done_at != null
  useEffect(() => {
    if (!serverDone || done) return
    saveDone(device, athleteId, date); doneCache.set(athleteId + '|' + date, true); setDone(true)
  }, [serverDone, done, device, athleteId, date])
  // Trykket før tabellen svarede, eller fejlede gemningen: læg "færdig" op, når rækken er læst.
  // 3223 (F12): fejler det, lægges mærket i 3202's kø og prøves straks igen én gang og derefter
  // ved online, Prøv igen og næste åbning. Kun hvis det stadig fejler, ses en kort tekst.
  const dayReady = day.status === 'ready'
  const [waiting, setWaiting] = useState(false)
  useEffect(() => subscribeMealQueue(() => setWaiting(w => w && isDayDoneQueued(athleteId, date))), [athleteId, date])
  useEffect(() => {
    if (!dayReady || !done || serverDone) return undefined
    let active = true
    const at = new Date().toISOString()
    void (async () => {
      let result = 'error'
      try { result = await day.save({ kost_done_at: at }) } catch { result = 'error' }
      if (result === 'saved' || result === 'missing') { dropDayDone(athleteId, date); return }
      if (!queueDayDone(client, athleteId, date, at)) return
      try { await flushMealQueue(athleteId, client) } catch { /* bliver liggende i køen */ }
      if (active && isDayDoneQueued(athleteId, date)) setWaiting(true)
    })()
    return () => { active = false }
  }, [dayReady, done, serverDone])
  const v = kostvane(s?.athleteId === athleteId && s?.date === date ? s : none, done, { udenEnergi, planDage, planKommende })
  // 2356: gårsdagens rækker får dagens plannavne (som Kost i dags "Alt fra i går"), så de tæller som base og ikke som fri mad.
  // Rækkeiderne gemmes, så ét Fortryd kan fjerne hele gruppen, så længe den sidste rækkes fortrydelse (5 sekunder) gælder.
  const group = useRef(null)
  const repeatYesterday = async () => {
    if (!tracker || copy?.running) return
    const meals = iGaarMedPlannavne(v.yesterday, planNames)
    const ids = []
    setCopy({ running: true, saved: 0, total: meals.length })
    let saved = 0, intent = ''
    for (const [index, meal] of meals.entries()) {
      intent = `kostvane-i-gaar:${date}:${index}:${Date.now()}`
      if (await tracker.log(meal, intent) !== true) break
      saved++
      const undo = tracker.snapshot?.()?.undo
      if (undo?.token === intent && undo.rowId) ids.push(undo.rowId)
      setCopy({ running: true, saved, total: meals.length })
    }
    group.current = saved === meals.length && ids.length === saved ? { token: intent, ids } : null
    setCopy({ running: false, saved, total: meals.length })
  }
  const undoCopy = async () => {
    const ids = group.current?.ids ?? []
    const removed = ids.length ? await tracker.undoRows?.(ids, `kostvane-fortryd:${date}:${Date.now()}`) : 0
    group.current = null
    setCopy(removed === ids.length ? null : { running: false, saved: ids.length - removed, total: ids.length, undone: true })
  }
  // A failed local save still checks the day in for this open view.
  const finish = () => {
    saveDone(device, athleteId, date); doneCache.set(athleteId + '|' + date, true); setDone(true)
  }
  if (v.phase === 'load-error') return h('section', { 'aria-label': 'Dagens kostvane', 'data-kostvane-fejl': '', style: card },
    h('h2', { style: { margin: 0, color: '#edeae2' } }, 'Dagens kostvane'), h('p', { role: 'alert', style: { fontWeight: 600 } }, 'Kostloggen kunne ikke hentes.'),
    typeof tracker?.load === 'function' && h('button', { type: 'button', style: primary, onClick: () => tracker.load() }, 'Hent igen'))
  if (v.phase !== 'ready') return h('section', { 'aria-label': 'Dagens kostvane', style: card },
    h('h2', { style: { margin: 0, color: '#edeae2' } }, 'Dagens kostvane'), h('p', { role: 'status' }, 'Henter din kostlog…'))
  const stepText = ['Log dagens mad', 'Tjek dagens tal', 'Færdig for i dag']
  return h('section', { 'aria-label': 'Dagens kostvane', 'data-kostvane-trin': String(v.step), style: card },
    h('h2', { style: { margin: '0 0 4px', color: '#edeae2' } }, 'Dagens kostvane'),
    !udenTrin && h('p', { style: { margin: 0, opacity: 0.85 } }, `Trin ${Math.min(v.step, 3)} af 3: ${stepText[Math.min(v.step, 3) - 1]}`),
    h(Dots, { dage: v.dage, planDage }),
    h('p', { role: 'status', style: { margin: '0 0 8px' } }, v.uge),
    v.mealsToday === 0 && h('div', null,
      v.yesterday.length > 0 && h('button', { type: 'button', style: primary, disabled: copy?.running || v.busy,
        onClick: repeatYesterday }, copy?.running ? `Logger ${copy.saved + 1} af ${copy.total}…`
        : `Jeg spiste som i går (${v.yesterday.length} ${v.yesterday.length === 1 ? 'måltid' : 'måltider'})`),
      h('p', { style: { margin: '8px 0 0' } }, v.yesterday.length ? 'Eller log det, du har spist, med Log mad lige herunder.' : 'Log det, du har spist, med Log mad lige herunder. Et måltid er nok til at tælle dagen med.'),
),
    // Shown in every step: a partial copy leaves the day with some meals logged.
    copy && !copy.running && copy.saved < copy.total && h('p', { role: 'alert' },
      copy.undone ? `${copy.saved} af ${copy.total} måltider blev ikke fortrudt og er stadig gemt.`
        : `${copy.saved} af ${copy.total} måltider fra i går blev gemt. Log resten med Log mad herunder.`),
    group.current && s?.undo?.token === group.current.token && typeof tracker?.undoRows === 'function' && h('button', { type: 'button',
      style: { ...primary, background: 'transparent', color: '#edeae2', border: '1px solid #6b6b60', minHeight: 44 }, onClick: undoCopy }, 'Fortryd'),
    v.mealsToday > 0 && h('div', null,
      h('p', { style: { margin: '4px 0' } }, `${v.mealsToday} ${v.mealsToday === 1 ? 'måltid' : 'måltider'} logget i dag.`),
      v.feedback && h('p', { 'data-kostvane-feedback': '', style: { margin: '4px 0', fontWeight: 600 } }, v.feedback),
      !v.done && h('button', { type: 'button', style: primary, onClick: finish }, 'Færdig for i dag'),
      !v.done && h('p', { style: { margin: '8px 0 0', opacity: 0.85 } }, 'Mangler et måltid? Brug Log mad herunder. Gram rettes ved at trykke på måltidet i Kost i dag.'),
      v.done && h('p', { role: 'status', style: { margin: '8px 0 0' } },
        `Dagen er tjekket ind. Glemte du noget, kan du stadig logge det nedenfor.`),
      v.done && waiting && h('p', { style: { margin: '4px 0 0', opacity: 0.85 } }, 'Færdig er gemt på telefonen og sendes, når der er net.')))
}
