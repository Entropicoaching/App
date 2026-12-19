import { vaegtVurdering, sidsteVaegt, VAEGT_TJEK_TEKST, VAEGT_SPOERG_TEKST } from '../../../vaegtGraense.mjs'
import { harNyKostGem, bestilPlanMaaltid } from '../../kostplan/atlet/kostGemSignal.mjs'
import { bestilSeUgen } from '../../kostplan/atlet/seUgenSignal.mjs'
import { kostTalLinje } from './kostTalHjem.mjs'
import { dagensMaal } from '../../kostplan/atlet/dagensMaal.mjs'
import * as React from 'react'
import { homeStyles as s } from '../homeStyles.mjs'
import { formatKg, stepKg, parseKgText, KG_MIN, KG_MAX, latestWeight, weightDone, readinessDone, readinessSuggestion, todayItems, planTally, firstSetPrefill } from './todayModel.mjs'
import { readTodayMeals, copyYesterdayMeals, undoCopiedMeals, yesterdayToCopy, readLastWeights, readTodayPlan, readNextPlanStart, planLine } from './todayRead.mjs'
import { dagOgDato } from '../kommendeUgeDato.mjs'
import { u6Enabled } from '../../u6/flag.mjs'
import { planFirstSetPrefill } from '../../u6/planWeight.mjs'
import DayFeeling from '../../u7/DayFeeling.mjs'
import { erDagsformAaben, lytDagsformAaben } from './dagsformAabenSignal.mjs'
import { farve } from '../../../tema/byggeklodser.mjs'

// Hooks hentes via navnerummet, som i U3's kort: lukkede prøveharnesser kan erstatte 'react'
// for forsiden. Kortet skriver kun gennem værtens eksisterende logWeight og saveReadiness:
// først udkastet, så gem, når værten har modtaget udkastet (samme mønster som QuickLogs).
const h = React.createElement
const GRACE_MS = 5000
// 2353: samme vindue som kostloggens fortrydelse (nutrition/controller.mjs, 5 sekunder).
const UNDO_MS = 5000
const MONTHS = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']
const shortDate = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso)); return m ? `${Number(m[3])}. ${MONTHS[Number(m[2]) - 1]}` : '' }

const row = { borderTop: `1px solid ${farve.flade3}`, paddingTop: 12, marginTop: 12 }
const label = { ...s.text, margin: '0 0 6px', color: farve.tekst, fontWeight: 600 }
const hint = { ...s.text, fontSize: 14, margin: '6px 0 0' }
const step = { ...s.secondary, marginTop: 0, minWidth: 0, padding: 0 }
// Ordre 2035f: kun "Start dagens pas" er amber på Hjem; kortets egne handlinger er sekundære knapper.
const primary = { ...s.secondary, marginTop: 0, minHeight: 48 }

// 3172: en vægt, der ikke nåede frem, ligger lokalt pr. atlet til den er sendt (med sin dag; se 3591 nedenfor).
const offlineKey = athleteId => `entropi_offline_weight:${athleteId}`
const store = () => { try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null } }
// 3619: køen har én plads pr. atlet og dato (en liste); det gamle format med ét objekt læses stadig.
const validWeight = v => v && typeof v.value === 'string' && typeof v.day === 'string'
export function readOfflineWeights(athleteId) {
  try {
    const v = JSON.parse(store()?.getItem(offlineKey(athleteId)) ?? 'null')
    const byDay = new Map((Array.isArray(v) ? v : [v]).filter(validWeight).map(w => [w.day, { day: w.day, value: w.value }]))
    return [...byDay.values()].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))
  } catch { return [] }
}
export function readOfflineWeight(athleteId) { return readOfflineWeights(athleteId)[0] ?? null }
function writeOfflineWeights(athleteId, list) {
  try { if (list.length) store()?.setItem(offlineKey(athleteId), JSON.stringify(list)); else store()?.removeItem(offlineKey(athleteId)) } catch { /* intet lager: beskeden står stadig */ }
}
function keepOfflineWeight(athleteId, day, value) { writeOfflineWeights(athleteId, [...readOfflineWeights(athleteId).filter(w => w.day !== day), { day, value }].sort((a, b) => (a.day < b.day ? -1 : 1))) }
function forgetOfflineWeight(athleteId, day) { writeOfflineWeights(athleteId, readOfflineWeights(athleteId).filter(w => w.day !== day)) }
// 3591: en vægt fra i går (op til en uge tilbage) sendes med sin egen dato i stedet for at blive slettet stille.
const SEND_DAGE = 7
const dayMs = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso)); return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : NaN }
const sendableDay = (day, today) => day === today || (day < today && dayMs(today) - dayMs(day) <= SEND_DAGE * 86400000)
// 3619: ældre end en uge droppes; den ældste ventende dag står i beskeden og sendes først.
function nextOfflineWeight(athleteId, today) {
  const list = readOfflineWeights(athleteId), keep = list.filter(w => sendableDay(w.day, today))
  if (keep.length !== list.length) writeOfflineWeights(athleteId, keep)
  return keep[0] ? { ...keep[0], athleteId, retry: true } : null
}

export default function TodayCard(props) {
  const { athlete, today } = props
  const athleteId = athlete?.id
  const [typed, setTyped] = React.useState(null)
  const [askedWeight, setAskedWeight] = React.useState(null)
  const [pending, setPending] = React.useState(null)
  const [grace, setGrace] = React.useState(null)
  const [weightCheck, setWeightCheck] = React.useState(null)
  const [weightOffline, setWeightOffline] = React.useState(null)
  const [weightRejected, setWeightRejected] = React.useState(false)
  const timer = React.useRef(null)
  const sent = React.useRef(null)
  const latest = React.useRef(props)
  latest.current = props
  const [meals, setMeals] = React.useState(null)
  const [copy, setCopy] = React.useState(null)
  const [lastByName, setLastByName] = React.useState(null)
  const undoTimer = React.useRef(null)
  // 3063: er den fulde dagsform åben i QuickLogs, står "Udfyld dagsform" ikke over den.
  const [dagsformAaben, setDagsformAaben] = React.useState(erDagsformAaben)
  React.useEffect(() => { setDagsformAaben(erDagsformAaben()); return lytDagsformAaben(setDagsformAaben) }, [])
  React.useEffect(() => () => { clearTimeout(timer.current); clearTimeout(undoTimer.current) }, [])
  const showMeals = !props.sessionReadOnly && !!athleteId && !!today && props.visKost !== false
  const readMeals = props.u5ReadMeals ?? readTodayMeals
  // 3590: Prøv igen på Mad-rækken læser måltiderne en gang til.
  const [mealsTry, setMealsTry] = React.useState(0)
  React.useEffect(() => {
    if (!showMeals) return
    let active = true
    Promise.resolve(readMeals({ athleteId, today, client: latest.current.u5Client }))
      .then(data => { if (active) setMeals({ data, athleteId, day: today }) }, () => { if (active) setMeals({ status: 'error', athleteId, day: today }) })
    return () => { active = false }
  }, [showMeals, athleteId, today, readMeals, mealsTry])
  // Ordre 1690: Mad-rækken kender dagens godkendte kostplan. Læses én gang pr. atlet og dag som
  // måltiderne. Prøver, der giver deres egen måltidslæser, får ingen planlæsning uden u5ReadPlan.
  const [plan, setPlan] = React.useState(null)
  const [planLaest, setPlanLaest] = React.useState(null)
  const readPlan = props.u5ReadPlan ?? (props.u5ReadMeals ? null : readTodayPlan)
  React.useEffect(() => {
    if (!showMeals || typeof readPlan !== 'function') return
    let active = true
    Promise.resolve(readPlan({ athleteId, today, client: latest.current.u5Client }))
      .then(data => { if (active) { setPlan(data ? { line: planLine(data), planned: data.meals, friPct: data.friPct > 0 ? data.friPct : 0, names: Array.isArray(data.names) ? data.names : null, kcal: data.kcal ?? null, protein: data.protein ?? null, athleteId, day: today } : null); setPlanLaest({ athleteId, day: today }) } },
        () => { if (active) { setPlan(null); setPlanLaest({ athleteId, day: today }) } })
    return () => { active = false }
  }, [showMeals, athleteId, today, readPlan])
  // Ordre 4271: ingen plan i dag, men en godkendt plan starter inden for en uge: Hjem siger hvornår og fører til planen og indkøb.
  const [naesteStart, setNaesteStart] = React.useState(null)
  const readNext = props.u5ReadNextPlan ?? (props.u5ReadMeals || props.u5ReadPlan ? null : readNextPlanStart)
  const ingenPlanIDag = planLaest?.athleteId === athleteId && planLaest?.day === today && !(plan?.athleteId === athleteId && plan?.day === today)
  React.useEffect(() => {
    if (!showMeals || !ingenPlanIDag || typeof readNext !== 'function') return
    let active = true
    Promise.resolve(readNext({ athleteId, today, client: latest.current.u5Client }))
      .then(start => { if (active) setNaesteStart(start ? { start, athleteId, day: today } : null) }, () => {})
    return () => { active = false }
  }, [showMeals, ingenPlanIDag, athleteId, today, readNext])
  const startVist = ingenPlanIDag && naesteStart?.athleteId === athleteId && naesteStart?.day === today ? naesteStart.start : null
  const trainingToday = props.u5Training?.kind === 'today' && !props.sessionReadOnly && !!athleteId
  const readLast = props.u5ReadLastWeights ?? readLastWeights
  React.useEffect(() => {
    if (!trainingToday) return
    let active = true
    Promise.resolve(readLast({ athleteId, client: latest.current.u5Client }))
      .then(map => { if (active) setLastByName(map ?? {}) }, () => { if (active) setLastByName({}) })
    return () => { active = false }
  }, [trainingToday, athleteId, readLast])
  // Første sæt uden coachens vægt får sidste pas' vægt i udkastet, så det kan godkendes med ét tryk,
  // når atleten starter passet. Kun tomme felter udfyldes; intet gemmes.
  // U6: med coachens plan står planvægten i første sæt; uden plan gælder sidste pas som i U5.
  const exercises = props.u5Training?.exercises
  const planOn = u6Enabled('planWeight', props.u6PlanWeight)
  React.useEffect(() => {
    const p = latest.current
    if (!trainingToday || typeof p.setLogInputs !== 'function') return
    const fill = current => ({ ...(planOn ? planFirstSetPrefill(exercises, current) : {}),
      ...(lastByName ? firstSetPrefill(exercises, lastByName, current) : {}) })
    if (!Object.keys(fill(p.logInputs)).length) return
    p.setLogInputs(current => ({ ...current, ...fill(current) }))
  }, [trainingToday, lastByName, exercises, planOn])
  // Gem først, når værten har udkastet; ellers ville en gammel logWeight/saveReadiness gemme et tomt felt.
  React.useEffect(() => {
    if (!pending || sent.current === pending) return
    const p = latest.current
    const ready = pending.kind === 'weight' ? p.weightInput === pending.value
      : p.readinessInput?.energy === pending.input.energy && p.readinessInput?.motivation === pending.input.motivation
    if (!ready) return
    sent.current = pending
    // 3573: en genafsendelse må ikke rette dagens række; værten slår den op, også før weightLogs er hentet.
    // 3591: en vægt fra en tidligere dag sendes med sin dato (dag); dagens genafsendelse er uændret.
    const resend = pending.day && pending.day !== p.today ? { genafsendelse: true, dag: pending.day } : { genafsendelse: true }
    // 3572: afvist af værtens vagt (en vejning er allerede på vej) er ikke en netfejl og lægges ikke i offlinekøen.
    let afvist = false
    Promise.resolve(pending.kind === 'weight' ? p.logWeight?.(pending.resend ? resend : undefined) : p.saveReadiness?.())
      .then(result => { afvist = pending.kind === 'weight' && result === 'afvist' }, () => {})
      .finally(() => {
        if (sent.current !== pending) return
        setPending(null)
        if (afvist) { setWeightRejected(true); return }
        if (pending.kind === 'weight') { setWeightRejected(false); setWeightCheck({ value: pending.value, day: pending.day }) }
      })
  }, [pending, props.weightInput, props.readinessInput])
  // 3172: værtens logWeight rydder feltet ved succes og viser ellers kun en flash, som Hjem ikke viser.
  // På dårligt net gik vægten derfor tabt uden besked. Nu ligger den lokalt og sendes igen, når nettet er tilbage.
  React.useEffect(() => {
    if (!weightCheck || !athleteId) return
    setWeightCheck(null)
    const ok = latest.current.weightInput === ''
    const day = weightCheck.day ?? today
    // 3619: kun den sendte dag glemmes; en anden dag i køen venter stadig og sendes som den næste.
    if (ok) { forgetOfflineWeight(athleteId, day); setWeightOffline(current => !current || current.day === day ? nextOfflineWeight(athleteId, today) : current); return }
    keepOfflineWeight(athleteId, day, weightCheck.value)
    setWeightOffline({ value: weightCheck.value, athleteId, day })
    // 3591: gårsdagens tal må ikke blive stående i dagens felt, hvor et tryk på Gem ville gemme det på i dag.
    if (day !== today) latest.current.setWeightInput?.('')
  }, [weightCheck, props.weightInput, athleteId, today])
  React.useEffect(() => {
    if (!athleteId || !today) return
    const next = nextOfflineWeight(athleteId, today)
    if (next) setWeightOffline(next)
  }, [athleteId, today])
  const offlineDay = weightOffline?.athleteId === athleteId && sendableDay(weightOffline?.day, today) ? weightOffline.day : null
  const offlineValue = offlineDay ? weightOffline.value : null
  const resendWeight = React.useCallback(() => {
    const p = latest.current
    if (!offlineValue || p.sessionReadOnly || typeof p.setWeightInput !== 'function' || typeof p.logWeight !== 'function') return
    // 3546: har dagen fået en vægt siden (fx via Kost), ville genafsendelsen rette den nyere række til den gamle værdi.
    if (weightDone(p.weightLogs, athleteId, offlineDay)) { forgetOfflineWeight(athleteId, offlineDay); setWeightOffline(nextOfflineWeight(athleteId, p.today)); return }
    p.setWeightInput(offlineValue)
    setPending(current => current ?? { kind: 'weight', value: offlineValue, resend: true, day: offlineDay })
  }, [offlineValue, offlineDay, athleteId])
  // 3546: kommer dagens vægt ind ad en anden vej, er den lokale kopi forældet; den glemmes, og beskeden forsvinder.
  const doneElsewhere = !!offlineValue && pending?.kind !== 'weight' && weightDone(props.weightLogs, athleteId, offlineDay)
  React.useEffect(() => {
    if (!doneElsewhere) return
    forgetOfflineWeight(athleteId, offlineDay); setWeightOffline(nextOfflineWeight(athleteId, today))
  }, [doneElsewhere, athleteId, offlineDay, today])
  // Sendes igen én gang, når kortet åbner med en gemt vægt, og hver gang nettet kommer tilbage; ikke i ring ved serverfejl.
  React.useEffect(() => {
    if (!offlineValue || !weightOffline?.retry) return
    setWeightOffline(current => current ? { ...current, retry: false } : current)
    if (typeof navigator === 'undefined' || navigator.onLine !== false) resendWeight()
  }, [offlineValue, weightOffline?.retry, resendWeight])
  React.useEffect(() => {
    if (!offlineValue || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return
    window.addEventListener('online', resendWeight)
    return () => window.removeEventListener('online', resendWeight)
  }, [offlineValue, resendWeight])

  if (props.sessionReadOnly || !athleteId || !today) return null
  const canWeight = typeof props.logWeight === 'function' && typeof props.setWeightInput === 'function'
  const canReadiness = typeof props.saveReadiness === 'function' && typeof props.setReadinessInput === 'function'
  const wDone = weightDone(props.weightLogs, athleteId, today)
  const rDone = readinessDone({ readinessLog: props.readinessLog, trackingData: props.trackingData, athleteId, today })
  const planNames = plan?.athleteId === athleteId && plan?.day === today && plan.names?.length ? plan.names : null
  const baseMeals = meals?.athleteId === athleteId && meals?.day === today && meals.data?.status === 'ready' ? meals.data : null
  // 2359: for en kostklient tæller Hjem kun rækker med et plannavn; kopierede rækker har plannavne (withIds),
  // og Fortryd fjerner dem igen. Fri mad vises som "+ N fri" (uden fri pulje "+ N uden for planen") og lukker aldrig Mad. Uden plan: alle rækker som før.
  const copiedNames = baseMeals && planNames && !copy?.undoResult ? (copy?.list ?? yesterdayToCopy(baseMeals.yesterday, planNames, baseMeals.todayNames)).slice(0, copy?.saved ?? 0).map(row => row.meal) : []
  const tally = baseMeals && planNames ? planTally(planNames, [...(baseMeals.todayNames ?? []), ...copiedNames]) : null
  const mealData = baseMeals
    ? { ...baseMeals, today: baseMeals.today + (copy?.saved ?? 0) - (copy?.undone ?? 0),
      planned: plan?.athleteId === athleteId && plan?.day === today ? plan.planned : null,
      ...(tally ? { planLogged: tally.logged, free: tally.free } : {}) } : null
  // 2353: for en kostklient får kopien plannavne som i Kost i dag; uden plan er listen gårsdagens som før.
  // 3520: efter en delvis kopi er resten kun det, der ikke blev gemt; et nyt tryk må ikke gemme hele gårsdagen igen.
  const copyList = copy?.list && !copy.undoResult ? copy.list.slice(copy.saved ?? 0)
    : mealData ? yesterdayToCopy(mealData.yesterday, planNames, mealData.todayNames) : []
  const training = props.u5Training
  // 3590 (3563 fund 6): kunne måltiderne ikke hentes (fejl, afvist læsning eller over loftet), står Mad med "kunne ikke hente" og Prøv igen.
  // 3617: fejlen hører til den atlet og dag, den kom fra; ved skift af dag eller atlet står den ikke længere.
  const mealsError = meals?.athleteId === athleteId && meals?.day === today && (meals.status === 'error' || meals.data?.status === 'error')
  const partialCopy = Boolean(copy && !copy.undoResult && !copy.running && copy.saved < copy.total)
  const mealItem = mealData ? { ...mealData, partial: partialCopy } : mealsError ? { status: 'error' } : null
  const model = todayItems({ weight: canWeight ? { done: wDone } : null, readiness: canReadiness ? { done: rDone } : null,
    training: training ? { ...training, today: true } : null, meal: showMeals ? mealItem : null },
  { passKort: true, madVenter: Boolean(startVist) })
  // Ordre 2991 (Marc 6. dec.: "effektivisere hvordan atleten bruger appen"): søvnkvalitet og smerte tastes her i
  // dagsformen, ikke under Mere i dag. Samme DayFeeling og samme kolonner i tracking_daily_v1; værten giver
  // u7DayFeeling ({ client, storage }), når søvn og smerte gælder for atleten. Rækken står, også når resten er logget.
  const feelingProps = props.u7DayFeeling ? { key: 'feeling', athleteId, today, client: props.u7DayFeeling.client, storage: props.u7DayFeeling.storage } : null
  const feeling = () => feelingProps ? h(DayFeeling, { ...feelingProps, inline: true }) : null
  if (!model.headline) return feelingProps ? h(DayFeeling, feelingProps) : null
  // 2411: lige efter en gem i Kost monteres kortet igen; vent på måltider og plan, så "Klaret: mad" ikke mangler et øjeblik (kun efter en gem, så øvrige visninger er uændrede).
  const venterMad = showMeals && harNyKostGem(athleteId, today) && (!(meals?.athleteId === athleteId && meals?.day === today) || (typeof readPlan === 'function' && !(planLaest?.athleteId === athleteId && planLaest?.day === today)))
  if (venterMad && meals?.status !== 'error') return null
  const busy = Boolean(pending || props.savingWeight || props.savingReadiness)

  const last = latestWeight(props.weightLogs, athleteId, today)
  // Feltet er forudfyldt med seneste vægt; atleten kan skrive over det, eller justere med ±0,1.
  const fieldText = typed ?? (last != null ? formatKg(last) : '')
  const parsed = parseKgText(fieldText)
  const badWeight = typed != null && !parsed.kg
  // Ordre 3234: over 3 kg fra sidste vejning kræver ét ekstra tryk ("Gem alligevel?"); et nyt tal nulstiller spørgsmålet.
  const vurdering = parsed.kg ? vaegtVurdering(parsed.kg, sidsteVaegt(props.weightLogs, today)) : 'ok'
  const spoerger = vurdering === 'spoerg' && askedWeight !== formatKg(parsed.kg)
  const saveWeight = () => {
    const text = formatKg(parsed.kg)
    if (!text || busy || !canWeight) return
    if (spoerger) { setAskedWeight(text); return }
    latest.current.setWeightInput(text)
    setPending({ kind: 'weight', value: text })
  }
  // 2907: uden en tidligere vægt og før atleten har skrevet et tal er der intet at justere fra; ±0,1 vises først da.
  const canStep = parsed.kg != null || last != null
  const nudge = delta => {
    const next = stepKg(parsed.kg ?? last, delta)
    if (next != null) setTyped(formatKg(next))
  }
  const weightRow = () => h('form', { key: 'weight', style: row, 'data-u5-weight': '',
    onSubmit: event => { event.preventDefault(); saveWeight() } },
    h('p', { style: label }, 'Din kropsvægt'),
    // 4152: Gem står i samme række som feltet (som i Kost i dag), så vægt og dagsform fylder mindre på Hjem.
    h('div', { style: { display: 'grid', gridTemplateColumns: canStep ? '48px minmax(0, 1fr) 48px auto' : 'minmax(0, 1fr) auto', gap: 8, alignItems: 'stretch' } },
      canStep ? h('button', { type: 'button', style: step, 'aria-label': '0,1 kg mindre', disabled: busy, onClick: () => nudge(-0.1) }, '−0,1') : null,
      h('input', { type: 'text', inputMode: 'decimal', 'aria-label': 'Din kropsvægt i kg', placeholder: 'Skriv din vægt, fx 82,4', value: fieldText, disabled: busy,
        'aria-invalid': badWeight ? 'true' : undefined,
        style: { ...s.secondary, marginTop: 0, boxSizing: 'border-box', padding: 12, background: farve.flade2, textAlign: 'center', minWidth: 0 },
        onChange: event => setTyped(event.target.value) }),
      canStep ? h('button', { type: 'button', style: step, 'aria-label': '0,1 kg mere', disabled: busy, onClick: () => nudge(0.1) }, '+0,1') : null,
      h('button', { type: 'button', style: { ...primary, marginTop: 0, width: 'auto', minWidth: 0, padding: '0 12px', whiteSpace: 'nowrap' }, disabled: busy || !parsed.kg, onClick: saveWeight },
        pending?.kind === 'weight' ? 'Gemmer…' : parsed.kg ? (vurdering === 'spoerg' && askedWeight === formatKg(parsed.kg) ? VAEGT_SPOERG_TEKST : `Gem ${formatKg(parsed.kg)} kg`) : 'Gem vægt')),
    weightRejected && pending?.kind !== 'weight' ? h('p', { role: 'alert', style: hint, 'data-u5-weight-afvist': '' }, 'Din vægt er allerede på vej. Vent et øjeblik, og se så, om den står gemt.') : null,
    offlineValue && pending?.kind !== 'weight' ? h('div', { 'data-u5-weight-offline': '' },
      h('p', { role: 'alert', style: hint }, `${offlineValue} kg${offlineDay !== today ? ` fra ${shortDate(offlineDay)}` : ''} er ikke gemt endnu. Vægten ligger på telefonen og sendes, når du har net.`),
      h('button', { type: 'button', style: { ...s.secondary, marginTop: 8 }, disabled: busy, onClick: resendWeight }, 'Prøv igen')) : null,
    badWeight
      ? h('p', { role: 'alert', style: hint }, `${VAEGT_TJEK_TEKST}. Skriv din vægt i kg mellem ${KG_MIN} og ${KG_MAX}, fx 82,5.`)
      : vurdering === 'spoerg' && askedWeight === formatKg(parsed.kg) ? h('p', { role: 'alert', style: hint }, `${formatKg(parsed.kg)} kg er langt fra sidst (${formatKg(last)} kg). ${VAEGT_SPOERG_TEKST}`)
      : last != null && typed == null ? h('p', { style: hint }, 'Samme som sidst. Skriv en ny vægt, eller ret med ±0,1.')
        : last != null ? h('p', { style: hint }, `Sidst ${formatKg(last)} kg`) : null)

  // Ordre 2145: kostklientens korte Dagsform (søvn og energi) har ingen gamle motivation, stress og ømhed at låne; kortet åbner formen.
  const suggestion = props.kortDagsform === true ? null : readinessSuggestion({ athleteId, today, trackingData: props.trackingData,
    readinessLog: props.readinessLog, readinessInput: props.readinessInput })
  const pick = energy => {
    if (busy || grace || !suggestion || !canReadiness) return
    const input = { sleep: '', energy: String(energy), motivation: suggestion.motivation, stress: suggestion.stress, soreness: suggestion.soreness, soreZones: [] }
    setGrace({ energy })
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      setGrace(null)
      const p = latest.current
      if (p.sessionReadOnly || p.athlete?.id !== athleteId) return
      p.setReadinessInput(current => ({ ...current, ...input }))
      setPending({ kind: 'readiness', input })
    }, props.u5GraceMs ?? GRACE_MS)
  }
  const undo = () => { clearTimeout(timer.current); setGrace(null) }
  // Uden historik: åbn den fulde Dagsform i "Log i dag" under pas-kortet.
  const openFull = () => {
    const button = typeof document === 'undefined' ? null : document.querySelector?.('[data-home-quick-logs] button')
    button?.click?.(); button?.scrollIntoView?.({ block: 'center' })
  }
  const readinessRow = () => h('div', { key: 'readiness', style: row, 'data-u5-readiness': '' },
    h('p', { style: label }, 'Dagsform · energi i dag'),
    suggestion ? h('div', null,
      grace ? h('div', { role: 'status', style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 8, alignItems: 'center' } },
        h('p', { style: { ...s.text, margin: 0 } }, `Energi ${grace.energy} gemmes om 5 sek.`),
        h('button', { type: 'button', style: { ...s.secondary, marginTop: 0 }, onClick: undo }, 'Fortryd'))
        : h('div', { role: 'group', 'aria-label': 'Energi i dag, 1 lav og 5 høj',
          style: { display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 6 } },
        ...[1, 2, 3, 4, 5].map(value => h('button', { key: value, type: 'button', disabled: busy,
          'aria-label': `Energi ${value}`, style: { ...s.secondary, marginTop: 0, minWidth: 0, padding: 0, minHeight: 48 },
          onClick: () => pick(value) }, String(value)))),
      h('p', { style: hint }, `1 lav, 5 høj. Resten som ${shortDate(suggestion.from)}`))
      : h('div', null,
        !dagsformAaben && h('button', { type: 'button', style: primary, disabled: busy, onClick: openFull }, 'Udfyld dagsform'),
        h('p', { style: hint }, props.kortDagsform === true ? 'Tre korte svar: søvn, energi og sult.' : 'Fire korte svar. Næste gang er det ét tryk.')))

  const repeatYesterday = async () => {
    if (copy?.running || copy?.undoing || !copyList.length) return
    // 3520: et nyt tryk efter en delvis kopi fortsætter samme gruppe, så tælling og Fortryd gælder hele gårsdagen.
    const prior = copy?.list && !copy.undoResult ? copy : null
    const full = prior ? prior.list : copyList, done = prior?.saved ?? 0, priorIds = prior?.ids ?? []
    const list = full.slice(done), withIds = !!planNames
    clearTimeout(undoTimer.current)
    setCopy({ running: true, saved: done, total: full.length, list: full, ids: priorIds })
    const result = await copyYesterdayMeals({ athleteId, today, meals: list, client: latest.current.u5Client, withIds })
    const saved = done + result.saved, ids = withIds ? [...priorIds, ...(result.ids ?? [])] : undefined
    // Fortryd gælder kun hele gruppen, ligesom "Alt fra i går" i Kost i dag; mangler et id, vises den ikke.
    const canUndo = withIds && saved === full.length && ids.length === full.length
    setCopy({ running: false, saved, total: full.length, ...(withIds ? { ids } : {}), list: full, undo: canUndo })
    if (canUndo) undoTimer.current = setTimeout(() => setCopy(current => current?.undo ? { ...current, undo: false } : current), props.u5UndoMs ?? UNDO_MS)
  }
  const undoCopy = async () => {
    if (!copy?.undo || copy.undoing) return
    clearTimeout(undoTimer.current)
    const ids = copy.ids
    setCopy({ ...copy, undo: false, undoing: true })
    const removed = await undoCopiedMeals({ athleteId, today, ids, client: latest.current.u5Client })
    setCopy(current => ({ ...current, undoing: false, undone: removed, undoResult: removed === ids.length ? 'ok' : 'partial' }))
  }
  const go = route => () => latest.current.setTab?.(route)
  const planText = plan?.athleteId === athleteId && plan?.day === today
    ? (plan.planned > 1 && mealData?.today > 0 ? plan.line + ' ' + (mealData.planLogged ?? mealData.today) + ' af ' + plan.planned + ' logget.' + (mealData.free > 0 ? ' + ' + mealData.free + (plan.friPct > 0 ? ' fri.' : ' uden for planen.') : '') : plan.line) : null
  // Fortryd står også, når kopien lukkede Mad-rækken (alt logget), så den altid kan nås i vinduet.
  const undoRow = () => copy?.undo ? h('div', { key: 'meal-undo', role: 'status', 'data-u5-meal-undo': '',
    style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 8, alignItems: 'center', marginTop: 8 } },
  h('p', { style: { ...s.text, margin: 0 } }, `${copy.saved} ${copy.saved === 1 ? 'måltid' : 'måltider'} fra i går gemt.`),
  h('button', { type: 'button', style: { ...s.secondary, marginTop: 0 }, onClick: undoCopy }, 'Fortryd')) : null
  const undoResultLine = () => copy?.undoResult === 'ok'
    ? h('p', { key: 'meal-undone', role: 'status', style: hint }, `${copy.ids.length} måltider fra i går er fortrudt.`)
    : copy?.undoResult === 'partial' ? h('p', { key: 'meal-undone', role: 'alert', style: hint }, `${copy.undone} af ${copy.ids.length} måltider fra i går blev fortrudt. Resten er stadig gemt; se Kost.`) : null
  // Ordre 2370 (fund 3 og 5): kostklientens Hjem har allerede Åbn kost i kortet over; Log mad var kun en vejviser dertil.
  const mealVejviserSkjult = props.kortDagsform === true && !copyList.length
  // 3178 (Marc 6. dec.: "effektivisere hvordan atleten bruger appen"): dagens næste åbne planmåltid i ét tryk. Knappen bestiller
  // måltidet og åbner Kost, hvor Kost i dag gemmer det med sin egen "spist som planlagt" (kvittering og Fortryd som der).
  const planIDag = planNames && mealData && !copy ? [...(mealData.todayNames ?? [])] : null
  const naestePlan = planIDag ? planNames.find((navn, i) => String(navn ?? '').trim() && planTally(planNames.slice(0, i + 1), planIDag).logged < i + 1) : null
  const naesteKnap = () => naestePlan && typeof props.setTab === 'function' ? h('button', { type: 'button', style: primary, 'data-hjem-et-tryk-plan': '',
    'aria-label': `Spist som planlagt: ${String(naestePlan).trim()}`,
    onClick: () => { bestilPlanMaaltid(athleteId, today, naestePlan); latest.current.setTab?.('kost') } }, `${String(naestePlan).trim()} som planlagt`) : null
  // 4152 (Marc 13. dec.: "nemmere at tjekke for brugeren og mere synliggjort"): måltider, kcal og protein spist mod dagens plan
  // står på Hjem, også når alt er logget; "Se ugens måltider" åbner Kost rullet frem til Ugen (4101). Uden plan: intet nyt.
  // 4249/4330: samme proteinmål som Kost i dag via dagensMaal: den aktive plan, coachens mål (athletes.protein_target) kun
  // inden for 5 % af planen eller uden planmål (4312). 4249 lod coachens mål altid vinde, så Hjem viste 160 og Kost i dag 93.
  const kostTal = planNames && mealData ? kostTalLinje({ antal: planNames.length, logget: mealData.planLogged ?? mealData.today,
    kcal: mealData.todayKcal, kcalMaal: plan.kcal, protein: mealData.todayProtein,
    proteinMaal: dagensMaal({ targets: { protein: plan.protein }, profileTargets: { protein: +athlete?.protein_target } }).protein }) : null
  const seUgenKnap = () => planNames && typeof props.setTab === 'function' ? h('button', { key: 'se-ugen', type: 'button', style: { ...s.link, width: 'auto', minHeight: 32, fontSize: 14 }, 'data-hjem-se-ugen': '',
    onClick: () => { bestilSeUgen(); latest.current.setTab?.('kost') } }, 'Se ugens måltider') : null
  // Én linje: tallet og vejen til Ugen side om side, så Hjem ikke bliver længere end nødvendigt (vægt og dagsform står under).
  // 4169: står kosttallet, er det dagens tal ét sted; den gamle planlinje skjules, og kun fri mad står kort under.
  // Uden kosttal (ingen plannavne eller måltider endnu) står planlinjen som før.
  const planTextVist = kostTal ? (mealData?.free > 0 ? '+ ' + mealData.free + (plan.friPct > 0 ? ' fri.' : ' uden for planen.') : null) : planText
  const starterLine = () => startVist ? h('p', { key: 'kostplan-starter', 'data-hjem-kostplan-starter': startVist, style: { ...hint, margin: '6px 0 0', color: farve.tekst } },
    `Din kostplan starter ${dagOgDato(startVist).toLowerCase()}`.replace(/\.?$/, '. '),
    h('button', { type: 'button', style: { ...s.link, width: 'auto', minHeight: 44, fontSize: 14 }, onClick: go('kost') }, 'Se planen og køb ind')) : null
  const kostTalLine = () => kostTal ? h('div', { key: 'kost-tal', style: { ...hint, margin: '6px 0 0', color: farve.tekst, display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 10 } },
    h('span', { 'data-hjem-kost-tal': '' }, kostTal), seUgenKnap()) : null
  // 3550: uden kostplan lukker første gemte række Mad; beskeden om delvis kopi står derfor også uden for Mad-rækken.
  const partialLine = () => partialCopy
    ? h('p', { key: 'meal-partial', role: 'alert', style: hint }, `${copy.saved} af ${copy.total} måltider blev gemt. Log resten under Kost.`) : null
  const mealErrorRow = () => h('div', { key: 'meal', style: row, 'data-u5-meal': '', 'data-u5-meal-error': '' },
    h('p', { style: label }, 'Mad'),
    h('p', { role: 'alert', style: { ...hint, margin: '0 0 8px' } }, 'Maden kunne ikke hentes. Tjek nettet, og hent igen.'),
    h('button', { type: 'button', style: primary, disabled: meals?.retrying === true,
      onClick: () => { setMeals(current => ({ ...current, retrying: true })); setMealsTry(n => n + 1) } }, meals?.retrying ? 'Henter…' : 'Hent mad igen'))
  const mealRow = () => !mealData && mealsError ? mealErrorRow() : mealVejviserSkjult && !copy && !(planText && mealData?.today > 0) && !naesteKnap() ? null : h('div', { key: 'meal', style: row, 'data-u5-meal': '' },
    h('p', { style: label }, 'Mad'),
    starterLine(),
    naesteKnap(),
    copyList.length && !copy?.undoResult
      ? h('button', { type: 'button', style: primary, disabled: copy?.running || copy?.undoing, onClick: repeatYesterday },
        copy?.running ? `Logger ${copy.saved + 1} af ${copy.total}…`
          : `Jeg spiste som i går (${copyList.length} ${copyList.length === 1 ? 'måltid' : 'måltider'})`)
      : mealVejviserSkjult || naesteKnap() ? null : h('button', { type: 'button', style: primary, disabled: typeof props.setTab !== 'function', onClick: go('kost') }, 'Log mad'),
    undoRow(),
    kostTalLine(),
    copy?.undoResult ? undoResultLine()
      : partialLine() ? partialLine()
          : planTextVist ? h('p', { style: hint, 'data-u5-meal-plan': '' }, planTextVist)
            : copyList.length && !kostTal ? h('p', { style: hint }, 'Spiste du andet? Ret det under Kost.') : null)

  const rows = { weight: weightRow, readiness: readinessRow, meal: mealRow }
  // U6 (kontrollens U5-bemærkning): Mad står øverst i kortet, så knappen ses over bundmenuen ved åbning
  // på 390 px (ordre 2078: pas-kortet ligger over, så Mad efter vægt og dagsform lå under menuen).
  // Ordre 2425: træning har ingen række her; passet står i "Dagens pas" lige over, og planvægten ligger i første sæt.
  const mealFirst = u6Enabled('mealFirst', props.u6MealFirst)
  const shownOrder = keys => mealFirst ? ['meal', 'weight', 'readiness'].filter(key => keys.includes(key)) : keys
  return h('section', { style: { ...s.card, padding: 16 }, 'aria-label': 'I dag', 'data-u5-today': '' },
    h('p', { style: { ...s.eyebrow, margin: 0 } }, 'I dag'),
    h('h2', { style: { ...s.heading, fontSize: 20, margin: '4px 0 0' } }, model.headline),
    model.doneLine && h('p', { style: { ...hint, margin: '4px 0 0' } }, `${model.doneLine} ✓`),
    // 2359: Mad lukket af planmåltiderne, men der er også fri mad: vis den kort i samme linje.
    !model.missing.includes('meal') && model.free > 0 && h('p', { style: { ...hint, margin: '4px 0 0' }, 'data-u5-meal-free': '' }, `+ ${model.free}${plan?.friPct > 0 ? ' fri' : ' uden for planen'}`),
    // 2353: lukkede kopien Mad-rækken, står Fortryd lige under overskriften, så den ses over folden på 390 px.
    !model.missing.includes('meal') && undoRow(),
    !model.missing.includes('meal') && partialLine(),
    // 4152: alt logget: kosttallet og vejen til Ugen står under overskriften i stedet for Mad-rækken.
    !model.missing.includes('meal') && kostTalLine(),
    ...shownOrder(model.missing).map(key => rows[key]?.()),
    feeling())
}
