// 4222 (Marc 15. dec.): e2e-fixturer må ikke vise opdigtede tal. En fødevare slås op i Frida 5.5 via samme
// kobling som produktion (fridaRaekke); ukendte fødevarer får intet tal (null), som i appen.
import { NUTRIENTS } from '../src/entropi2/kostplan/foedevarer/catalog.mjs'
import { fridaRaekke } from '../src/entropi2/kostplan/foedevarer/naeringsopslag.mjs'

export const fridaFood = (id, name) => {
  const raekke = fridaRaekke({ name })
  const nutrientsPer100g = Object.fromEntries(Object.keys(NUTRIENTS).map(key => [key, raekke?.values?.[key] ?? null]))
  return { id, name, preparation: raekke ? raekke.navn : 'ukendt', basisGrams: 100, nutrientsPer100g,
    source: { citation: raekke ? `Frida 5.5, FoodID ${raekke.foodId}` : 'ingen række i Frida 5.5', verification: raekke ? 'frida' : 'ukendt' } }
}
