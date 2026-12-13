// Ordre 4150: allergener og vejledende priser til husstandens fælles mad og budget.
// Samme lister som scripts/kostplan/opskrift-uge.mjs (ordre 3940); scriptet kan ikke importeres i appen,
// fordi det læser filer. Rettes priserne, så ret begge steder. Ingen personoplysninger.
import { FOODS } from '../foedevarer/index.mjs'
import { PAKNINGER } from '../husstand/indkoeb.mjs'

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

// Vejledende priser i kr pr. pakning (eller pr. stk) i en discountbutik, dec. 2026.
// Nøglen er den samme som i PAKNINGER. Marc kan rette dem; de bruges kun til budgettet.
export const PRISER = Object.freeze({
  'Skyr naturel': 22, 'Kvark naturel': 14, 'Græsk yoghurt 2%': 30, 'Hytteost': 15, 'Mælk minimælk': 12, 'Kakaomælk': 18,
  'Proteinmælk': 15, 'Cremefraiche 9%': 10, 'Parmesan': 20, 'Ost 30+': 18, 'Smør': 22, 'Æg helt': 30, 'Skinke mager': 12,
  'Hummus': 15, 'Kyllingebryst': 75, 'Kyllingelår u/skind': 35, 'hakket kalkun': 35, 'Hakket oksekød 8%': 45, 'Bøf/oksefilet': 50,
  'Svinekød mørbrad': 55, 'Svinekam': 35, 'Laks fersk': 75, 'torsk frost': 45, 'Tun i vand': 12, 'Makrel i tomat': 10,
  'kidneybønner dåse': 8, 'hakkede tomater dåse': 6, 'Tomatpuré': 6, 'Kokosmælk': 12, 'Salsa': 15, 'Pesto': 20, 'Rugbrød': 20,
  'Franskbrød': 15, 'Tortilla wrap': 18, 'Knækbrød': 15, 'Riskager naturel': 10, 'Havregryn': 12, 'Müsli uden sukker': 25,
  'Ris kogt': 15, 'Pasta kogt': 12, 'Bulgur kogt': 12, 'Couscous kogt': 12, 'Kartofler kogte': 15, 'Rødbede kogte': 12,
  'Banan': 2.5, 'Æble': 3, 'Tomat': 12, 'Agurk': 8, 'Peberfrugt rød': 6, 'Salat iceberg': 10, 'Broccoli': 12, 'Løg': 8,
  'Gulerod': 8, 'Champignon': 12, 'spinat frisk': 15, 'spinat frost': 10, 'blåbær frost': 25, 'hindbær frost': 18,
  'grønne bønner frost': 12, 'edamame frost': 20, 'Ærter frosne': 12, 'Mandler': 25, 'Valnødder': 18, 'Sesamfrø': 10,
  'Honning': 25, 'Syltetøj': 15, 'Soja sauce': 12, 'Olivenolie': 45, 'Rapsolie': 20, 'Hvedemel': 10, 'Hakket svinekød': 30,
  'hamburgerryg': 50, 'svinekamsteaks': 45, 'oksekød i tern': 60, 'rejer frost': 35, 'kikærter dåse': 8, 'Linser kogte': 12,
  'risottoris': 25, 'burgerboller': 15, 'Dressing let': 15, 'Rødkål': 15, 'rosenkål frost': 12, 'grønkål frost': 15,
  'Hvidkål': 12, 'Porre': 6, 'Blomkål': 15, 'Søde kartofler': 25, 'Græskarkerner': 20, 'Appelsin': 3, 'Laks røget': 25,
})

// Vejledende pris for én række fra bygIndkoeb (hele pakninger; basisvarer kun den brugte del). null uden kendt pris.
export function raekkePris(row) {
  const pak = PAKNINGER[row.key], pris = PRISER[row.key]
  if (!pak || pris === undefined) return null
  return row.basis ? row.koebGram / pak.g * pris : row.antal * pris
}
