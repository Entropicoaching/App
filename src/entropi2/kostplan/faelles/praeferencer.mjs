// Ordre 4150: allergener og vejledende priser til husstandens fælles mad og budget.
// Allergenerne er de samme som i scripts/kostplan/opskrift-uge.mjs (ordre 3940). Priserne ligger ét sted
// (ordre 4165): husstand/priser.mjs, som også opskrift-uge.mjs importerer. Ingen personoplysninger.
import { FOODS } from '../foedevarer/index.mjs'
export { PRISER, raekkePris } from '../husstand/priser.mjs'

export { ALLERGENER, ALLERGI_NAVN, ALLERGI_NOEGLER, norm } from './allergier.mjs'
import { ALLERGENER, norm } from './allergier.mjs'

// Ord for smag, der ikke står i retterne, men i køkkenet eller varerne.
const SYNONYMER = {
  asiatisk: ['thailandsk', 'kinesisk', 'japansk', 'koreansk', 'indisk'],
  krydret: ['karry', 'chili', 'tikka', 'keema', 'garam masala'],
  svampe: ['champignon'], svamp: ['champignon'],
  fisk: ALLERGENER.fisk, kylling: ['kylling'], okse: ['okse', 'bøf'], svin: ['svin', 'skinke', 'mørbrad', 'hamburgerryg'],
  kartofler: ['kartof'], ris: ['ris kogt', 'risotto'], 'dansk mad': ['dansk'], dansk: ['dansk'],
  kokos: ['kokos'], bønner: ['bønner', 'edamame', 'kikærter'], mexicansk: ['mexicansk', 'tortilla', 'salsa'],
}
export const ord = word => SYNONYMER[norm(word)] ?? [norm(word)]

const byId = new Map(FOODS.map(f => [f.id, f]))
const tekster = recipe => [recipe.name, recipe.koekken, ...(recipe.krydderier ?? []),
  ...recipe.ingredients.flatMap(i => [byId.get(i.foodId)?.name, i.vare])].filter(Boolean).map(norm)
// De ord fra listen, som retten rammer.
export const rammer = (recipe, words) => {
  const t = tekster(recipe)
  return words.filter(w => w && t.some(s => s.includes(w)))
}
