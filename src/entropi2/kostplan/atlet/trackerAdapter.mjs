import { createNutritionController } from '../../nutrition/controller.mjs'
import { mountNutrition } from '../../nutrition/view.mjs'
import { createAthleteDay, mealKey } from './dayModel.mjs'
import { trackerReceipts, sameLoggedMeal } from './trackerReceipts.mjs'
import { isMealQueued, readMealQueue } from '../../nutrition/maaltidKoe.mjs'

// 3223: fast uuid-formet id for ét planmåltid på én dag (nøglen rummer atlet, dato, plan,
// revision og måltid). Samme tal på alle enheder; to indsættelser giver 23505, aldrig to rækker.
// Formen er som telefonens øvrige id'er (v4-form), så kø, prøver og uuid-kolonnen tager imod det.
export function planRowId(key) {
  const text = 'entropi-planmaaltid:' + key
  const part = seed => {
    let h = seed >>> 0
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0 }
    return h.toString(16).padStart(8, '0')
  }
  const hex = part(2166136261) + part(3735928559) + part(305419896) + part(2654435769)
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${'89ab'[parseInt(hex[16], 16) & 3]}${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

// Reuse the whole existing kcal tracker, including its log, update/remove,
// food portions, favorites and failure UI. Persistence functions are injected.
// Existing nutrition CSS belongs to the assembly, as for mountNutrition itself.
export function mountExistingTracker(host, options = {}) {
  if (options.enabled !== true) return () => {}
  const { athlete, date, contracts, storage, foods, currentDay, onDayChanged, ...view } = options
  const controller = createNutritionController({ enabled: true, athlete, date,
    contracts, storage, foods, currentDay, onDayChanged })
  try {
    const unmount = mountNutrition(host, controller, view)
    let alive = true, requested = false, scheduled = false
    const refresh = () => {
      if (!alive || !requested || scheduled) return
      scheduled = true
      queueMicrotask(() => {
        scheduled = false
        const s = controller.snapshot()
        if (!alive || !requested || s.pending || s.phase === 'loading') return
        requested = false
        void controller.load()
      })
    }
    const unsubscribe = controller.subscribe(refresh)
    // U1 check-in card: a cached snapshot for useSyncExternalStore and the
    // tracker's own log action. Registered before any React subscriber.
    let cached = null
    const uncache = controller.subscribe(() => { cached = null })
    const cleanup = () => { alive = false; unsubscribe(); uncache(); unmount() }
    cleanup.checkin = Object.freeze({
      subscribe: fn => controller.subscribe(fn),
      snapshot: () => { if (!alive) return null; cached ??= controller.snapshot(); return cached },
      log: (meal, intent) => alive ? controller.log(meal, intent) : Promise.resolve(false),
      // 1899 Kost i dag: same food portion path as the diary's own "Log portion".
      logFood: (index, amount, unitIndex, intent) => alive ? controller.logFood(index, amount, unitIndex, intent) : Promise.resolve(false),
      foodAmount: index => alive ? controller.foodAmount(index) : 100,
      undoLog: (token, intent) => alive ? controller.undoLog(token, intent) : Promise.resolve(false),
      undoRows: (rowIds, intent) => alive ? controller.undoRows(rowIds, intent) : Promise.resolve(0),
      // 1923 Kost i dag: the diary's own "Ret måltid" update of the same row.
      update: (rowId, meal, intent) => alive ? controller.update(rowId, meal, intent) : Promise.resolve(false),
      // 1936 Kost i dag: the diary's own confirmed remove of one of today's rows.
      remove: (rowId, intent) => alive ? controller.remove(rowId, intent, true) : Promise.resolve(false),
      // 3202: dagbogen hentes igen, når køen har sendt et måltid.
      reload: () => { if (alive) cleanup.refresh() },
      // 3817: "Hent igen" på Kost i dag og kostvanekortet, når første læsning fejlede uden net.
      load: () => alive ? controller.load() : Promise.resolve(false),
    })
    cleanup.updateWeight = unmount.updateWeight
    cleanup.updateTargets = athlete => { if (alive) controller.setProfileTargets(athlete) }
    cleanup.openFoodLog = outer => alive && unmount.openFoodLog(outer)
    // A plan insert (including a lost response) must be visible when the athlete
    // opens the existing log. Wait for an in-flight tracker mutation to finish.
    cleanup.refresh = () => { requested = true; refresh() }
    return cleanup
  }
  catch (error) { controller.dispose(); throw error }
}

// Assembly seam: loadPlan is an explicit projection of an already available
// active plan, or null when unavailable. No new table, query or activation is
// invented here. Pass the SAME existing nutrition contracts to trackerOptions.
export function createTrackedAthleteDay(options = {}) {
  if (options.enabled !== true) return null
  const { athleteId, date, contracts, storage, currentDay, loadPlan = async () => null } = options
  const writable = typeof contracts?.saveWithIdentity === 'function'
    && typeof storage?.getItem === 'function' && typeof storage?.setItem === 'function'
  const receipts = writable ? trackerReceipts(storage, athleteId, date) : null
  let loadedPlan = null, loadedLogs = [], seen = new Map(), disposed = false, loadToken = 0
  const scopedLogs = async () => {
    const rows = await contracts.load(athleteId, date)
    if (!Array.isArray(rows) || rows.some(row => row?.athlete_id !== athleteId || row.date > date))
      throw new Error('Forkert kostlog')
    return rows
  }
  const entryKey = mealId => mealKey(athleteId, date, loadedPlan, mealId)
  const loadDay = async () => {
    const token = ++loadToken
    const plan = structuredClone(await loadPlan({ athleteId, date }))
    if (plan === null || plan?.active === false) return { plan }
    const logs = await scopedLogs()
    let entries = receipts?.read() || []
    // 3202: en kvittering, hvis række er sendt fra køen, bekræftes nu; ligger rækken
    // stadig i køen, står måltidet som spist på telefonen. Ellers som før: blokeret.
    const sendt = entries.filter(entry => entry.state === 'pending' && entry.client_id
      && logs.some(row => row.id === entry.client_id && row.date === date && sameLoggedMeal(row, entry)))
    if (sendt.length && !entries.some(entry => entry.state === 'confirmed' && sendt.some(item => item.client_id === entry.log_id))) {
      entries = entries.map(entry => sendt.includes(entry) ? { ...entry, state: 'confirmed', log_id: entry.client_id } : entry)
      try { receipts.write(entries) } catch { entries = receipts.read() }
    }
    const eaten = [], blockedMeals = []
    for (const meal of plan.meals) {
      const entry = entries.find(item => item.key === mealKey(athleteId, date, plan, meal.id))
      if (!entry) continue
      if (entry.state === 'pending' && entry.client_id && isMealQueued(athleteId, entry.client_id)) {
        // 3705: dagens sum skal have køens række med, og readDay kræver en logrække bag
        // hvert spist måltid. Id'et er kvitteringens nøgle, så den hverken rettes eller slettes.
        const queued = readMealQueue(athleteId).find(item => item.id === entry.client_id)
        if (queued?.date !== date || !sameLoggedMeal(queued, entry)) { blockedMeals.push(meal.id); continue }
        logs.push({ id: entry.key, athlete_id: athleteId, date, meal: queued.meal,
          kcal: queued.kcal, protein: queued.protein, carb: queued.carb, fat: queued.fat })
        eaten.push({ key: entry.key, meal_id: meal.id, log_id: entry.key, foods: entry.foods })
        continue
      }
      const row = logs.find(row => row.id === entry.log_id && row.date === date)
      if (entry.state === 'pending' || (row && !sameLoggedMeal(row, entry))) blockedMeals.push(meal.id)
      else if (row) eaten.push({ key: entry.key, meal_id: meal.id, log_id: row.id, foods: entry.foods })
      // A confirmed row removed through the existing tracker is no longer eaten.
    }
    if (!disposed && token === loadToken) {
      loadedPlan = plan; loadedLogs = logs
      seen = new Map(entries.map(entry => [entry.key, JSON.stringify(entry)]))
    }
    return { plan, logs, eaten, blockedMeals }
  }
  const saveMeal = async payload => {
    if (disposed || payload.athlete_id !== athleteId || payload.date !== date
      || payload.key !== entryKey(payload.meal_id)) throw new Error('Forkert dagsplan')
    const entries = receipts.read(), existing = entries.find(entry => entry.key === payload.key)
    // Detect another session's reservation before sending any insert.
    if (JSON.stringify(existing) !== seen.get(payload.key) || existing?.state === 'pending'
      || (existing && loadedLogs.some(row => row.id === existing.log_id && row.date === date)))
      throw new Error('Måltidet skal kontrolleres i kostloggen')
    const rowId = planRowId(payload.key)
    // 3202: rækkens id dannes her og står i kvitteringen, så en række, der først
    // sendes senere fra køen, kan genkendes ved næste hentning.
    const entry = { key: payload.key, meal_id: payload.meal_id, plan_id: payload.plan_id,
      plan_revision: payload.plan_revision, state: 'pending', client_id: rowId, foods: payload.foods.map(({ id, grams }) => ({ id, grams })),
      log: { ...payload.log } }
    const next = entries.filter(item => item.key !== payload.key)
    // Reserve on the athlete's click, BEFORE the existing tracker insert. A
    // failed reservation performs no diary write and is safe to retry.
    try { receipts.write([...next, entry]) } catch { return false }
    // 3223 (F13): kvitteringen ligger kun på denne telefon. Planmåltidets række har derfor et fast
    // id ud fra atlet, dato, plan og måltid (planRowId), og meal_logs læses efter reservationen og
    // før indsættelsen. Har en anden enhed allerede indsat netop den række, markeres måltidet spist
    // uden ny række. Kun det id tæller; en manuel række med samme navn gættes aldrig til at være
    // planmåltidet. Uden svar (dårligt net) går trykket videre som før til 3202's kø.
    let fresh = null
    try { fresh = await scopedLogs() } catch { fresh = null }
    const found = fresh?.find(row => row.id === rowId && row.date === date)
    if (found) {
      // Anden mængde på den anden enhed: kvitteringen bliver stående til kontrol, ingen ny række.
      if (!sameLoggedMeal(found, payload)) throw new Error('Måltidet skal kontrolleres i kostloggen')
      const linked = { ...entry, state: 'confirmed', log_id: found.id }
      const current = receipts.read()
      if (JSON.stringify(current.find(item => item.key === entry.key)) !== JSON.stringify(entry)
        || current.some(item => item.state === 'confirmed' && item.log_id === found.id)) throw new Error('Kvitteringen er ændret')
      receipts.write(current.map(item => item.key === entry.key ? linked : item))
      const counted = loadedLogs.some(row => row.id === found.id)
      if (!disposed) {
        seen.set(linked.key, JSON.stringify(linked))
        if (!counted) loadedLogs = [...loadedLogs, { ...found }]
      }
      // Talte dagen allerede rækken med, må modellen ikke lægge den til en gang til.
      return counted ? { linked: found.id } : true
    }
    let result = await contracts.saveWithIdentity({ athlete_id: athleteId, date, ...payload.log, client_id: entry.client_id })
    // Intet net: rækken ligger i køen med kvitteringens id og sendes én gang senere.
    if (result?.queued === true && result.clientId === entry.client_id) return true
    // The production contract cannot distinguish a lost response from a rejected
    // insert. Keep pending on any unconfirmed result; never automatically retry.
    // 3223: står rækken med planmåltidets faste id nu i kostloggen (mistet svar, eller 23505
    // fordi en anden enhed kom først), er måltidet logget præcis én gang og bekræftes.
    if (result?.ok !== true) {
      let again = null
      try { again = await scopedLogs() } catch { again = null }
      const row = again?.find(item => item.id === rowId && item.date === date && sameLoggedMeal(item, payload))
      if (row && !loadedLogs.some(item => item.id === rowId)) result = { ok: true, id: rowId }
    }
    if (result?.ok !== true || typeof result.id !== 'string' || !result.id.trim()
      || result.id.length > 200 || result.id.startsWith('local:')
      || loadedLogs.some(row => row.id === result.id)) throw new Error('Gemningen er uafklaret')
    // Re-read to preserve another meal's receipt from a different session.
    const current = receipts.read()
    if (JSON.stringify(current.find(item => item.key === entry.key)) !== JSON.stringify(entry))
      throw new Error('Kvitteringen er ændret')
    if (current.some(item => item.state === 'confirmed' && item.log_id === result.id))
      throw new Error('Kostloggen returnerede et genbrugt id')
    receipts.write(current.map(item => item.key === entry.key ? { ...entry, state: 'confirmed', log_id: result.id } : item))
    if (!disposed) {
      seen.set(entry.key, JSON.stringify({ ...entry, state: 'confirmed', log_id: result.id }))
      loadedLogs = [...loadedLogs, { athlete_id: athleteId, date, id: result.id, ...payload.log }]
    }
    return true
  }
  const releaseMeal = async ({ mealId }) => {
    if (disposed || !loadedPlan) return false
    const key = entryKey(mealId), entries = receipts.read(), entry = entries.find(item => item.key === key)
    if (!entry) return false
    const logs = await scopedLogs()
    // A known row must be removed via the ordinary tracker, never by this action.
    if (disposed || (entry.log_id && logs.some(row => row.id === entry.log_id))) return false
    const current = receipts.read()
    if (JSON.stringify(current.find(item => item.key === key)) !== JSON.stringify(entry)) return false
    receipts.write(current.filter(item => item.key !== key))
    return true
  }
  // 1924: et spist planmåltid får ny mængde i SAMME række. Kvitteringen skrives først
  // og lægges tilbage, hvis rækken ikke blev rettet; en anden sessions ændring afvises.
  const adjustMeal = async (payload, writeRow) => {
    if (disposed || !loadedPlan || payload.key !== entryKey(payload.meal_id)) throw new Error('Forkert dagsplan')
    const entries = receipts.read(), existing = entries.find(entry => entry.key === payload.key)
    const row = loadedLogs.find(item => item.id === existing?.log_id && item.date === date)
    if (!existing || existing.state !== 'confirmed' || existing.log_id !== payload.log_id
      || JSON.stringify(existing) !== seen.get(payload.key) || !row || !sameLoggedMeal(row, existing))
      throw new Error('Måltidet skal kontrolleres i kostloggen')
    const next = { ...existing, foods: payload.foods.map(({ id, grams }) => ({ id, grams })), log: { ...payload.log } }
    try { receipts.write(entries.map(item => item.key === next.key ? next : item)) } catch { return false }
    seen.set(next.key, JSON.stringify(next))
    let ok = false
    try { ok = await writeRow(existing.log_id, { ...payload.log }) === true } catch { ok = false }
    if (!ok) {
      // Rækken har stadig den gamle mængde; den gamle kvittering lægges tilbage.
      const current = receipts.read()
      if (JSON.stringify(current.find(item => item.key === next.key)) !== JSON.stringify(next)) throw new Error('Kvitteringen er ændret')
      receipts.write(current.map(item => item.key === next.key ? existing : item))
      if (!disposed) seen.set(next.key, JSON.stringify(existing))
      return false
    }
    if (!disposed) loadedLogs = loadedLogs.map(item => item.id === row.id ? { ...item, ...payload.log } : item)
    return true
  }
  const model = createAthleteDay({ enabled: true, athleteId, date, loadDay, currentDay,
    saveMeal: writable ? saveMeal : undefined, releaseMeal: writable ? releaseMeal : undefined,
    adjustMeal: writable ? adjustMeal : undefined })
  const dispose = model.dispose
  return { ...model, dispose() { disposed = true; loadToken++; loadedPlan = null; loadedLogs = []; seen.clear(); dispose() } }
}
