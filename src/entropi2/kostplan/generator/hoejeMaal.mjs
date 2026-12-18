import { graenserFor } from './suggestions.mjs'
import { erMellemmaaltid } from './laveMaal.mjs'
import { mellemmaaltidLoft, basePlads, basisSlags } from '../maaltidsRegler.mjs'
import { portionSpaend } from '../portioner.mjs'

// Ordre 4223 (Marc 15. dec.: "250g skyr go 200g havgryn hvilket er meget svært at få end"): ved høje mål pressede
// Generér de foreslåede varer op til deres højeste portion (fx skyr 300 g plus havregryn 100 g) og endte alligevel i
// "infeasible". Nu får de foreslåede måltider et tilbehør, og er de fulde, kommer der et ekstra måltid. Intet måltid
// kan komme over loftet, fordi summen af varernes højeste portioner holdes under det. Coachens egne varer røres ikke.
export const MAALTID_LOFT_KCAL = 1200
// 4224 (KONTROL 4223: "Mellemmåltid 2" på 907 kcal ved 4.000 kcal): et foreslået mellemmåltid må højst have en
// fjerdedel af dagens kcal og højst 600 kcal; resten kommer i hovedmåltiderne eller i endnu et mellemmåltid.
// 4227: loftet står nu i den fælles regelfil maaltidsRegler.mjs (samme regel for lav-uge og Generér).
export { MELLEMMAALTID_LOFT_KCAL, mellemmaaltidLoft } from '../maaltidsRegler.mjs'
// Målet skal kunne nås med 15 % luft, så ikke alle varer står på deres højeste portion.
const LUFT = 0.85
const MAKS_VARER = 5
const GRAM_LUFT = 0.75
const KEYS = ['kcal', 'protein', 'carb', 'fat']
// Tilbehør pr. manglende makro, i denne rækkefølge (redaktionelt valg, som TILFOEJ i portioner.mjs).
const TILBEHOER = Object.freeze({ fat: ['Mandler', 'Valnødder', 'Olivenolie'], carb: ['Banan', 'Rugbrød', 'Æble'],
  protein: ['Hytteost', 'Æg helt', 'Skyr naturel'], kcal: ['Rugbrød', 'Banan', 'Mandler'] })

// 4304 (KONTROL 4298: 3.800 kcal, 30 % protein, 4 måltider lå 13 % under i kcal og 17 % i protein): holdes det valgte
// antal, kommer der intet ekstra måltid; så går tilbehøret til tætte varer i en almindelig portion (én skefuld
// proteinpulver i morgenmaden eller mellemmåltidet, skinke eller æggehvider ved frokosten, honning i grøden), og et måltid
// må have seks varer. Grænserne står her, fordi katalogets redaktionelle 5 til 300 g ikke er en portion.
const TILBEHOER_HOLD = Object.freeze({ protein: ['Proteinpulver whey', 'Hytteost', 'Æggehvide', 'Æg helt', 'Skinke mager', 'Skyr naturel'],
  carb: ['Rugbrød', 'Honning', 'Havregryn', 'Riskager naturel', 'Knækbrød', 'Banan'], fat: ['Olivenolie', 'Mandler', 'Valnødder', 'Græskarkerner', 'Peanutbutter'],
  kcal: ['Olivenolie', 'Rugbrød', 'Mandler', 'Honning'] })
const HOLD_GRAENSER = Object.freeze({ 'Proteinpulver whey': { minGrams: 20, maxGrams: 40 }, 'Æggehvide': { minGrams: 100, maxGrams: 200 },
  'Honning': { minGrams: 10, maxGrams: 30 }, 'Riskager naturel': { minGrams: 15, maxGrams: 45 }, 'Peanutbutter': { minGrams: 15, maxGrams: 30 } })
// Proteinpulver og honning hører til grød, skyr og shake; skinke er pålæg til morgenbrødet, riskager og knækbrød ikke til aftensmad; olie er
// til madlavning i frokost og aftensmad. 4311: honning kun i mellemmåltidet (morgenmaden har skinke eller whey), nødder
// kun i hovedmåltiderne, så mellemmåltidets plads går til skyr, brød og honning (kulhydrat), ikke til 50 g mandler.
const PASSER = Object.freeze({ 'Proteinpulver whey': /^(?:morgen|mellem)/i, 'Honning': /^mellem/i, 'Havregryn': /^(?:morgen|mellem)/i, 'Æggehvide': /^(?:frokost|aften)/i,
  'Skinke mager': /^morgen/i, 'Banan': /^(?:morgen|mellem)/i, 'Riskager naturel': /^(?:morgen|frokost|mellem)/i, 'Knækbrød': /^(?:morgen|frokost|mellem)/i,
  'Olivenolie': /^(?:frokost|aften)/i, 'Mandler': /^(?:morgen|frokost|aften)/i, 'Valnødder': /^(?:morgen|frokost|aften)/i, 'Græskarkerner': /^(?:morgen|frokost|aften)/i, 'Peanutbutter': /^(?:morgen|frokost|aften)/i })
// Højst én slags brød pr. måltid på den tætte vej (ikke rugbrød, knækbrød og riskager i samme morgenmad).
const BROED = /^(?:Rugbrød|Grovbrød|Franskbrød|Knækbrød|Riskager naturel)$/
// Nødder og kerner højst 75 g tilsammen i ét måltid (KONTROL 4298: 50 g mandler og 20 g valnødder er grænsen for en portion).
// 4319 (KONTROL 4311: 75 g nødder med whey og rugbrød til morgenmad): højst snackgrænsen fra portioner.mjs (højeste
// portion mandler, 50 g) tilsammen i ét måltid, også til morgenmad og på begge veje.
export const NOEDDER = /^(?:Mandler|Valnødder|Græskarkerner|Peanutbutter|Cashewnødder|Hasselnødder|Pistacienødder|Peanuts|Mandelsmør|Solsikkekerner)$/
export const NOEDDER_MAX_GRAM = portionSpaend('Mandler')?.max ?? 50
const MAKS_VARER_HOLD = 6
// 4308 (Marc 15. dec.: "urealtiske måltider ... en meget underlig blanding"; KONTROL 4304: frokost med både æg og
// æggehvide, morgenmad med whey og honning, aftensmad med linser 350 g): æg og æggehvide aldrig i samme måltid,
// honning ikke sammen med proteinpulver og kun til havregryn, skyr eller brød, bælgfrugter højst 250 g pr. måltid.
const AEG = /^(?:Æg helt|Æggehvide)$/
const HONNING_TIL = /^(?:Havregryn|Skyr|Rugbrød|Grovbrød|Franskbrød|Knækbrød|Riskager)/
export const BAELG = /linser|kikærter|kidney|^(?:Bønner|Hvide bønner|Sorte bønner|Edamame)/i
export const BAELG_MAX_GRAM = 250
// 4311 (KONTROL 4308: 3.800 kcal, 4 måltider gav morgenmad med skyr, havregryn, honning og skinke 120 g): pålæg (kød
// og fisk) aldrig i et sødt måltid, dvs. med honning, syltetøj eller anden sød topping, eller skyr, kvark og yoghurt
// med müsli eller frugt (havregryn er ikke sødt). Proteinet kommer så fra skyr, kvark, hytteost, æg eller whey.
const PAALAEG = /^(?:Skinke|Bacon|Leverpostej|Medisterpølse|Pølse|Kalkun|Kylling|Hakket|Bøf|Okse|Svin|Nakkefilet|Lammekød|Kebabkød|Laks|Tun |Torsk|Tilapia|Rødspætte|Hellefisk|Makrel|Sild|Sardiner|Rejer|Blæksprutte)/
const SOED = /^(?:Honning|Syltetøj|Ahornsirup|Sukker|Nøddecreme|Skyr vanilje|Müsli med sukker)/
const SKAAL = /^(?:Skyr|Kvark|Græsk yoghurt|Yoghurt|A38)/
const SKAAL_MIN_GRAM = 150
const TOPPING = /^(?:Müsli|Cornflakes|Banan|Æble|Pære|Appelsin|Drue|Jordbær|Blåbær|Hindbær|Kirsebær|Mango|Ananas|Kiwi|Fersken|Blommer)/
const soedtMaaltid = navne => navne.some(n => SOED.test(n)) || navne.some(n => SKAAL.test(n)) && navne.some(n => TOPPING.test(n))
// 4319 (Marc 15. dec.: "en meget underlig blanding"; KONTROL 4311: laks med banan og hytteost, kylling med banan,
// riskager oven på ris, rugbrød med whey og 75 g nødder til morgenmad): fisk og kød aldrig med sød frugt, højst én
// stivelseskilde pr. måltid (ris og riskager tæller begge; bælgfrugter er ikke stivelse her), og ikke rugbrød, whey og
// nødder i samme måltid. Reglerne gælder, når coachen har valgt antallet af måltider (hold, editorens Generér); den gamle
// vej uden valgt antal er som før.
const FRUGT = /^(?:Banan|Æble|Pære|Appelsin|Drue|Jordbær|Blåbær|Hindbær|Kirsebær|Mango|Ananas|Vandmelon|Melon|Kiwi|Fersken|Blommer)/
export const STIVELSE = /^(?:Ris|Fuldkornsris|Brune ris|Pasta|Fuldkornspasta|Quinoa|Bulgur|Couscous|Boghvede|Kartofler|Søde kartofler|Kartoffelmos|Havregryn|Havregrød|Müsli|Cornflakes|Rugbrød|Franskbrød|Grovbrød|Knækbrød|Tortilla|Riskager)/
const kaedeMedFrugt = (name, navne) => PAALAEG.test(name) ? navne.some(n => FRUGT.test(n)) : FRUGT.test(name) && navne.some(n => PAALAEG.test(n))
const tungMorgen = navne => navne.includes('Rugbrød') && navne.includes('Proteinpulver whey') && navne.some(n => NOEDDER.test(n))
export function underligBlanding(name, navne, hold = false) {
  if (hold && kaedeMedFrugt(name, navne)) return true
  if (hold && STIVELSE.test(name) && navne.some(n => n !== name && STIVELSE.test(n))) return true
  if (hold && !navne.includes(name) && tungMorgen([...navne, name])) return true
  if (PAALAEG.test(name) ? soedtMaaltid(navne) : navne.some(n => PAALAEG.test(n)) && soedtMaaltid([...navne, name])) return true
  if (AEG.test(name) && navne.some(n => n !== name && AEG.test(n))) return true
  if (name === 'Honning') return navne.includes('Proteinpulver whey') || !navne.some(n => HONNING_TIL.test(n))
  return name === 'Proteinpulver whey' && navne.includes('Honning')
}
// Grønt og frugt under 100 kcal pr. 100 g fylder måltidets gramloft; når målet ellers ikke kan nås, står de på deres
// mindste portion, så pladsen går til tættere varer.
const letVare = row => row.macros[0] < 100 && row.macros[1] < 8

const kcalMax = row => row.macros[0] * row.maxGrams / 100
const loft = mine => mine.reduce((sum, row) => sum + kcalMax(row), 0)

// Ved høje mål står de foreslåede grundvarer højst tre fjerdedele inde i spændet (skyr 150 til 300 g giver
// højst 260 g, havregryn 50 til 100 g højst 85 g); resten af energien kommer fra tilbehør og ekstra måltider.
const daemp = row => { row.maxGrams = Math.max(row.minGrams, Math.round((row.minGrams + 0.75 * (row.maxGrams - row.minGrams)) / 5) * 5) }

// Skruer de højeste portioner ned i samme forhold, til måltidet højst kan nå loftet.
function holdLoft(rows, mealIndex, maks) {
  const mine = rows.filter(row => row.mealIndex === mealIndex)
  const f = maks / loft(mine)
  if (f < 1) for (const row of mine) row.maxGrams = Math.max(row.minGrams, Math.floor(row.maxGrams * f / 5) * 5)
}

// 4224: foreslåede mellemmåltider kan højst nå deres loft (bruges også, mens laveMaal.mjs prøver ændringer).
// 4227: snackLoft() giver loftet efter antal hoved- og mellemmåltider (maaltidsRegler.mjs).
export function holdMellemmaaltidLoft({ rows, foreslaaet, target, navn, snackLoft = () => mellemmaaltidLoft(target.kcal) }) {
  for (const mi of foreslaaet) if (erMellemmaaltid(navn(mi))) holdLoft(rows, mi, snackLoft())
}

// rows: generatorens rækker (ændres). foreslaaet: indeks på måltider, hvor generatoren selv valgte varerne.
// lavRaekke({ foodId, minGrams, maxGrams }, mealIndex) bygger en række; nytMaaltid() lægger et ekstra måltid med
// forslag til og giver dets indeks, eller null når der ikke er plads. navn(mealIndex) giver måltidets navn.
// 4227: regler() lægger måltidsreglerne (maaltidsRegler.mjs) på igen, før det måles, om dagen kan nås.
export function udvidVedHoejeMaal({ rows, foreslaaet, target, foods, lavRaekke, nytMaaltid, maxItems, navn = () => '', regler = () => {}, gramLoft = () => Infinity,
  snackLoft = () => mellemmaaltidLoft(target.kcal), parBegraenset = () => false, baserLoft = true, hold = false, antal = 0, taet = false, parMaaltider = () => [] }) {
  // 4245: en dag med kun coachens egne måltider får et ekstra måltid, når parringen (fx skyr og havregryn højst 1,5
  // portion) har skåret en vare ned og dagen derfor ikke kan nås; coachens måltider og varer ændres ikke.
  if (!foreslaaet.size && !parBegraenset() && !(hold && parMaaltider().length)) return
  const byName = new Map(foods.map(food => [food.name, food]))
  // 4298: holdes det valgte antal måltider (hold), kommer der ingen ekstra måltider; så dæmpes grundvarerne ikke, og et
  // hovedmåltid må nå en fjerdedel over dagens gennemsnit pr. måltid. Vareloftet (4261) og gramloftet gælder stadig.
  // 4304: på den tætte vej må et hovedmåltid nå 40 % over snittet (3.800 kcal i fire måltider: 1.330 kcal); gramloftet
  // gælder stadig.
  const hovedLoft = hold && antal ? Math.max(MAALTID_LOFT_KCAL, Math.round(target.kcal / antal * (hold && taet ? 1.4 : 1.25))) : MAALTID_LOFT_KCAL
  const loftFor = mi => erMellemmaaltid(navn(mi)) ? snackLoft() : hovedLoft
  // 4224: mellemmåltidets loft gælder altid, også når dagen kan nås uden tilbehør.
  holdMellemmaaltidLoft({ rows, foreslaaet, target, navn, snackLoft })
  // 4304: tætte varer og frigjort plads bruges kun, når index.mjs beder om det (antallet holdes, og planen ramte ikke).
  const taetVej = hold && taet
  // 4341 (Marc 15. dec.: "250g skyr go 200g havgryn hvilket er meget svært at få end uden noget"): holdes det valgte
  // antal, og har parringen skåret coachens eget måltid ned (skyr og havregryn højst 1,5 portion), må det måltid også få
  // tilbehør (frugt, nødder, whey), så mængden fordeles på flere varer i stedet for at dagen ligger under målet.
  // Coachens egne varer og grænser ændres ikke.
  const udvidbare = () => [...foreslaaet, ...(hold ? parMaaltider().filter(mi => !foreslaaet.has(mi)) : [])]
  // 4348 (4341 KONTROL: 3 måltider ved 1.800 til 3.800 kcal lå op til 24 % under i protein): på den tætte vej fik alle
  // tre måltider mindst 10 g mandler og 5 g olie som kcal-tilbehør, også når fedtet allerede kunne nås; så måtte løseren
  // holde kcal og protein nede for at ramme fedtet. Fede varer (mindst 20 g fedt pr. 100 g) lægges kun til, når fedtet
  // mangler, så pladsen i gramloftet går til protein og kulhydrat.
  const fedtNok = () => rows.reduce((sum, row) => sum + row.macros[3] * row.maxGrams / 100, 0) * LUFT >= target.fat
  const tilfoej = (key, taet = taetVej) => {
    const maaltider = udvidbare().map(mi => ({ mi, mine: rows.filter(row => row.mealIndex === mi) }))
      .filter(({ mine }) => mine.length < (taet ? MAKS_VARER_HOLD : MAKS_VARER)).sort((a, b) => loft(a.mine) - loft(b.mine))
    for (const { mi, mine } of maaltider) for (const name of taet ? TILBEHOER_HOLD[key] : TILBEHOER[key]) {
      const food = byName.get(name)
      if (!food || mine.some(row => row.foodId === food.id)) continue
      if (taet && key !== 'fat' && food.nutrientsPer100g.fatG >= 20 && fedtNok()) continue
      if (underligBlanding(name, mine.map(row => row.food.name), hold)) continue
      if ((taet || hold && name === 'Olivenolie') && PASSER[name] && !PASSER[name].test(navn(mi))) continue
      if (taet && BROED.test(name) && mine.some(row => BROED.test(row.food.name))) continue
      const g = taet && HOLD_GRAENSER[name] ? HOLD_GRAENSER[name] : graenserFor(food)
      const noedder = (taet || hold) && NOEDDER.test(name) ? NOEDDER_MAX_GRAM - mine.reduce((sum, row) => sum + (NOEDDER.test(row.food.name) ? row.maxGrams : 0), 0) : Infinity
      // 4227: tilbehøret skal kunne være i måltidets gramloft med luft, ellers presser mindsteportionerne alle varer ned.
      if (mine.reduce((sum, row) => sum + row.minGrams, 0) + g.minGrams > GRAM_LUFT * gramLoft(mi)) continue
      // 4282: en base som tilbehør får kun pladsen op til 400 g fyldige baser i måltidet (maaltidsRegler.mjs).
      const maxGrams = Math.min(g.maxGrams, Math.floor((loftFor(mi) - loft(mine)) / food.nutrientsPer100g.energyKcal * 100 / 5) * 5,
        baserLoft ? Math.floor(basePlads(mine.map(row => ({ name: row.food.name, maxGrams: row.maxGrams })), name) / 5) * 5 : Infinity,
        Math.floor(noedder / 5) * 5)
      if (maxGrams < g.minGrams) continue
      rows.push(lavRaekke({ foodId: food.id, minGrams: g.minGrams, maxGrams }, mi))
      if (baserLoft && basisSlags(name)) rows[rows.length - 1].baseLoft = maxGrams
      // 4341 (KONTROL: græsk yoghurt 190 g faldt til 100 g, da coachens morgenmad fik mandler og banan): skyr og yoghurt
      // i coachens måltid står mindst på 150 g, når tilbehøret kommer til, så tilbehøret lægges oven i en rigtig skål.
      if (!foreslaaet.has(mi)) for (const row of mine) if (SKAAL.test(row.food.name) && row.maxGrams >= SKAAL_MIN_GRAM) row.minGrams = Math.max(row.minGrams, SKAAL_MIN_GRAM)
      return true
    }
    return false
  }
  const mangler = (alle = false) => {
    regler()
    const max = Object.fromEntries(KEYS.map((key, k) => [key, rows.reduce((sum, row) => sum + row.macros[k] * row.maxGrams / 100, 0)]))
    // 4298: holdes antallet, får den makro, der mangler mest, tilbehøret først (ellers fyldte nødder pladsen før protein).
    const raekke = hold ? ['protein', 'carb', 'fat', 'kcal'].sort((a, b) => max[a] / target[a] - max[b] / target[b]) : ['fat', 'carb', 'protein', 'kcal']
    return alle ? raekke.filter(key => max[key] * LUFT < target[key]) : raekke.find(key => max[key] * LUFT < target[key])
  }
  // Kan dagen nås med luft, er alt som før 4223 (de foreslåede grænser fra graenserFor).
  if (!mangler()) return
  if (!hold) for (const row of rows) if (foreslaaet.has(row.mealIndex)) daemp(row)
  // 4304: holdes antallet ved høje mål, får grønt og frugt i hovedmåltiderne deres mindste portion, så tættere varer
  // fylder pladsen.
  if (taetVej) for (const row of rows) if (foreslaaet.has(row.mealIndex) && !erMellemmaaltid(navn(row.mealIndex)) && letVare(row) && row.maxGrams > row.minGrams) {
    row.maxGrams = row.minGrams; delete row.reglerMax
  }
  for (const mi of foreslaaet) holdLoft(rows, mi, loftFor(mi))
  for (let runde = 0; runde < 40 && rows.length < maxItems; runde++) {
    const key = mangler()
    if (!key) return
    if (tilfoej(key)) continue
    // 4304: på den tætte vej prøves de andre manglende makroer (og til sidst kcal), før der gives op.
    if (taetVej && [...mangler(true), 'kcal'].some(k => k !== key && tilfoej(k))) continue
    const foer = rows.length, mi = nytMaaltid()
    if (mi === null) return
    foreslaaet.add(mi)
    for (const row of rows.slice(foer)) daemp(row)
    holdLoft(rows, mi, loftFor(mi))
  }
}

// 4227 (4224: "ved meget lavt kulhydrat kan et hovedmaaltid blive ca. 130 kcal"): et foreslået hovedmåltid, hvis
// højeste portioner ikke giver mindst minKcal med luft, får tilbehør (brød, frugt, nødder), så længe der er plads i
// gramloftet. Coachens egne måltider røres ikke. erHoved(navn) og gramLoft(mealIndex) kommer fra maaltidsRegler.mjs.
const FYLD = ['Rugbrød', 'Banan', 'Mandler', 'Olivenolie']
// 4245: ved lavt kulhydrat (under en fjerdedel af dagens kcal) kommer fedtet først; olien er højst 15 g pr. måltid, så
// rugbrød fyldte ellers hovedmåltidet og skubbede dagen over kulhydratmålet.
const FYLD_LAVT_KULHYDRAT = ['Mandler', 'Valnødder', 'Olivenolie', 'Rugbrød', 'Banan']
export function fyldHovedmaaltider({ rows, foreslaaet, foods, lavRaekke, navn, erHoved, minKcal, gramLoft, maxItems, regler = () => {}, target = null, baserLoft = true, hold = false }) {
  const byName = new Map(foods.map(food => [food.name, food]))
  const fyld = target && target.carb * 4 < 0.25 * target.kcal ? FYLD_LAVT_KULHYDRAT : FYLD
  for (const mi of foreslaaet) {
    if (!erHoved(navn(mi))) continue
    for (let n = 0; n < 3 && rows.length < maxItems; n++) {
      regler()
      const mine = rows.filter(row => row.mealIndex === mi)
      if (loft(mine) * LUFT >= (typeof minKcal === 'function' ? minKcal(mi) : minKcal) || mine.length >= MAKS_VARER) break
      const food = fyld.map(name => byName.get(name)).find(food => food && !mine.some(row => row.foodId === food.id)
        && !underligBlanding(food.name, mine.map(row => row.food.name), hold)
        && !(hold && NOEDDER.test(food.name) && mine.some(row => NOEDDER.test(row.food.name)))
        && (!baserLoft || basePlads(mine.map(row => ({ name: row.food.name, maxGrams: row.maxGrams })), food.name) >= graenserFor(food).maxGrams)
        && mine.reduce((sum, row) => sum + row.minGrams, 0) + graenserFor(food).minGrams <= GRAM_LUFT * gramLoft(mi))
      if (!food) break
      rows.push(lavRaekke({ foodId: food.id, ...graenserFor(food) }, mi))
      if (baserLoft && basisSlags(food.name)) rows[rows.length - 1].baseLoft = graenserFor(food).maxGrams
    }
  }
}
