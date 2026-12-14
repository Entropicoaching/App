// Ordre 4150: allergener og vejledende priser til husstandens fælles mad og budget.
// Allergenerne er de samme som i scripts/kostplan/opskrift-uge.mjs (ordre 3940). Priserne ligger ét sted
// (ordre 4165): husstand/priser.mjs, som også opskrift-uge.mjs importerer. Ingen personoplysninger.
import { FOODS } from '../foedevarer/index.mjs'
export { PRISER, raekkePris } from '../husstand/priser.mjs'

// Allergener: ord, der matches mod varenavn, indkøbsvare, krydderier og rettens navn.
// Bredt med vilje: et falsk ja fjerner en ret for meget, et falsk nej må aldrig ske.
export const ALLERGENER = Object.freeze({
  maelk: ['mælk', 'skyr', 'kvark', 'yoghurt', 'ost', 'smør', 'fløde', 'cremefraiche', 'parmesan', 'cottage', 'a38', 'tzatziki', 'raita', 'valle', 'kasein', 'pesto', 'dressing', 'burgerboller'],
  gluten: ['rugbrød', 'franskbrød', 'brød', 'pasta', 'tortilla', 'knækbrød', 'havre', 'müsli', 'bulgur', 'couscous', 'hvedemel', 'burgerboller', 'soja', 'worcestershire', 'bouillon', 'rasp'],
  aeg: ['æg', 'pandekage', 'mayonnaise', 'dressing', 'burgerboller'],
  fisk: ['laks', 'tun', 'makrel', 'torsk', 'fisk', 'sild', 'rødspætte', 'ansjos', 'worcestershire'],
  skaldyr: ['rejer', 'skaldyr', 'krabbe', 'hummer', 'jomfruhummer', 'muslinger', 'blæksprutte'],
  noedder: ['mandel', 'mandler', 'valnød', 'hasselnød', 'cashew', 'pistacie', 'pekan', 'nød', 'pesto', 'müsli'],
  jordnoedder: ['jordnød', 'peanut'],
  soja: ['soja', 'edamame', 'tofu'],
  sesam: ['sesam', 'hummus', 'tahin'],
  selleri: ['selleri', 'bouillon'],
  sennep: ['sennep', 'dressing'],
})
export const ALLERGI_NAVN = Object.freeze({
  maelk: 'mælk', gluten: 'gluten', aeg: 'æg', fisk: 'fisk', skaldyr: 'skaldyr', noedder: 'nødder',
  jordnoedder: 'jordnødder', soja: 'soja', sesam: 'sesam', selleri: 'selleri', sennep: 'sennep',
})
export const ALLERGI_NOEGLER = Object.freeze(Object.keys(ALLERGENER))

// Ord for smag, der ikke står i retterne, men i køkkenet eller varerne.
const SYNONYMER = {
  asiatisk: ['thailandsk', 'kinesisk', 'japansk', 'koreansk', 'indisk'],
  krydret: ['karry', 'chili', 'tikka', 'keema', 'garam masala'],
  svampe: ['champignon'], svamp: ['champignon'],
  fisk: ALLERGENER.fisk, kylling: ['kylling'], okse: ['okse', 'bøf'], svin: ['svin', 'skinke', 'mørbrad', 'hamburgerryg'],
  kartofler: ['kartof'], ris: ['ris kogt', 'risotto'], 'dansk mad': ['dansk'], dansk: ['dansk'],
  kokos: ['kokos'], bønner: ['bønner', 'edamame', 'kikærter'], mexicansk: ['mexicansk', 'tortilla', 'salsa'],
}
export const norm = s => String(s ?? '').toLowerCase().normalize('NFC').trim()
export const ord = word => SYNONYMER[norm(word)] ?? [norm(word)]

const byId = new Map(FOODS.map(f => [f.id, f]))
const tekster = recipe => [recipe.name, recipe.koekken, ...(recipe.krydderier ?? []),
  ...recipe.ingredients.flatMap(i => [byId.get(i.foodId)?.name, i.vare])].filter(Boolean).map(norm)
// De ord fra listen, som retten rammer.
export const rammer = (recipe, words) => {
  const t = tekster(recipe)
  return words.filter(w => w && t.some(s => s.includes(w)))
}
