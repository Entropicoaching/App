import { athleteGoals, goalFields, goalWeight, goalDate } from './profileGoalsModel.mjs'

const schema = 'entropi2-profile-goals/v1'
const validId = value => typeof value === 'string' && value.trim().length > 0
export function ownGoalScope(scope) {
  return scope?.enabled === true && validId(scope.ownerId) && validId(scope.athleteId) && scope.athleteUserId === scope.ownerId
}
export function goalStorageKey(scope) {
  if (!ownGoalScope(scope)) throw Error('scope')
  return `entropi2:profile:goals:v1:${encodeURIComponent(scope.ownerId)}:${encodeURIComponent(scope.athleteId)}`
}

function checkedFields(fields) {
  if (!fields || Array.isArray(fields) || typeof fields !== 'object' ||
      Object.keys(fields).some(key => !goalFields.includes(key))) throw Error('local format')
  const result = {}
  for (const [key, value] of Object.entries(fields)) {
    if (key === 'goal') {
      // A full local snapshot may retain the coach's existing free text.
      if (value !== null && (typeof value !== 'string' || !value.trim() || value !== value.trim())) throw Error('local goal')
    } else if (key === 'competition_date') {
      if (goalDate(value) === undefined || value !== goalDate(value)) throw Error('local date')
    } else if (goalWeight(value) === undefined || value !== goalWeight(value)) throw Error('local weight')
    result[key] = value
  }
  return result
}

// Public read adapter for future nutrition/forecast consumers. Call on demand
// with an explicit current owner and athlete; OFF never touches data/storage.
export function readProfileGoals(options = {}) {
  if (options.enabled !== true) return null
  const { scope, athlete, storage, isCurrent = () => true } = options
  if (!ownGoalScope(scope) || athlete?.id !== scope.athleteId || athlete?.user_id !== scope.ownerId) return null
  const values = athleteGoals(athlete)
  if (!isCurrent()) throw Error('scope changed')
  const store = storage?.()
  if (!isCurrent()) throw Error('scope changed')
  if (!store || typeof store.getItem !== 'function') throw Error('local unavailable')
  const raw = store.getItem(goalStorageKey(scope)) ?? null
  if (!isCurrent()) throw Error('scope changed')
  let local = {}
  if (raw != null) {
    const record = JSON.parse(raw)
    if (record?.schema !== schema) throw Error('local schema')
    local = checkedFields(record.fields)
    // Ordre 3781: har coachen flyttet eller slettet fx stævnedatoen siden atleten gemte, vinder coachens værdi.
    // Ældre poster uden base beholder den lokale værdi.
    if (record.base != null) {
      const base = checkedFields(record.base)
      local = Object.fromEntries(Object.entries(local).filter(([key]) => !Object.hasOwn(base, key) || base[key] === values[key]))
    }
  }
  return { values: { ...values, ...local }, local, raw }
}

export function writeProfileGoals(scope, fields, storage, options = {}) {
  const key = goalStorageKey(scope), checked = checkedFields(fields)
  const isCurrent = options.isCurrent ?? (() => true)
  if (!isCurrent()) throw Error('scope changed')
  const store = storage?.()
  if (!isCurrent()) throw Error('scope changed')
  if (!store || typeof store.setItem !== 'function' || typeof store.getItem !== 'function') throw Error('local unavailable')
  if (Object.hasOwn(options, 'expectedRaw') && (store.getItem(key) ?? null) !== options.expectedRaw) throw Error('local changed')
  if (!isCurrent()) throw Error('scope changed')
  const base = options.base == null ? undefined : checkedFields(options.base)
  const raw = JSON.stringify(base ? { schema, fields: checked, base } : { schema, fields: checked })
  store.setItem(key, raw)
  return raw
}

// Ordre 4108: atletens mål i athlete_goals_v1, så coachen ser dem. Findes tabellen ikke (som i produktion
// før migrationen), giver alle kald state 'missing', og telefonens localStorage bruges uændret.
export const GOALS_TABLE = 'athlete_goals_v1'
const GOALS_COLUMNS = 'athlete_id, ' + goalFields.join(', ') + ', updated_at'
const remoteMissing = error => ['42P01', 'PGRST205'].includes(error?.code) ||
  /does not exist|could not find the table/i.test(typeof error?.message === 'string' ? error.message : '')
const remoteState = error => remoteMissing(error) ? 'missing' : 'error'

export function remoteGoalFields(row) {
  if (!row || typeof row !== 'object') return null
  const goal = typeof row.goal === 'string' && row.goal.trim() ? row.goal.trim() : null
  const date = typeof row.competition_date === 'string' ? row.competition_date.slice(0, 10) : row.competition_date
  return { goal, weight_class: goalWeight(row.weight_class) ?? null, competition_date: goalDate(date) ?? null,
    target_weight: goalWeight(row.target_weight) ?? null }
}

export async function readRemoteGoals(client, athleteId) {
  if (!client || typeof client.from !== 'function' || !validId(athleteId)) return { state: 'error', fields: null }
  try {
    const { data, error } = await client.from(GOALS_TABLE).select(GOALS_COLUMNS).eq('athlete_id', athleteId).limit(1)
    if (error) return { state: remoteState(error), fields: null }
    const row = Array.isArray(data) ? data[0] : data
    return { state: 'ready', fields: remoteGoalFields(row), updatedAt: row?.updated_at ?? null }
  } catch { return { state: 'error', fields: null } }
}

export async function writeRemoteGoals(client, athleteId, fields) {
  if (!client || typeof client.from !== 'function' || !validId(athleteId)) return { state: 'error' }
  const checked = checkedFields(fields)
  try {
    const { error } = await client.from(GOALS_TABLE)
      .upsert({ athlete_id: athleteId, ...checked, updated_at: new Date().toISOString() }, { onConflict: 'athlete_id' })
    return { state: error ? remoteState(error) : 'ready' }
  } catch { return { state: 'error' } }
}

// Læser tabellen. Har atleten ingen række endnu, men lokale mål på telefonen, flyttes de op én gang,
// og den lokale post fjernes først, når skrivningen lykkedes. Returnerer null uden tabel eller ved fejl.
export async function syncProfileGoals({ client, scope, athlete, storage, isCurrent = () => true } = {}) {
  if (!ownGoalScope(scope) || athlete?.id !== scope.athleteId || athlete?.user_id !== scope.ownerId) return null
  const remote = await readRemoteGoals(client, scope.athleteId)
  if (!isCurrent() || remote.state !== 'ready') return null
  if (remote.fields) return { values: remote.fields, moved: false }
  const local = readProfileGoals({ enabled: true, scope, athlete, storage, isCurrent })
  if (!local || !Object.keys(local.local).length) return { values: local?.values ?? athleteGoals(athlete), moved: false }
  const written = await writeRemoteGoals(client, scope.athleteId, local.values)
  if (!isCurrent() || written.state !== 'ready') return null
  try { storage?.()?.removeItem?.(goalStorageKey(scope)) } catch { /* den lokale kopi ignoreres, når rækken findes */ }
  return { values: local.values, moved: true }
}
