import { runGuardedWrite } from '../../athleteWriteGuard.js'
import { runGuardedRead } from '../../athleteReadGuard.js'
import { calendarTime } from '../../athlete/kostNumbers.mjs'
import { isDayReceipt } from '../../mealEvidence.mjs'
import { mealTemplateItems } from '../../athlete/kostSkabeloner.mjs'
import { clientMealId, dropQueuedMeal, isNetworkError, queueMeal, readMealQueue, rememberMealClient } from './maaltidKoe.mjs'

// Same meal_logs fields and guards as lavKostHandlinger. No client singleton.
// The assembly supplies its existing authenticated client; tests supply a fake.
export function nutritionContracts({ client, onReadError = () => {}, onWriteError = () => {} }) {
  return {
    // Existing meal_logs update/delete paths, with explicit athlete/day scope.
    // Select the affected identity: a zero-row write must not look successful.
    async remove(row) {
      if (!writableRow(row)) return false
      // 3817: et måltid i køen på samme dag er ikke sendt endnu og droppes med det samme; ellers først efter bekræftet sletning (3705).
      if (readMealQueue(row.athlete_id).some(item => item.id === row.id && item.date === row.date)) dropQueuedMeal(row.athlete_id, row.id)
      const ok = await affected(() => client.from('meal_logs').delete()
        .eq('id', row.id).eq('athlete_id', row.athlete_id).eq('date', row.date).select('id'), row.id)
      if (ok) dropQueuedMeal(row.athlete_id, row.id)
      return ok
    },
    async update(row) {
      const items = mealTemplateItems([row])
      if (!writableRow(row) || !items || isDayReceipt({ meal: items[0].meal.trimStart() })) return false
      return affected(() => client.from('meal_logs').update(items[0])
        .eq('id', row.id).eq('athlete_id', row.athlete_id).eq('date', row.date).select('id'), row.id)
    },
    async load(athleteId, date) {
      if (!athleteId || calendarTime(date) === null) throw new TypeError('Ugyldig kostdato')
      const from = new Date(calendarTime(date) - 30 * 86400000).toISOString().slice(0, 10)
      const result = await runGuardedRead(() => client.from('meal_logs').select('*')
        .eq('athlete_id', athleteId).gte('date', from).lte('date', date)
        .order('created_at', { ascending: false }), onReadError)
      if (!result.ok || !Array.isArray(result.data)) throw new Error('Kostloggen kunne ikke hentes')
      // Defense in depth: a misrouted response cannot cross the athlete boundary.
      if (result.data.some(row => row?.athlete_id !== athleteId)) throw new Error('Forkert atlet i kostloggen')
      return result.data
    },
    // 3361: samme RLS-læsninger som lavKostHandlinger (fetchCustomFoods og
    // fetchMealTemplates). Kun læsning. Fejl giver null, så kosten virker som før.
    async loadCustomFoods(athleteId) {
      if (!athleteId) return null
      try {
        const result = await runGuardedRead(() => client.from('custom_foods').select('*')
          .order('name', { ascending: true }), () => {})
        if (!result.ok || !Array.isArray(result.data)) return null
        return result.data.map(food => ({ ...food, mine: food?.athlete_id === athleteId }))
      } catch { return null }
    },
    async loadMealTemplates(athleteId) {
      if (!athleteId) return null
      try {
        const result = await runGuardedRead(() => client.from('meal_templates').select('*')
          .eq('athlete_id', athleteId).order('created_at', { ascending: false }), () => {})
        if (!result.ok || !Array.isArray(result.data)) return null
        return result.data.filter(row => row?.athlete_id === athleteId)
      } catch { return null }
    },
    // Preserve save's boolean contract for existing consumers. The nutrition
    // controller uses this insert-returning path for safe five-second undo.
    // 3202: rækken får sit id fra telefonen. Svarer serveren ikke, ligger den i
    // maaltidKoe og sendes igen med samme id; svaret er da { queued: true }.
    // 3409: et genforsøg af samme tryk sender clientId fra første forsøg. Landede det
    // sent, afviser databasen nummer to (23505); det er samme række og tæller som gemt.
    async saveWithIdentity(row, { queue = true, clientId: retryId = null } = {}) {
      const items = mealTemplateItems([row])
      if (!row?.athlete_id || calendarTime(row.date) === null || !items || isDayReceipt({ meal: items[0].meal.trimStart() })) return { ok: false, id: null }
      let id = null, writeError = null
      const retry = typeof retryId === 'string' && retryId.length >= 8 ? retryId : null
      const clientId = typeof row.client_id === 'string' && row.client_id.length >= 8 ? row.client_id : retry ?? clientMealId()
      const insert = { id: clientId, athlete_id: row.athlete_id, date: row.date, ...items[0] }
      rememberMealClient(row.athlete_id, client)
      const ok = await runGuardedWrite(async () => {
        const query = client.from('meal_logs').insert(insert)
        const result = await (typeof query?.select === 'function' ? query.select('id') : query)
        const value = result?.data?.[0]?.id
        if (Array.isArray(result?.data) && result.data.length === 1 && typeof value === 'string' && value.trim() && !value.startsWith('local:')) id = value
        return result
      }, error => { writeError = error; onWriteError(error) })
      if (ok !== true && queue && isNetworkError(writeError) && queueMeal(client, insert)) return { ok: false, id: null, queued: true, clientId }
      if (ok !== true && retry && clientId === retry && (writeError?.code === '23505' || /duplicate key/i.test(String(writeError?.message ?? ''))))
        return { ok: true, id: clientId, clientId }
      return { ok: ok === true, id: ok === true ? id : null, clientId }
    },
    async save(row) {
      const items = mealTemplateItems([row])
      if (!row?.athlete_id || calendarTime(row.date) === null || !items || isDayReceipt({ meal: items[0].meal.trimStart() })) return false
      return runGuardedWrite(() => client.from('meal_logs').insert({
        athlete_id: row.athlete_id, date: row.date, ...items[0],
      }), onWriteError)
    },
  }
  async function affected(run, id) {
    let matched = false
    const ok = await runGuardedWrite(async () => {
      const result = await run()
      matched = Array.isArray(result?.data) && result.data.length === 1 && result.data[0]?.id === id
      return result
    }, onWriteError)
    return ok === true && matched
  }
}

const writableRow = row => typeof row?.id === 'string' && row.id.trim() && !row.id.startsWith('local:')
  && typeof row.athlete_id === 'string' && row.athlete_id.trim() && calendarTime(row.date) !== null
