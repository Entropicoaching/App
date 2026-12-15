import { FOODS } from './foedevarer/index.mjs'
import { DANSKE_DAGLIGVARER } from './realisme.mjs'
import { normaltSpaend } from './portionSpaend.mjs'

// Ordre 4217: portionsregler ét sted (spændene står i portionSpaend.mjs med Marcs ord). Realismeprøven ændres ikke.

// Mælk til grød eller havre: 2 til 3 gange havregrynenes vægt. 4223: gælder alle mælketyper og plantedrikke.
export const MAELK_TIL_GROED = Object.freeze(['Mælk minimælk', 'Mælk letmælk', 'Mælk sødmælk', 'Havremælk', 'Sojamælk'])
export const FORHOLD = Object.freeze(MAELK_TIL_GROED.map(med => Object.freeze({ base: 'Havregryn', med, min: 2, max: 3 })))

// Tilbehør, der kan lægges til, når måltidet ikke kan blive større, i denne rækkefølge: frugt, nødder, brød.
export const TILFOEJ = Object.freeze(['Banan', 'Mandler', 'Rugbrød'])
// Tilbehør, der kan tages fra, når måltidet ikke kan blive mindre.
const FJERNBAR = new Set(['Banan', 'Appelsin', 'Æble', 'Pære', 'Blåbær', 'Jordbær', 'Hindbær', 'Mandler', 'Valnødder',
  'Græskarkerner', 'Rugbrød', 'Grovbrød', 'Franskbrød', 'Knækbrød', 'Honning', 'Syltetøj'])

const byId = new Map(FOODS.map(food => [food.id, food]))
const byName = new Map(FOODS.map(food => [food.name, food]))
const madAf = item => (item?.foodId ? byId.get(item.foodId) : null) ?? byName.get(item?.name) ?? null
const kcal100 = food => food?.nutrientsPer100g?.energyKcal ?? 0

export function portionSpaend(name) {
  const eget = normaltSpaend(name)
  if (eget) return eget
  const vare = DANSKE_DAGLIGVARER[name]
  return vare ? { min: vare.minGram, max: vare.maxGram } : null
}

// 4223: coachens Ret gram må sætte andre gram, men får en rolig advarsel uden for det normale spænd.
export function usaedvanligPortion(name, grams) {
  const g = Number(grams), spaend = portionSpaend(name)
  if (!spaend || grams === '' || grams === null || !(g > 0) || g >= spaend.min && g <= spaend.max) return null
  return `Usædvanlig portion: normalt ${spaend.min} til ${spaend.max} g`
}

// Hele tal: under 100 g til 5 g, fra 100 g til 10 g, altid inden for spændet.
export function rundPortion(grams, spaend = null) {
  const trin = grams < 100 ? 5 : 10
  let g = Math.max(5, Math.round(grams / trin) * trin)
  if (spaend && g > spaend.max) g = Math.floor(spaend.max / 5) * 5
  if (spaend && g < spaend.min) g = Math.ceil(spaend.min / 5) * 5
  return g
}

// items: [{ foodId } eller { name }, grams]. Returnerer en liste af problemer på dansk; tom liste er i orden.
export function tjekPortioner(items) {
  const problemer = []
  const gram = new Map()
  for (const item of items ?? []) {
    const food = madAf(item)
    const name = food?.name ?? item?.name ?? 'ukendt'
    gram.set(name, item.grams)
    if (!Number.isInteger(item.grams)) problemer.push(`${name} ${item.grams} g er ikke et helt tal.`)
    const spaend = portionSpaend(name)
    if (spaend && (item.grams < spaend.min || item.grams > spaend.max))
      problemer.push(`${name} ${item.grams} g er uden for en normal portion (${spaend.min} til ${spaend.max} g).`)
  }
  for (const regel of FORHOLD) {
    const base = gram.get(regel.base), med = gram.get(regel.med)
    if (base > 0 && med > 0 && (med < regel.min * base - 0.5 || med > regel.max * base + 0.5))
      problemer.push(`${regel.med} ${med} g passer ikke til ${regel.base} ${base} g (${regel.min} til ${regel.max} gange).`)
  }
  return problemer
}

// Sætter mælken inden for forholdet til havregrynene efter afrunding.
export function retForhold(items) {
  const navn = item => madAf(item)?.name
  return items.map(item => {
    const regel = FORHOLD.find(r => r.med === navn(item))
    const base = regel && items.find(other => navn(other) === regel.base)
    if (!base) return item
    const op = x => x < 100 ? Math.ceil(x / 5) * 5 : Math.ceil(x / 10) * 10
    const ned = x => x < 100 ? Math.floor(x / 5) * 5 : Math.floor(x / 10) * 10
    const lav = op(regel.min * base.grams), hoej = ned(regel.max * base.grams)
    return lav <= hoej ? { ...item, grams: Math.min(hoej, Math.max(lav, item.grams)) } : item
  })
}

const kcalAf = items => items.reduce((sum, item) => sum + kcal100(madAf(item)) * item.grams / 100, 0)

function interval(items) {
  let lav = 0, hoej = Infinity
  for (const item of items) {
    const spaend = portionSpaend(madAf(item)?.name)
    if (!spaend || !(item.grams > 0)) continue
    lav = Math.max(lav, spaend.min / item.grams)
    hoej = Math.min(hoej, spaend.max / item.grams)
  }
  return { lav, hoej }
}

// Skalerer et måltid mod et kcal-mål: hele måltidet i samme forhold. Kan en vare ikke følge med uden at
// forlade sit spænd, stopper skaleringen ved spændet, og et tilbehør lægges til (for lidt) eller tages fra
// (for meget). Returnerer { items, kcal, rest, tilfoejet, fjernet }; rest er de kcal, der ikke kunne nås.
export function skalerMaaltid(items, kcalMaal) {
  let cur = items.map(item => { const food = madAf(item); return { foodId: food?.id ?? item.foodId, name: food?.name ?? item.name, grams: item.grams } })
  const fjernet = []
  for (;;) {
    const { lav } = interval(cur)
    const f = kcalMaal / kcalAf(cur)
    const kandidat = cur.filter(item => FJERNBAR.has(item.name)).sort((a, b) => kcalAf([b]) - kcalAf([a]))[0]
    if (!(f < lav) || !kandidat || cur.length < 2) break
    cur = cur.filter(item => item !== kandidat)
    fjernet.push(kandidat.name)
  }
  const { lav, hoej } = interval(cur)
  if (lav > hoej) throw new RangeError('Måltidet kan ikke skaleres, fordi grundportionen bryder portionsreglerne.')
  const f = kcalMaal / kcalAf(cur)
  const faktor = Math.min(hoej, Math.max(lav, f))
  let skaleret = retForhold(cur.map(item => ({ ...item, grams: rundPortion(item.grams * faktor, portionSpaend(item.name)) })))
  const tilfoejet = []
  if (f > hoej) {
    for (const name of TILFOEJ) {
      const rest = kcalMaal - kcalAf(skaleret)
      if (rest < 40 || skaleret.length >= 8) break
      if (skaleret.some(item => item.name === name)) continue
      const food = byName.get(name), spaend = portionSpaend(name)
      const grams = rundPortion(Math.min(spaend.max, rest / kcal100(food) * 100), spaend)
      if (kcal100(food) * spaend.min / 100 > rest + 40) continue
      skaleret = [...skaleret, { foodId: food.id, name, grams }]
      tilfoejet.push(name)
    }
  }
  const kcal = kcalAf(skaleret)
  return { items: skaleret, kcal, rest: kcalMaal - kcal, tilfoejet, fjernet }
}
