// Local explicit ingredient contract. Mass (g, kg) and volume (ml, cl, dl, l) are normalised, see massIngredient.
// Preparation and provenance are supplied facts; no title/macro/catalog guessing.
export const ingredientText = value => typeof value === 'string'
  ? value.normalize('NFC').replace(/\p{Cc}/gu, ' ').trim().replace(/\s+/g, ' ') : ''
export function quantityNumber(raw) {
  return typeof raw === 'number' ? raw
    : typeof raw === 'string' && /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(raw.trim()) ? Number(raw.trim().replace(',', '.')) : NaN
}
export function readIngredients(value) {
  if (value == null) return undefined // Legacy templates remain valid, incomplete.
  if (!Array.isArray(value) || value.length > 100) throw new TypeError('Højst 100 ingredienser')
  return value.map((row, index) => {
    const name = ingredientText(row?.name), unit = ingredientText(row?.unit).toLocaleLowerCase('da-DK').replace(/\.+$/, '').trim()
    const quantity = quantityNumber(row?.quantity)
    if (!name || name.length > 200 || !unit || unit.length > 40 || !Number.isFinite(quantity) || quantity <= 0) {
      throw new TypeError(`Ingrediens ${name ? `"${name.slice(0, 40)}" (række ${index + 1})` : `i række ${index + 1}`} kræver navn, positiv mængde og enhed`)
    }
    const item = { name, quantity, unit }
    for (const field of ['foodId', 'preparation']) {
      if (row[field] == null) continue
      const text = ingredientText(row[field])
      if (!text || text.length > 1000) throw new TypeError('Ugyldig ingrediensidentitet eller tilberedning')
      item[field] = text
    }
    if (row.source != null) {
      if (typeof row.source === 'string') {
        const source = ingredientText(row.source)
        if (!source || source.length > 2000) throw new TypeError('Ugyldig kilde')
        item.source = source
      } else {
        const citation = ingredientText(row.source?.citation), verification = ingredientText(row.source?.verification)
        if (!citation || !verification || citation.length > 2000 || verification.length > 1000) throw new TypeError('Kilde kræver citation og status')
        item.source = { citation, verification }
      }
    }
    return item
  })
}
// Én normalisering: masse til gram, rumfang til ml. Rumfang bliver kun til gram,
// når fødevaren har en kendt massefylde (g pr. ml); ellers står det som ml.
const MASSE = { g: 1, gram: 1, gr: 1, kg: 1000, kilo: 1000, kilogram: 1000 }
const RUMFANG = { ml: 1, milliliter: 1, cl: 10, centiliter: 10, dl: 100, deciliter: 100, l: 1000, liter: 1000 }
const MASSEFYLDE = { vand: 1, mælk: 1, minimælk: 1, skummetmælk: 1, sødmælk: 1, letmælk: 1, olie: .92, olivenolie: .92, rapsolie: .92, solsikkeolie: .92 }
export function massefylde(name) {
  const words = ingredientText(name).toLocaleLowerCase('da-DK').split(/[^\p{L}]+/u)
  for (const word of words) if (Object.hasOwn(MASSEFYLDE, word)) return MASSEFYLDE[word]
  return null
}
export function massIngredient(item) {
  const gram = MASSE[item.unit], ml = RUMFANG[item.unit]
  if (gram === undefined && ml === undefined) return item
  let quantity = item.quantity * (gram ?? ml), unit = gram === undefined ? 'ml' : 'g'
  const density = unit === 'ml' ? massefylde(item.name) : null
  if (density !== null) { quantity *= density; unit = 'g' }
  if (!Number.isFinite(quantity)) throw new TypeError('Mængden er for stor')
  return { ...item, quantity, unit }
}
export function ingredientKey(item) {
  return JSON.stringify([item.foodId ?? null,
    item.foodId ? null : ingredientText(item.name).toLocaleLowerCase('da-DK'),
    item.source ?? null, item.preparation?.toLocaleLowerCase('da-DK') ?? null, item.unit])
}
