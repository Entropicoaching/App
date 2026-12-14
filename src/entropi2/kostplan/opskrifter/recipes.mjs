import { FOODS } from '../foedevarer/index.mjs'

export const CATEGORIES = Object.freeze([
  'morgenmad', 'frokost', 'aftensmad', 'mellemmaaltid', 'foer-traening', 'efter-traening',
])

const byName = new Map(FOODS.map(food => [food.name, food]))
// 4206 (Marc 14. dec.: "koblet rigtige opskrifter på"): hver opskrift har tid i minutter, antal portioner,
// krydderier (indgår ikke i tallene), om den er vegetarisk, og fremgangsmåden i korte trin, så en
// almindelig person kan lave den. Gram er én portion; coachen skalerer portionen i kostplanen.
function recipe(id, name, category, ingredients, steps, { minutter, portioner = 1, krydderier = [], vegetar }) {
  return Object.freeze({
    id, name, category, minutter, portioner, vegetar, krydderier: Object.freeze(krydderier),
    ingredients: Object.freeze(ingredients.map(([name, grams]) => {
      const food = byName.get(name)
      if (!food) throw new TypeError('Fødevaren findes ikke i kataloget: ' + name)
      return Object.freeze({ foodId: food.id, grams })
    })),
    steps: Object.freeze(steps),
  })
}

// Grams refer to the named catalog food, including cooked grains/potatoes.
// No nutrient values are added here; Frida 5.5-tallene pr. ingrediens slås op i ./opslag.mjs.
export const RECIPES = Object.freeze([
  recipe('skyr-havre-baer', 'Skyr med havre og bær', 'morgenmad', [
    ['Skyr naturel', 250], ['Havregryn', 60], ['Blåbær', 100],
  ], ['Kom skyr i en dyb skål.', 'Drys havregryn over.',
    'Fordel blåbærrene ovenpå. Bruger du frosne bær, så tø dem i køleskabet natten over.'],
  { minutter: 3, krydderier: ['kanel (valgfrit)'], vegetar: true }),
  recipe('koeleskabshavre', 'Køleskabshavre med banan', 'morgenmad', [
    ['Havregryn', 60], ['Mælk minimælk', 150], ['Skyr naturel', 150], ['Banan', 100],
  ], ['Rør havregryn, mælk og skyr sammen i et glas med låg.',
    'Stil glasset i køleskabet natten over, mindst 6 timer.',
    'Skær bananen i skiver om morgenen, og læg dem ovenpå.'],
  { minutter: 5, krydderier: ['kanel', 'vaniljepulver (valgfrit)'], vegetar: true }),
  recipe('aeg-rugbroed', 'Æg på rugbrød med tomat', 'morgenmad', [
    ['Æg helt', 120], ['Rugbrød', 100], ['Tomat', 100],
  ], ['Læg æggene i kogende vand, og kog dem 8 minutter.', 'Køl æggene i koldt vand, pil dem, og skær dem i skiver.',
    'Læg æg og tomatskiver på rugbrødet. Æggemængden er uden skal.'],
  { minutter: 12, krydderier: ['salt', 'peber', 'purløg (valgfrit)'], vegetar: true }),
  recipe('hytteost-grovbroed', 'Grovbrød med hytteost', 'morgenmad', [
    ['Grovbrød', 100], ['Hytteost', 200], ['Agurk', 100],
  ], ['Rist gerne brødet.', 'Fordel hytteosten på brødet.', 'Skær agurken i tynde skiver, og læg dem ovenpå.'],
  { minutter: 4, krydderier: ['peber', 'dild (valgfrit)'], vegetar: true }),

  recipe('tun-rugbroed', 'Rugbrød med tun', 'frokost', [
    ['Rugbrød', 120], ['Tun i vand', 120], ['Agurk', 100], ['Tomat', 100],
  ], ['Lad tunen dryppe af i en si, og vej den afdryppede mængde.', 'Rør tunen let med en gaffel, og smag til med peber og citron.',
    'Fordel tunen på rugbrødet, og læg agurk og tomat i skiver ovenpå.'],
  { minutter: 6, krydderier: ['peber', 'citronsaft'], vegetar: false }),
  recipe('kylling-wrap', 'Wrap med kylling og grønt', 'frokost', [
    ['Tortilla wrap', 80], ['Kyllingebryst', 150], ['Salat iceberg', 50],
    ['Tomat', 100], ['Dressing let', 20],
  ], ['Skær kyllingen i strimler, og krydr med paprika og salt.',
    'Steg strimlerne på en slip-let-pande i 6 til 8 minutter, til de er hvide hele vejen igennem.',
    'Lun wrappen 20 sekunder på panden.', 'Fyld salat, tomat, kylling og dressing i, og rul den stramt sammen.'],
  { minutter: 15, krydderier: ['paprika', 'salt'], vegetar: false }),
  recipe('linse-quinoa', 'Quinoasalat med linser og feta', 'frokost', [
    ['Quinoa kogt', 180], ['Linser kogte', 180], ['Tomat', 100], ['Feta', 40],
  ], ['Skyl quinoaen, og kog den i dobbelt så meget vand i 12 til 15 minutter. Vej den efter kogning.',
    'Brug linser på dåse, og skyl dem, eller kog tørre linser efter posen.', 'Lad quinoa og linser køle af.',
    'Vend dem med tomat i tern og smuldret feta, og smag til med citron.'],
  { minutter: 20, krydderier: ['citronsaft', 'salt', 'peber', 'persille (valgfrit)'], vegetar: true }),
  recipe('hummus-aeg', 'Rugbrød med hummus og æg', 'frokost', [
    ['Rugbrød', 100], ['Hummus', 60], ['Æg helt', 120], ['Peberfrugt rød', 100],
  ], ['Kog æggene 8 minutter, køl dem, og pil dem.', 'Smør hummus på rugbrødet.',
    'Læg æggene i skiver ovenpå, og spis peberfrugt i stave ved siden af.'],
  { minutter: 12, krydderier: ['salt', 'peber', 'paprika (valgfrit)'], vegetar: true }),

  recipe('kylling-ris', 'Kylling med ris og broccoli', 'aftensmad', [
    ['Kyllingebryst', 180], ['Ris kogt', 250], ['Broccoli', 200], ['Olivenolie', 10],
  ], ['Kog risene efter posen. Vej dem efter kogning.', 'Skær broccolien i små buketter, og damp dem 4 til 5 minutter.',
    'Skær kyllingen i tern, og steg den i olien i 8 til 10 minutter, til den er gennemstegt.',
    'Smag til med salt og peber, og servér med ris og broccoli.'],
  { minutter: 25, krydderier: ['salt', 'peber', 'hvidløg (valgfrit)'], vegetar: false }),
  recipe('laks-kartofler', 'Laks med kartofler og bønner', 'aftensmad', [
    ['Laks fersk', 150], ['Kartofler kogte', 300], ['Grønne bønner', 150], ['Rapsolie', 5],
  ], ['Kog kartoflerne møre, cirka 20 minutter. Vej dem efter kogning.',
    'Læg laksen i et ovnfast fad, pensl den med olien, og drys salt og dild over.',
    'Bag laksen ved 200 grader i 12 til 15 minutter.', 'Kog bønnerne 4 minutter, og servér det hele sammen.'],
  { minutter: 30, krydderier: ['salt', 'dild', 'citron'], vegetar: false }),
  recipe('pasta-oksekoed', 'Pasta med oksekød og tomat', 'aftensmad', [
    ['Pasta kogt', 250], ['Hakket oksekød 8%', 150], ['Tomat', 200], ['Løg', 50], ['Olivenolie', 5],
  ], ['Kog pastaen efter posen. Vej den efter kogning.', 'Hak løget, og steg det blødt i olien.',
    'Tilsæt kødet, og steg det, til det ikke er rødt længere.',
    'Kom tomat i tern og krydderier i, og lad det simre 10 minutter. Vend med pastaen.'],
  { minutter: 25, krydderier: ['salt', 'peber', 'oregano', 'hvidløg'], vegetar: false }),
  recipe('tofu-ris', 'Tofu med ris og ærter', 'aftensmad', [
    ['Tofu fast', 250], ['Ris kogt', 250], ['Ærter frosne', 150], ['Soja sauce', 15], ['Rapsolie', 5],
  ], ['Kog risene efter posen. Vej dem efter kogning.', 'Pres væsken ud af tofuen med køkkenrulle, og skær den i tern.',
    'Steg tofuen gylden i olien, cirka 8 minutter.', 'Tilsæt ærterne i 3 minutter, og vend soja og ris i til sidst.'],
  { minutter: 20, krydderier: ['ingefær (valgfrit)', 'chili (valgfrit)'], vegetar: true }),

  recipe('skyr-aeble', 'Skyr med æble og mandler', 'mellemmaaltid', [
    ['Skyr naturel', 200], ['Æble', 150], ['Mandler', 20],
  ], ['Skær æblet i tern.', 'Hak mandlerne groft.', 'Kom skyr i en skål, og fordel æble og mandler ovenpå.'],
  { minutter: 3, krydderier: ['kanel'], vegetar: true }),
  recipe('hytteost-paere', 'Hytteost med pære og valnødder', 'mellemmaaltid', [
    ['Hytteost', 200], ['Pære', 150], ['Valnødder', 15],
  ], ['Skær pæren i tern.', 'Bræk valnødderne i stykker.', 'Kom hytteost i en skål, og fordel pære og valnødder ovenpå.'],
  { minutter: 3, krydderier: ['kanel (valgfrit)'], vegetar: true }),
  recipe('yoghurt-musli', 'Yoghurt med müsli og jordbær', 'mellemmaaltid', [
    ['Græsk yoghurt 2%', 200], ['Müsli uden sukker', 40], ['Jordbær', 100],
  ], ['Skyl jordbærrene, og skær dem i halve.', 'Kom yoghurt i en skål.', 'Drys müsli over, og læg jordbærrene ovenpå.'],
  { minutter: 3, vegetar: true }),
  recipe('knaekbroed-ost', 'Knækbrød med ost og peberfrugt', 'mellemmaaltid', [
    ['Knækbrød', 40], ['Ost 30+', 50], ['Peberfrugt rød', 100],
  ], ['Skær osten i skiver med en osteskærer.', 'Læg osten på knækbrødet.', 'Skær peberfrugten i stave, og spis dem til.'],
  { minutter: 3, vegetar: true }),

  recipe('broed-syltetoej', 'Brød med syltetøj og skyr', 'foer-traening', [
    ['Franskbrød', 80], ['Syltetøj', 25], ['Skyr naturel', 150],
  ], ['Rist gerne brødet.', 'Smør syltetøjet på brødet.', 'Spis skyren ved siden af, gerne 1 til 2 timer før træning.'],
  { minutter: 3, vegetar: true }),
  recipe('banan-skyr', 'Banan med skyr', 'foer-traening', [
    ['Banan', 150], ['Skyr naturel', 200],
  ], ['Skær bananen i skiver.', 'Vend den med skyren, eller spis den ved siden af.'],
  { minutter: 2, krydderier: ['kanel (valgfrit)'], vegetar: true }),
  recipe('cornflakes-maelk', 'Cornflakes med mælk', 'foer-traening', [
    ['Cornflakes', 60], ['Mælk minimælk', 250],
  ], ['Kom cornflakes i en skål.', 'Vej mælken i gram (250 g er cirka 2,5 dl), og hæld den over.'],
  { minutter: 2, vegetar: true }),
  recipe('riskager-honning', 'Riskager med honning og yoghurt', 'foer-traening', [
    ['Riskager naturel', 40], ['Honning', 20], ['Græsk yoghurt 0%', 150],
  ], ['Fordel honningen tyndt på riskagerne.', 'Spis yoghurten ved siden af.'],
  { minutter: 2, vegetar: true }),

  recipe('skyr-banan-havre', 'Skyr med banan og havre', 'efter-traening', [
    ['Skyr naturel', 300], ['Banan', 150], ['Havregryn', 50],
  ], ['Skær bananen i skiver.', 'Vend skyr, banan og havregryn sammen i en skål.'],
  { minutter: 3, krydderier: ['kanel (valgfrit)'], vegetar: true }),
  recipe('kakao-hytteost', 'Kakaomælk og rugbrød med hytteost', 'efter-traening', [
    ['Kakaomælk', 300], ['Rugbrød', 80], ['Hytteost', 150],
  ], ['Fordel hytteosten på rugbrødet, og drys lidt peber over.', 'Vej kakaomælken i gram (300 g er cirka 3 dl), og drik den til.'],
  { minutter: 3, krydderier: ['peber'], vegetar: true }),
  recipe('kylling-pasta', 'Pastasalat med kylling', 'efter-traening', [
    ['Kyllingebryst', 150], ['Pasta kogt', 200], ['Tomat', 150], ['Pesto', 15],
  ], ['Kog pastaen, skyl den kold, og vej den efter kogning.',
    'Steg kyllingen på en slip-let-pande i 8 til 10 minutter, til den er gennemstegt, og skær den i strimler.',
    'Vend pasta, kylling, tomat i tern og pesto sammen. Holder 2 dage i køleskabet.'],
  { minutter: 20, krydderier: ['salt', 'peber'], vegetar: false }),
  recipe('aeg-broed-skyr', 'Æg og grovbrød med skyr', 'efter-traening', [
    ['Æg helt', 120], ['Grovbrød', 100], ['Skyr naturel', 150],
  ], ['Kog æggene 8 minutter, køl dem, og pil dem.', 'Læg æggene i skiver på grovbrødet.', 'Spis skyren ved siden af.'],
  { minutter: 12, krydderier: ['salt', 'peber'], vegetar: true }),
])
