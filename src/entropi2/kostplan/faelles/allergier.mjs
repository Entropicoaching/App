// ORDRE 4398: allergener og norm i egen lille fil, så coachens forside (husstandTekst i praefKlient) ikke henter
// fødevarerne, priserne og husstandens opskrifter med. praeferencer.mjs eksporterer dem videre som før.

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
export const norm = s => String(s ?? '').toLowerCase().normalize('NFC').trim()
