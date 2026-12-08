// Navigation of the existing catalogue only. Return ORIGINAL indices for logFood.
const searchText = text => String(text ?? '').normalize('NFC').toLocaleLowerCase('da-DK').trim()

// Include origin, portion definition and nutrients: changed/ambiguous entries
// require an explicit choice rather than inheriting an unfinished portion.
export const foodIdentity = food => JSON.stringify([food.id ?? null, food.name, food.isCustom === true,
  food.unit_label ?? null, food.unit_grams ?? null,
  food.kcal100, food.protein100, food.carb100, food.fat100])

// 3361: custom_foods fra databasen (egne og delte, som RLS giver dem) lægges
// før kataloget og markeres som i den ældre kostvisning. Samme id fra
// forælderen erstattes, og en tidligere indlæst databaseliste skiftes ud.
// Er rows ikke en liste (tom læsning eller fejl), er kataloget uændret.
export function withOwnFoods(foods, rows, athleteId) {
  const base = Array.isArray(foods) ? foods : []
  if (!Array.isArray(rows)) return base
  const own = [], ids = new Set()
  for (const row of rows) {
    if (!row || typeof row.name !== 'string' || !row.name.trim()) continue
    if (row.id != null && ids.has(row.id)) continue
    if (row.id != null) ids.add(row.id)
    const mine = row.athlete_id === athleteId
    own.push({ ...row, mine, isCustom: mine, isShared: !mine, ownFood: true })
  }
  return [...own, ...base.filter(food => !food?.ownFood && !(food?.id != null && ids.has(food.id)))]
}

// Forælderen sender allerede custom_foods med mine (lavKostHandlinger). De
// markeres straks, så identiteten er den samme, når databasens kopi lander.
// Uden sådanne fødevarer returneres den samme liste.
const parentOwn = food => typeof food?.mine === 'boolean' && !food.ownFood
export function markOwnFoods(foods) {
  if (!Array.isArray(foods) || !foods.some(parentOwn)) return foods
  return foods.map(food => parentOwn(food) ? { ...food, isCustom: food.mine, isShared: !food.mine, ownFood: true } : food)
}

export const ownFoodLabel = food => food?.ownFood ? (food.isCustom ? ' · Egen' : ' · Delt') : ''

export function foodChoices(foods, query, selected) {
  const needle = searchText(query), matches = [], identities = []
  foods.forEach((food, index) => {
    if (searchText(food.name).includes(needle)) matches.push(index)
    if (foodIdentity(food) === selected) identities.push(index)
  })
  const selectedIndex = identities.length === 1 ? identities[0] : -1
  const pinned = selectedIndex >= 0 && !matches.includes(selectedIndex)
  return { matches, selectedIndex, pinned, indices: pinned ? [selectedIndex, ...matches] : matches }
}
