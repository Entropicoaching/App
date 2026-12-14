// 4206 (Marc 14. dec. ca. 21:55: "derudover skal vi også have koblet rigtige opskrifter på").
// Ét opslag for måltidets opskrift: planens opskriftId (skillens kostuger, 3941), ellers den opskrift fra
// coachens liste, hvis fødevarer måltidet består af. Coachens "Hurtigt opskriftsvalg" sætter netop
// opskriftens fødevarer ind (skaleret gram), men gemmer intet id, så fødevarerne er det, der findes i
// planen i dag. Et måltid med andre eller flere fødevarer får ingen opskrift.
import { ALLE_OPSKRIFTER } from '../husstand/opskrifter.mjs'
import { RECIPES } from './recipes.mjs'
import { FOODS } from '../foedevarer/index.mjs'
import { fridaRaekke } from '../foedevarer/naeringsopslag.mjs'

export const OPSKRIFT_OPSLAG = Object.freeze([...ALLE_OPSKRIFTER, ...RECIPES])

const navn = new Map(FOODS.map(food => [food.id, food.name]))
const noegle = navne => [...navne].map(n => String(n ?? '').trim()).sort().join('|')
const efterFoedevarer = new Map(RECIPES.map(r => [noegle(r.ingredients.map(item => navn.get(item.foodId))), r]))
const efterId = new Map(OPSKRIFT_OPSLAG.map(r => [r.id, r]))

export function opskriftTilMaaltid(meal) {
  if (!meal) return null
  if (meal.opskriftId) return efterId.get(meal.opskriftId) ?? null
  const foods = Array.isArray(meal.foods) ? meal.foods : []
  if (!foods.length) return null
  const navne = foods.map(food => food?.name)
  if (new Set(navne).size !== navne.length) return null
  return efterFoedevarer.get(noegle(navne)) ?? null
}

export const UKENDT = 'Ukendt, mangler data'
const MAKRO = Object.freeze({ kcal: 'energyKcal', protein: 'proteinG', kulhydrat: 'carbohydrateG', fedt: 'fatG', fibre: 'fibreG' })
const rund = value => Math.round(value * 10) / 10

// Opskriftens ingredienser med Frida 5.5-tal for grundportionen. Kilden står ved hvert tal;
// en vare uden række i Frida får null og UKENDT, aldrig et gæt.
export function opskriftsTal(recipe) {
  const ingredienser = recipe.ingredients.map(item => {
    const n = navn.get(item.foodId)
    const raekke = fridaRaekke({ name: n })
    const kilde = raekke ? `Frida 5.5: ${raekke.navn}${raekke.slags === 'naermeste' ? ' (nærmeste række)' : ''}` : UKENDT
    return { navn: n, gram: item.grams, kilde,
      frida: raekke ? { foodId: raekke.foodId, navn: raekke.navn, slags: raekke.slags } : null,
      ...Object.fromEntries(Object.entries(MAKRO).map(([key, frida]) => {
        const v = raekke?.values?.[frida]
        return [key, typeof v === 'number' && Number.isFinite(v) ? rund(v * item.grams / 100) : null]
      })) }
  })
  const portioner = recipe.portioner ?? 1
  const sum = Object.fromEntries(Object.keys(MAKRO).map(key => {
    const kendte = ingredienser.filter(i => i[key] !== null)
    return [key, kendte.length ? rund(kendte.reduce((s, i) => s + i[key], 0) / portioner) : null]
  }))
  return { ingredienser, pr_portion: sum, mangler: ingredienser.filter(i => !i.frida).map(i => i.navn) }
}
