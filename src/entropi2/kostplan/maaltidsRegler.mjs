import { hovedretRolle, hovedretSpaend } from './portionSpaend.mjs'

// Ordre 4227 (Marc 15. dec.: "urealtiske måltider"): måltidsreglerne ét sted. Skillens lav-uge (scripts/kostplan) og
// coachens Generér i appen (generator/index.mjs) bruger samme måltidsloft i gram, samme hovedretsspænd og samme
// grænser for mellemmåltider og hovedmåltider. Spændene for den enkelte vare står i portionSpaend.mjs.

// 2378: 450 g pr. måltid er bunden og mellemmåltidets loft.
export const MAX_MAALTID_GRAM = 450
// 4223: et hovedmåltid vejer ca. dets andel af dagen delt med energitætheden: aftensmad ca. 30 % af dagen ved ca.
// 1,3 kcal/g (kød, ris, grønt) giver 0,23 g pr. dags-kcal, så 3.000 kcal giver ca. 690 g; frokost ca. 25 % ved 1,25
// kcal/g giver 0,20; morgenmad ca. 20 % ved 1,1 kcal/g (grød med mælk) giver 0,18. Toppene (800, 700, 600 g) er det,
// en stor spiser kan nå ved ét bord.
const LOFT_PR_KCAL = { aftensmad: 0.23, frokost: 0.20, morgenmad: 0.18 }
const LOFT_TOP = { aftensmad: 800, frokost: 700, morgenmad: 600 }
// 4224 og 4227: et mellemmåltid har højst en fjerdedel af dagens kcal og højst 600 kcal.
export const MELLEMMAALTID_ANDEL = 0.25
export const MELLEMMAALTID_LOFT_KCAL = 600
// 4227 (4224: "ved meget lavt kulhydrat kan et hovedmaaltid blive ca. 130 kcal"): et hovedmåltid har mindst en
// femtedel af dagen.
export const HOVEDMAALTID_ANDEL = 0.20
// 4227 (4223: "hytteost kan stadig blive 300 g som aftensnack"): hytteost, kvark og skyr som mellemmåltid højst 250 g.
export const SNACK_MEJERI_GRAM = 250
const SNACK_MEJERI = /^(?:hytteost|kvark|skyr)/i

// 'morgenmad', 'frokost', 'aftensmad', 'snack' eller null (ukendt navn, fx "Måltid 2"). Navne med klokkeslæt
// ("07:00 Morgenmad") genkendes også.
export function maaltidsType(navn = '') {
  const n = String(navn).toLowerCase()
  if (/snack|mellem|formiddag|eftermiddag/.test(n)) return 'snack'
  if (/aften|middag/.test(n)) return 'aftensmad'
  if (/frokost/.test(n)) return 'frokost'
  if (/morgen/.test(n)) return 'morgenmad'
  return null
}
export const erHovedmaaltid = navn => ['morgenmad', 'frokost', 'aftensmad'].includes(maaltidsType(navn))
export const erSnack = navn => maaltidsType(navn) === 'snack'

// Måltidsloftet i gram efter dagens kcal og måltidstypen. Andelene gælder fem måltider; med færre måltider bærer hvert
// mere (fire måltider til 2.300 kcal regnes som 2.875). Dage på højst 1.800 kcal og mellemmåltider holdes på 450 g.
export function maaltidsLoft(navn, kcal, antal = 5) {
  const type = maaltidsType(navn)
  if (!LOFT_TOP[type] || !(kcal > 1800)) return MAX_MAALTID_GRAM
  const effektiv = kcal * 5 / Math.min(5, Math.max(1, antal))
  return Math.min(LOFT_TOP[type], Math.max(MAX_MAALTID_GRAM, Math.floor(effektiv * LOFT_PR_KCAL[type] / 5) * 5))
}

// Ordre 4396 (Marc 17. dec.: "ja til flere måltider ved store kcal-mål"; 4319 og 4348: 3.300 til 3.800 kcal på 4
// måltider lå op til 12 % under målet): antal måltider efter dagens kcal, så hvert måltid kan holde sig under loftet.
export const anbefaletAntal = kcal => kcal < 2800 ? 4 : kcal <= 3400 ? 5 : 6
// Generér: coachens valg ('3' til '6') vinder, og er det lavere end anbefalet, gives anbefalingen med (anbefal). Uden
// valg vælges det anbefalede antal (4417: ved alle kcal-mål; før kun fra 2.800 kcal).
export function antalTilGenerer(valgt, kcal) {
  const anbefalet = Number(kcal) > 0 ? anbefaletAntal(Number(kcal)) : null
  if (['3', '4', '5', '6'].includes(String(valgt))) {
    return { antal: String(valgt), hold: true, anbefal: anbefalet && Number(valgt) < anbefalet ? anbefalet : null }
  }
  // 4417: også under 2.800 kcal (4 måltider), så de ekstra måltider altid kommer efter kl. 16.
  // 4431: aften: true kun uden coachens valg; så må generatoren lægge kcal efter kl. 16 (generateGramPlan).
  return anbefalet ? { antal: String(anbefalet), hold: true, anbefal: null, aften: true } : { antal: '', hold: false, anbefal: null }
}
export const anbefalTekst = (antal, kcal) => `${antal} måltider anbefales ved ${Math.round(kcal).toLocaleString('da-DK')} kcal`

// Med flere mellemmåltider deles det, hovedmåltiderne ikke skal have (mindst 22 % hver), mellem dem, dog aldrig under
// 15 % af dagen: tre hovedmåltider og tre mellemmåltider giver 15 % hver (450 kcal ved 3.000 kcal).
export const mellemmaaltidLoft = (dagKcal, antalHoved = 0, antalSnacks = 1) => Math.min(MELLEMMAALTID_LOFT_KCAL,
  Math.round(dagKcal * Math.min(MELLEMMAALTID_ANDEL, Math.max(0.15, (1 - (HOVEDMAALTID_ANDEL + 0.02) * antalHoved) / Math.max(1, antalSnacks)))))
// 4417: morgenmad og frokost har deres egne, lavere gulve (DAGMAALTID_ANDEL); navnet er valgfrit.
export const hovedmaaltidMin = (dagKcal, navn) => Math.round(dagKcal * (DAGMAALTID_MIN[maaltidsType(navn)] ?? HOVEDMAALTID_ANDEL))

// Ordre 4417 (Marc 18. dec.: "backloade en del af kcal til om aftenen og ikke så meget om morgenen, [atletens] feedback er
// også der er for mange måltider mellem 7-16"). Højst to måltider før kl. 16 (morgenmad og frokost), morgenmaden den
// mindste. Generatoren sigter på disse andele af dagen for de to dagmåltider, så resten (ca. 60 %) ligger efter kl. 16.
export const DAG_SLUT_KL = 16
export const DAGMAALTID_ANDEL = Object.freeze({ morgenmad: 0.16, frokost: 0.22 })
const DAGMAALTID_MIN = { morgenmad: 0.15, frokost: 0.18 }
// Tidsrum pr. måltid ud fra typen og pladsen i dagen. Et navn med eget klokkeslæt ("Kl. 18:30 · Aftensmad") bruger det
// (tekst null, fordi navnet allerede viser det). Mellemmåltider efter frokost ligger efter kl. 16, før eller efter
// aftensmaden; et mellemmåltid før frokost er formiddag. Ukendte navne giver null.
const EFTERMIDDAG = [[16, 'kl. 16-17'], [17, 'kl. 17-18']]
const AFTEN = [[20, 'kl. 20-21'], [21, 'kl. 21-22'], [22, 'kl. 22']]
export function maaltidsTider(navne = []) {
  const typer = navne.map(maaltidsType)
  const frokost = typer.indexOf('frokost'), aften = typer.indexOf('aftensmad')
  let eftermiddag = 0, efterAften = 0
  return navne.map((navn, i) => {
    const kl = /^\s*(?:kl\.?\s*)?(\d{1,2})[.:](\d{2})/i.exec(String(navn ?? ''))
    if (kl) return { kl: Number(kl[1]) + Number(kl[2]) / 60, tekst: null }
    if (typer[i] === 'morgenmad') return { kl: 7, tekst: 'kl. 7-9' }
    if (typer[i] === 'frokost') return { kl: 12, tekst: 'kl. 12-13' }
    if (typer[i] === 'aftensmad') return { kl: 18, tekst: 'kl. 18-19.30' }
    if (typer[i] !== 'snack') return null
    if (frokost > i) return { kl: 10, tekst: 'kl. 10' }
    const [t, tekst] = aften >= 0 && i > aften ? AFTEN[Math.min(efterAften++, AFTEN.length - 1)] : EFTERMIDDAG[Math.min(eftermiddag++, EFTERMIDDAG.length - 1)]
    return { kl: t, tekst }
  })
}
// Tekst efter et måltidsnavn i coachens visninger: " · kl. 16-17" (tom, når tidsrummet er ukendt eller står i navnet).
export const tidsrumTekst = (meals, i) => { const tekst = maaltidsTider(meals.map(meal => meal.name))[i]?.tekst; return tekst ? ` · ${tekst}` : '' }
export const foerKl16 = navne => maaltidsTider(navne).filter(tid => tid && tid.kl < DAG_SLUT_KL).length
// 4486 (Marc 18. dec. kl. 21:24: "mig og kost skill der bliver enig om hvad der skal laves, men der skal være både en
// kontrol"): aftenreglen målt på én dag, samme tider og grænser som 4417/4431. meals: [{ name, kcal }]. efter er andelen
// af dagens kcal efter kl. 16 (null uden kcal), foer antallet af måltider før kl. 16; ok, når begge holder.
export const AFTEN_ANDEL_MIN = 0.55
export const FOER_KL16_MAX = 2
export function aftenRegel(meals = []) {
  const tider = maaltidsTider(meals.map(meal => meal.name))
  const alt = meals.reduce((sum, meal) => sum + meal.kcal, 0)
  const efter = alt > 0 ? meals.reduce((sum, meal, i) => sum + (tider[i] && tider[i].kl < DAG_SLUT_KL ? 0 : meal.kcal), 0) / alt : null
  const foer = foerKl16(meals.map(meal => meal.name))
  return { efter, foer, ok: efter !== null && efter >= AFTEN_ANDEL_MIN && foer <= FOER_KL16_MAX }
}

// Højeste portion af en vare i et mellemmåltid (null = ingen særlig grænse).
export const snackMaxGram = name => SNACK_MEJERI.test(String(name ?? '')) ? SNACK_MEJERI_GRAM : null

// Ordre 4245 (Marc 15. dec.: "30g havregryn og 250ml mælk ... underlig blanding" og "250g skyr go 200g havgryn
// hvilket er meget svært at få end"; restfund fra 4223, 4224 og 4227: hytteost 300 g, olivenolie op til 20 g).
// Olie og fedtstof højst 15 g pr. måltid; hytteost og kvark højst 250 g i alle måltider (skyr kun i mellemmåltider).
export const OLIE_MAX_GRAM = 15
const OLIE = /^(?:oliven|raps|kokos)olie$|^smør$/i
const MEJERI_ALTID = /^(?:hytteost|kvark)/i
export function maksGramIMaaltid(vare, maaltidsnavn) {
  const name = String(vare ?? '')
  if (OLIE.test(name)) return OLIE_MAX_GRAM
  if (MEJERI_ALTID.test(name)) return SNACK_MEJERI_GRAM
  return erSnack(maaltidsnavn) ? snackMaxGram(name) : null
}

// 4245: parring. Mælk eller plantedrik til grød er 2 til 3 gange grynene (portioner.mjs FORHOLD), og gryn eller müsli
// står aldrig under deres mindste portion ved siden af mælk, skyr eller yoghurt. To fyldige varer (skyr eller yoghurt
// med gryn eller müsli) må tilsammen højst fylde 1,5 af én fuld portion: skyr 300 g er 1, havregryn 100 g er 1, så skyr
// 200 g med havregryn 80 g er grænsen, og skyr 250 g med havregryn 200 g er langt over.
export const FYLDE_MAX = 1.5
const GRYN = { 'Havregryn': { min: 50, top: 100 }, 'Müsli uden sukker': { min: 40, top: 120 }, 'Müsli med sukker': { min: 40, top: 120 } }
const SKE = { 'Skyr naturel': 300, 'Græsk yoghurt 0%': 300, 'Græsk yoghurt 2%': 300, 'Yoghurt naturel': 300, 'Kvark naturel': 300 }
const VAESKE = /^(?:Mælk (?:mini|let|sød)mælk|Havremælk|Sojamælk)$/
// items: [{ name, minGrams, maxGrams }] for ét måltid. Giver nye [{ minGrams, maxGrams }] i samme rækkefølge; uden
// parring er alt uændret. Grænserne går aldrig under en vares egen mindste portion eller over dens højeste.
export function parGraenser(items) {
  const ud = items.map(i => ({ minGrams: i.minGrams, maxGrams: i.maxGrams }))
  const gryn = items.findIndex(i => GRYN[i.name]), maelk = items.findIndex(i => VAESKE.test(i.name))
  const ske = items.map((i, k) => SKE[i.name] ? k : -1).filter(k => k >= 0)
  if (gryn < 0 || maelk < 0 && !ske.length) return ud
  const g = ud[gryn], loft = (x, lav, hoej) => Math.min(hoej, Math.max(lav, x))
  g.minGrams = loft(Math.ceil(GRYN[items[gryn].name].min / 5) * 5, g.minGrams, g.maxGrams)
  if (maelk >= 0) {
    const m = ud[maelk]
    g.minGrams = loft(Math.ceil(m.minGrams / 3 / 5) * 5, g.minGrams, g.maxGrams)
    m.maxGrams = loft(Math.floor(3 * g.maxGrams / 5) * 5, m.minGrams, m.maxGrams)
  }
  if (ske.length) {
    const fyldige = [gryn, ...ske], top = k => GRYN[items[k].name]?.top ?? SKE[items[k].name]
    const fylde = felt => fyldige.reduce((s, k) => s + ud[k][felt] / top(k), 0)
    const over = fylde('maxGrams') - FYLDE_MAX
    const plads = fylde('maxGrams') - fylde('minGrams')
    if (over > 0 && plads > 0) {
      const f = Math.max(0, 1 - over / plads)
      for (const k of fyldige) ud[k].maxGrams = Math.max(ud[k].minGrams, Math.floor((ud[k].minGrams + f * (ud[k].maxGrams - ud[k].minGrams)) / 5) * 5)
    }
  }
  return ud
}

// 4282 (Marc 15. dec.: "250g skyr go 200g havgryn hvilket er meget svært at få end uden noget"; tjek: laks 220 g med
// linser, hytteost 120 g og æg 95 g ved 2.800 kcal): to fyldige baser af samme slags, eller mejeri med en kulhydratbase,
// fylder højst 400 g tilsammen. Kulhydratbaser er gryn, ris, pasta, kartofler, linser og brød; proteinbaser er kød,
// fisk, tofu og æg; mejeri er skyr, yoghurt, kvark og hytteost. Ét stykke kød med én kulhydratbase er en almindelig
// hovedret og følger hovedretsspændet. Et tilbehør får kun den plads, der er tilbage; resten af energien kommer fra
// frugt, nødder og olie eller fra et andet måltid.
export const BASER_MAX_GRAM = 400
const KULHYDRAT_BASE = /^(?:Havregryn|Müsli|Ris kogt|Pasta kogt|Bulgur|Couscous|Quinoa|Kartofler|Søde kartofler|Linser|Kikærter|Rugbrød|Grovbrød|Franskbrød)/
const MEJERI_BASE = /^(?:Skyr|Græsk yoghurt|Yoghurt|Kvark|Hytteost)/
const KOED_BASE = /^(?:Kyllinge|Kalkun|Hakket|Bøf|Svinekød|Svinekam|Laks|Torsk|Tun|Tofu|Æg helt)/
export const basisSlags = name => { const n = String(name ?? '')
  return KULHYDRAT_BASE.test(n) ? 'kulhydrat' : MEJERI_BASE.test(n) ? 'mejeri' : KOED_BASE.test(n) ? 'protein' : null }
// To baser fylder sammen, når de er af samme slags, eller den ene er mejeri og den anden en kulhydratbase.
const fylderSammen = (a, b) => a === b || a === 'mejeri' && b === 'kulhydrat' || a === 'kulhydrat' && b === 'mejeri'
// Et måltid har højst tre fyldige baser (hovedretten og ét tilbehør), så laks med linser ikke også får hytteost og æg.
export const BASER_MAX_ANTAL = 3
// varer: [{ name, maxGrams }] i måltidet. Giver de gram, kandidaten højst må have (Infinity, når den ikke er en base).
export function basePlads(varer, kandidat) {
  const s = basisSlags(kandidat)
  if (!s) return Infinity
  if (varer.filter(v => basisSlags(v.name)).length >= BASER_MAX_ANTAL) return 0
  const med = varer.filter(v => { const t = basisSlags(v.name); return t && fylderSammen(s, t) })
  return med.length ? BASER_MAX_GRAM - med.reduce((sum, v) => sum + v.maxGrams, 0) : Infinity
}

// 4245: efter løsningen holdes mælken inden for 2 til 3 gange grynene. Giver { maelk, lav, hoej } eller null.
export function maelkForhold(items) {
  const gryn = items.find(i => i.name === 'Havregryn'), maelk = items.findIndex(i => VAESKE.test(i.name))
  if (!gryn || maelk < 0 || !(gryn.grams > 0)) return null
  const lav = Math.ceil(2 * gryn.grams / 5) * 5, hoej = Math.floor(3 * gryn.grams / 5) * 5
  const g = items[maelk].grams
  return g >= lav && g <= hoej ? null : { maelk, lav, hoej }
}

// 4350 (KONTROL 4341: banan 210 af 260 g og æble 115 af 165 g i et mellemmåltid med lille hovedret): frugt fylder højst
// 60 % af måltidets gram, når måltidet har en hovedret (hovedretsvare eller fyldig base som skyr, kvark, hytteost og æg).
// Frugt alene eller med nødder er stadig et mellemmåltid. items: [{ name, grams }]. Giver { frugt, rest, hoej } (frugtens
// plads, resten af måltidet og frugtens højeste gram) eller null.
export const FRUGT_ANDEL_MAX = 0.6
const FRUGT = /^(?:Banan|Æble|Pære|Appelsin|Drue|Jordbær|Blåbær|Hindbær|Kirsebær|Mango|Ananas|Vandmelon|Melon|Kiwi|Fersken|Blommer)/
export function frugtAndel(items) {
  if (!items.some(i => i.grams > 0 && (hovedretRolle(i.name) || basisSlags(i.name)))) return null
  const total = items.reduce((s, i) => s + i.grams, 0)
  const frugt = items.findIndex(i => FRUGT.test(i.name) && i.grams > FRUGT_ANDEL_MAX * total + 1e-9)
  if (frugt < 0) return null
  const rest = total - items[frugt].grams
  return { frugt, rest, hoej: Math.floor(rest * FRUGT_ANDEL_MAX / (1 - FRUGT_ANDEL_MAX) / 5 + 1e-9) * 5 }
}

// 4223: i frokost og aftensmad får første protein og første kulhydrat hovedretsspændet (portionSpaend.mjs); frokost er
// ofte rugbrød med pålæg, så proteinet må ned til 90 g. Giver én post pr. navn: { rolle, spaend } eller null.
export function hovedretVarer(maaltidsnavn, navne) {
  const type = maaltidsType(maaltidsnavn), brugt = new Set()
  return navne.map(name => {
    const rolle = type === 'frokost' || type === 'aftensmad' ? hovedretRolle(name) : null
    if (!rolle || brugt.has(rolle)) return null
    brugt.add(rolle)
    const h = hovedretSpaend(name)
    return { rolle, spaend: rolle === 'protein' && type === 'frokost' ? { min: Math.min(h.min, 90), max: h.max } : h }
  })
}

// 4223: fordel måltidets loft efter rolle, ikke jævnt. items: [{ minGrams, maxGrams, rolle, kcal100, protein100, drikke }].
// Alle varer beholder deres mindste portion; pladsen derover deles i forhold til hver vares spænd gange dens vægt:
// hovedproteinet og kulhydratet 3, tætte varer (mindst 250 kcal pr. 100 g) 2, drikke og mejeri 1, frugt, grønt og sovs
// under 80 kcal og 8 g protein pr. 100 g ½. Små varer (højst 50 g: olie, nødder) beholder hele spændet, når der er plads.
// Giver nye maxGrams i samme rækkefølge; overstiger mindsteportionerne loftet, ændres intet.
export function fordelLoft(items, loft) {
  const sumMin = items.reduce((s, i) => s + i.minGrams, 0)
  if (sumMin > loft || items.reduce((s, i) => s + i.maxGrams, 0) <= loft) return items.map(i => i.maxGrams)
  const vaegt = i => i.rolle ? 3 : i.kcal100 >= 250 ? 2 : i.kcal100 < 80 && !i.drikke && i.protein100 < 8 ? 0.5 : 1
  const smaa = i => i.maxGrams <= 50
  const fri = items.reduce((s, i) => s + (smaa(i) ? i.maxGrams : i.minGrams), 0) <= loft
  const max = (i, k) => fri && smaa(i) ? i.maxGrams : Math.max(i.minGrams, Math.floor((i.minGrams + Math.min(1, vaegt(i) * k) * (i.maxGrams - i.minGrams)) / 5) * 5)
  const sum = k => items.reduce((s, i) => s + max(i, k), 0)
  let lav = 0, hoej = 1
  for (let n = 0; n < 40; n++) { const k = (lav + hoej) / 2; if (sum(k) <= loft) lav = k; else hoej = k }
  return items.map(i => max(i, lav))
}
