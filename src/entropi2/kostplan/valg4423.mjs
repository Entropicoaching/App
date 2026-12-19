// Ordre 4423 (Marc 18. dec.: "kan vi lave en bedre måde / interfase hvor atleten måske kunne ønske måltider mere
// effektivt og evt selv vælge fx mellem 2 til 3 måltider"): generatoren laver 2 til 3 alternative retter pr. måltid.
// Hvert alternativ rammer måltidets egne kcal og protein (fra dagens plan, altså 4417's fordeling) inden for 5 %, så
// enhver kombination af valg holder dagen. Kun varer fra DANSKE_DAGLIGVARER; realismeprøven og kontrakten køres på
// hvert alternativ. Ønsker bruges først, og "vil ikke have" udelades. Indkøbet laves af de valgte retter.
// Ingen database her; tabellerne står i supabase/migrations/20261218220000_kost_valg_4423.sql.
import { FOODS } from './foedevarer/index.mjs'
import { DANSKE_DAGLIGVARER, tjekMaaltid, afdelingFor, AFDELINGER } from './realisme.mjs'
import { portionSpaend } from './portioner.mjs'
import { maaltidsType, hovedretVarer, snackMaxGram, erHovedmaaltid } from './maaltidsRegler.mjs'
import { supportedPlanSnapshot } from './sqlSnapshot.mjs'

export const MAKS_ALTERNATIVER = 3
export const MIN_ALTERNATIVER = 2
export const MAKS_AFVIGELSE = 0.05
// Reserveretter ud over antal, som holdDagen kan vælge imellem (ordre 4429: 3 var for få, når planens egen dag
// ligger uden for 5 %, og kun retter på den rigtige side af målet må blive).
export const RESERVE = 6
export const MAKS_OENSKE_TEKST = 80
// Ordre 4429: loft pr. atlet; ud over det afvises ønskerne med en kort tekst.
export const MAKS_OENSKE_RETTER = 10
export const MAKS_VIL_IKKE = 15
// Ordre 4429: når et måltid kun har én ret (faerre: true), ser coachen én linje om hvorfor (grund).
export const GRUND_RAMMER = 'Kun én ret: ingen anden ret rammer måltidets kcal og protein inden for 5 %.'
export const GRUND_VIL_IKKE = 'Kun én ret: uden "vil ikke have"-varerne rammer ingen anden ret måltidets kcal og protein inden for 5 %.'
export const GRUND_DAGEN = 'Kun én ret: en ret mere ville flytte dagen mere end 5 % fra målet.'
export const GRUND_PLAN = 'Kun én ret: planens egen dag ligger over 5 % fra målet, og en anden ret ville flytte den længere væk.'
export const GRUND_GENERER = 'Kun én ret: Generérs eget måltid har varer uden for de danske dagligvarer, så der laves ingen andre retter.'

const byName = new Map(FOODS.map(f => [f.name, f]))
const byId = new Map(FOODS.map(f => [f.id, f]))
const norm = s => String(s ?? '').toLocaleLowerCase('da-DK').normalize('NFC').trim()
const navnAf = item => item?.name ?? item?.food?.name ?? byId.get(item?.foodId)?.name ?? null
const idAf = name => 'local:' + encodeURIComponent(name)

// Retter pr. måltidstype, kun med varer fra DANSKE_DAGLIGVARER. Første vare er rettens hovedvare.
export const RETTER_4423 = Object.freeze({
  morgenmad: [
    ['Skyr naturel', 'Havregryn', 'Blåbær'],
    ['Græsk yoghurt 2%', 'Müsli uden sukker', 'Banan'],
    ['Æg helt', 'Rugbrød', 'Skinke mager'],
    ['Kvark naturel', 'Havregryn', 'Jordbær'],
    ['Hytteost', 'Grovbrød', 'Tomat'],
    // Kulhydratrige morgenmåltider med mindre protein (når dagens morgenmad er sådan).
    ['Havregryn', 'Mælk letmælk', 'Banan', 'Honning'],
    ['Franskbrød', 'Ost 30+', 'Syltetøj', 'Appelsin'],
    ['Cornflakes', 'Mælk letmælk', 'Banan'],
    // Ordre 4429: store proteinrige morgenmåltider (høj protein ved få måltider).
    ['Kvark naturel', 'Müsli uden sukker', 'Valnødder', 'Banan'],
    ['Æg helt', 'Grovbrød', 'Skinke mager', 'Ost 30+'],
    ['Æg helt', 'Grovbrød', 'Laks røget', 'Smør'],
  ],
  frokost: [
    ['Kyllingebryst', 'Ris kogt', 'Broccoli'],
    ['Laks røget', 'Rugbrød', 'Æg helt'],
    ['Tun i vand', 'Pasta kogt', 'Tomat', 'Olivenolie'],
    ['Kalkun', 'Tortilla wrap', 'Hummus', 'Peberfrugt rød'],
    ['Skinke mager', 'Rugbrød', 'Hytteost', 'Agurk'],
    // Ordre 4429: frokoster uden kylling og med mere kulhydrat eller fedt, så høje og lave mål får mindst 2 retter.
    ['Æg helt', 'Rugbrød', 'Tomat', 'Smør'],
    ['Couscous kogt', 'Kikærter kogte', 'Peberfrugt rød', 'Olivenolie'],
    ['Makrel i tomat', 'Rugbrød', 'Agurk'],
    ['Tun i vand', 'Salat iceberg', 'Æg helt', 'Dressing let'],
    ['Kartofler kogte', 'Æg helt', 'Rødbede kogte'],
    ['Laks fersk', 'Quinoa kogt', 'Spinat', 'Olivenolie'],
    ['Ris kogt', 'Æg helt', 'Ærter frosne', 'Rapsolie'],
    ['Pasta kogt', 'Pesto', 'Parmesan', 'Tomat'],
    ['Bøf/oksefilet', 'Kartofler kogte', 'Hytteost', 'Gulerod'],
    ['Tortilla wrap', 'Hummus', 'Peberfrugt rød', 'Feta'],
    ['Hakket svinekød', 'Pasta kogt', 'Tomatpuré', 'Hytteost'],
    ['Laks fersk', 'Ris kogt', 'Hytteost', 'Agurk'],
    ['Tortilla wrap', 'Hummus', 'Peberfrugt rød'],
    ['Pasta kogt', 'Tomatpuré', 'Parmesan', 'Olivenolie'],
    ['Hytteost', 'Grovbrød', 'Æg helt', 'Skinke mager'],
    ['Bøf/oksefilet', 'Ris kogt', 'Broccoli', 'Olivenolie'],
  ],
  aftensmad: [
    ['Kyllingebryst', 'Ris kogt', 'Broccoli', 'Olivenolie'],
    ['Hakket oksekød 8%', 'Pasta kogt', 'Tomatpuré', 'Løg'],
    ['Laks fersk', 'Kartofler kogte', 'Grønne bønner'],
    ['Svinekød mørbrad', 'Kartofler kogte', 'Ærter frosne', 'Rapsolie'],
    ['Torsk', 'Ris kogt', 'Gulerod', 'Rapsolie'],
    ['Kyllingelår u/skind', 'Bulgur kogt', 'Spinat'],
    // Tættere retter til store aftensmåltider (4417 lægger op mod en tredjedel af dagen her).
    ['Laks fersk', 'Ris kogt', 'Edamame bønner', 'Soja sauce'],
    ['Hakket oksekød 8%', 'Pasta kogt', 'Tomatpuré', 'Parmesan', 'Olivenolie'],
    ['Kyllingelår u/skind', 'Ris kogt', 'Kokosmælk', 'Peberfrugt rød'],
    ['Svinekam', 'Kartofler kogte', 'Rødkål', 'Smør'],
    ['Hakket svinekød', 'Pasta kogt', 'Tomatpuré', 'Ost 30+'],
    // Ordre 4429: små og fedtrige aftensmåltider (lave kcal eller høj fedt) med lidt eller intet kulhydrat.
    ['Torsk', 'Grønne bønner', 'Smør'],
    ['Hakket oksekød 8%', 'Champignon', 'Løg', 'Olivenolie'],
    ['Kyllingelår u/skind', 'Blomkål', 'Olivenolie'],
    ['Laks fersk', 'Søde kartofler', 'Spinat'],
    ['Kalkun', 'Couscous kogt', 'Peberfrugt rød', 'Olivenolie'],
    ['Rejer', 'Ris kogt', 'Ærter frosne', 'Rapsolie'],
    // Store proteinrige aftensmåltider (høj protein fra 3.200 kcal).
    ['Bøf/oksefilet', 'Ris kogt', 'Hytteost', 'Broccoli'],
    ['Kalkun', 'Pasta kogt', 'Kvark naturel', 'Spinat'],
    ['Hakket oksekød 8%', 'Pasta kogt', 'Pesto', 'Parmesan'],
    ['Kyllingelår u/skind', 'Couscous kogt', 'Kikærter kogte', 'Olivenolie'],
    ['Hakket oksekød 8%', 'Ris kogt', 'Bønner kidney', 'Ost 30+'],
    ['Bøf/oksefilet', 'Ris kogt', 'Broccoli', 'Olivenolie'],
  ],
  snack: [
    ['Skyr naturel', 'Banan'],
    ['Hytteost', 'Knækbrød', 'Æble'],
    ['Græsk yoghurt 2%', 'Mandler', 'Blåbær'],
    ['Proteinmælk', 'Banan'],
    ['Skinke mager', 'Rugbrød'],
    ['Kvark naturel', 'Hindbær', 'Havregryn'],
    // Mellemmåltider med lidt protein og mere fedt (Generér lægger fx æble og mandler ved lave mål).
    ['Mandler', 'Banan'],
    ['Hummus', 'Knækbrød', 'Gulerod'],
    ['Valnødder', 'Pære', 'Græsk yoghurt 2%'],
    ['Græskarkerner', 'Appelsin', 'Riskager naturel'],
    // Ordre 4429: frugt og nødder med næsten intet protein (Generér lægger fx æble 250 g eller mandler 45 g).
    // Pære står først, så hovedvaren ikke er æble, når Generérs egen ret er æble alene (ingen af dem har protein).
    ['Pære', 'Æble'],
    ['Banan', 'Appelsin'],
    ['Pære', 'Valnødder'],
    ['Appelsin', 'Mandler'],
    ['Græskarkerner', 'Valnødder'],
    ['Banan', 'Riskager naturel', 'Honning'],
    ['Valnødder', 'Æble'],
    ['Jordbær', 'Banan'],
    ['Pære'],
    ['Æble'],
    ['Hummus', 'Knækbrød'],
    ['Feta', 'Valnødder', 'Agurk'],
    // Proteinrige mellemmåltider til høje proteinmål (skyr og hytteost er højst 250 g hver).
    ['Kvark naturel', 'Hytteost', 'Blåbær'],
    ['Proteinmælk', 'Skinke mager', 'Rugbrød'],
    ['Skyr naturel', 'Hytteost', 'Müsli uden sukker'],
    ['Hytteost', 'Grovbrød', 'Æg helt', 'Skinke mager'],
    // Ordre 4447: Generérs mellemmåltid med skyr og proteinpulver (meget protein pr. kcal) og små nøddemåltider fik kun
    // én ret; disse retter rammer dem uden proteinpulver.
    ['Kvark naturel', 'Rugbrød'],
    ['Hytteost', 'Kvark naturel', 'Rugbrød'],
    ['Kvark naturel', 'Skyr naturel', 'Knækbrød'],
    ['Valnødder'],
    ['Græskarkerner'],
  ],
})

// Fyldvarer pr. måltidstype: fedt, kulhydrat eller magert protein (KONTROL 4423).
const FYLD = Object.freeze({
  morgenmad: ['Mandler', 'Banan', 'Honning', 'Hytteost', 'Rugbrød', 'Smør'],
  frokost: ['Olivenolie', 'Rugbrød', 'Æg helt', 'Hytteost', 'Mandler', 'Ris kogt', 'Pasta kogt', 'Banan'],
  aftensmad: ['Olivenolie', 'Ris kogt', 'Kartofler kogte', 'Hytteost', 'Mandler', 'Smør'],
  snack: ['Mandler', 'Banan', 'Rugbrød', 'Hytteost', 'Honning', 'Knækbrød'],
})

// Ønsker: { retter: [{ maaltid, varer: [navn] }], tekster: [streng], vilIkke: [varenavn] }.
// retter vælges fra tidligere uger (retterFraUger); tekster er fritekst på højst 80 tegn.
export function tjekOensker(input = {}) {
  const o = input ?? {}
  const loft = loftFejl(o)
  if (loft) throw new TypeError(loft)
  const retter = (o.retter ?? []).map(r => {
    const maaltid = ['morgenmad', 'frokost', 'aftensmad', 'snack'].includes(r?.maaltid) ? r.maaltid : null
    const varer = Array.isArray(r?.varer) ? [...new Set(r.varer)] : []
    // KONTROL 4423: en ugyldig ønskeret (gammel vare, forkert type) springes over i stedet for at stoppe ugen.
    return !maaltid || !varer.length || varer.length > 8 || varer.some(n => typeof n !== 'string' || !DANSKE_DAGLIGVARER[n]) ? null : { maaltid, varer }
  }).filter(Boolean)
  const tekster = (o.tekster ?? []).map(t => {
    if (typeof t !== 'string' || !t.trim() || t.trim().length > MAKS_OENSKE_TEKST) throw new TypeError(`Et ønske skal være kort tekst på højst ${MAKS_OENSKE_TEKST} tegn.`)
    return t.trim()
  })
  // Ukendte varer i "vil ikke have" kan ikke stå i nogen ret og ignoreres (KONTROL 4423: en fejlstavet vare stoppede Generér).
  const vilIkke = [...new Set(o.vilIkke ?? [])].filter(n => typeof n === 'string' && DANSKE_DAGLIGVARER[n])
  return { retter, tekster, vilIkke }
}

// Ordre 4429: loftet pr. atlet. Ønskeretter er retter fra tidligere uger og fritekst tilsammen (som slags 'ret' og
// 'tekst' i kost_oensker_v1). Giver den korte tekst, atleten ser, eller null.
export function loftFejl(input = {}) {
  const o = input ?? {}
  const antal = x => Array.isArray(x) ? x.length : 0
  if (antal(o.retter) + antal(o.tekster) > MAKS_OENSKE_RETTER) return `Du kan højst have ${MAKS_OENSKE_RETTER} ønskeretter. Fjern et ønske først.`
  if (Array.isArray(o.vilIkke) && new Set(o.vilIkke).size > MAKS_VIL_IKKE) return `Du kan højst have ${MAKS_VIL_IKKE} varer under "vil ikke have". Fjern en vare først.`
  return null
}

// Ordre 4447: atletens rækker fra kost_oensker_v1 (nyeste først) som Generérs ønsker, inden for loftet, så Generér
// aldrig stopper af for mange ønsker. Atletens "Send ønske" afvises ved loftet med OENSKE_LOFT (gemOenske).
export const OENSKE_LOFT = `Du kan højst have ${MAKS_OENSKE_RETTER} ønsker. Fjern et ønske først.`
export function oenskerFraRaekker(rows = []) {
  const r = Array.isArray(rows) ? rows.filter(x => x && typeof x === 'object') : []
  const retter = r.filter(x => x.slags === 'ret' && Array.isArray(x.varer)).map(x => ({ maaltid: x.maaltid, varer: x.varer }))
  const tekster = r.filter(x => x.slags === 'tekst' && typeof x.tekst === 'string' && x.tekst.trim() && x.tekst.trim().length <= MAKS_OENSKE_TEKST).map(x => x.tekst.trim())
  const vilIkke = [...new Set(r.filter(x => x.slags === 'vil_ikke' && Array.isArray(x.varer)).flatMap(x => x.varer)
    .filter(n => typeof n === 'string' && DANSKE_DAGLIGVARER[n]))].slice(0, MAKS_VIL_IKKE)
  const plads = Math.max(0, MAKS_OENSKE_RETTER - Math.min(retter.length, MAKS_OENSKE_RETTER))
  return { retter: retter.slice(0, MAKS_OENSKE_RETTER), tekster: tekster.slice(0, plads), vilIkke }
}

// Gramgrænser for en vare i en ret: hovedretsspænd til første protein og kulhydrat i frokost og aftensmad,
// ellers det normale portionsspænd (portioner.mjs) inden for realismeprøvens yderpunkter.
// fri (ordre 4429): uden hovedretsspændet, kun det normale portionsspænd; bruges, når et lille måltid ikke kan ramme
// med hovedretsportioner (fx aftensmad på 250 kcal, hvor Generérs egen ret har 75 g laks).
function graenser(varer, maaltidsnavn, fri = false) {
  const hoved = fri ? [] : hovedretVarer(maaltidsnavn, varer)
  return varer.map((name, i) => {
    const v = DANSKE_DAGLIGVARER[name]
    const s = hoved[i]?.spaend ?? portionSpaend(name) ?? { min: v.minGram, max: v.maxGram }
    const snack = !erHovedmaaltid(maaltidsnavn) && snackMaxGram(name)
    const top = Math.min(v.maxGram, s.max, snack || Infinity, /olie/i.test(name) ? 15 : Infinity)
    const minGrams = Math.max(5, Math.ceil(Math.max(v.minGram, s.min) / 5) * 5)
    return { name, minGrams: Math.min(minGrams, Math.floor(top / 5) * 5), maxGrams: Math.floor(top / 5) * 5 }
  })
}

const makro = (name, grams) => {
  const n = byName.get(name).nutrientsPer100g
  return { kcal: n.energyKcal * grams / 100, protein: n.proteinG * grams / 100, carb: (n.carbohydrateG ?? 0) * grams / 100, fat: (n.fatG ?? 0) * grams / 100 }
}
export const sumMakro = items => items.reduce((s, i) => {
  const m = makro(navnAf(i), i.grams)
  return { kcal: s.kcal + m.kcal, protein: s.protein + m.protein, carb: s.carb + m.carb, fat: s.fat + m.fat }
}, { kcal: 0, protein: 0, carb: 0, fat: 0 })

export const afvigelse = (totals, maal) => ({
  kcal: (totals.kcal - maal.kcal) / maal.kcal,
  // Ordre 4429: et måltid uden protein (fx æble) gav før 0 her, så en ret med protein blev godtaget; nu måles mod 1 g.
  protein: (totals.protein - maal.protein) / Math.max(maal.protein, 1),
})

// Gram i trin på 5 g, så retten rammer måltidets kcal og protein; kulhydrat og fedt er bløde mål.
// Grådig søgning (+5, -5 og flyt 5 g mellem to varer) fra midten af spændene. Giver null, hvis 5 % ikke nås.
export function loesRet(varer, maal, { maaltidsnavn = '', loft = Infinity, fri = false } = {}) {
  if (!varer.every(n => DANSKE_DAGLIGVARER[n] && byName.has(n)) || new Set(varer).size !== varer.length) return null
  const g = graenser(varer, maaltidsnavn, fri)
  if (g.some(x => x.minGrams > x.maxGrams) || g.reduce((s, x) => s + x.minGrams, 0) > loft) return null
  const per = varer.map(n => makro(n, 1))
  const score = grams => {
    const t = grams.reduce((s, x, i) => ({ kcal: s.kcal + per[i].kcal * x, protein: s.protein + per[i].protein * x,
      carb: s.carb + per[i].carb * x, fat: s.fat + per[i].fat * x }), { kcal: 0, protein: 0, carb: 0, fat: 0 })
    const a = afvigelse(t, maal)
    const hard = Math.max(Math.abs(a.kcal), Math.abs(a.protein))
    const blod = (maal.carb > 0 ? Math.abs(t.carb - maal.carb) / Math.max(maal.carb, 20) : 0) + (maal.fat > 0 ? Math.abs(t.fat - maal.fat) / Math.max(maal.fat, 10) : 0)
    return 10 * hard + 0.05 * blod
  }
  const ok = grams => grams.every((x, i) => x >= g[i].minGrams && x <= g[i].maxGrams) && grams.reduce((s, x) => s + x, 0) <= loft
  // Tre starter (mindst, midt, størst inden for loftet); den bedste vinder.
  const klatre = start => {
    let grams = start, bedst = score(grams)
    for (let runde = 0; runde < 2000; runde++) {
      let naeste = null, naesteScore = bedst
      const proev = kand => { if (ok(kand)) { const s = score(kand); if (s < naesteScore - 1e-12) { naeste = kand; naesteScore = s } } }
      for (let i = 0; i < grams.length; i++) for (const d of [5, -5, 25, -25]) proev(grams.map((x, k) => k === i ? x + d : x))
      for (let i = 0; i < grams.length; i++) for (let j = 0; j < grams.length; j++) if (i !== j) proev(grams.map((x, k) => k === i ? x + 5 : k === j ? x - 5 : x))
      if (!naeste) break
      grams = naeste; bedst = naesteScore
    }
    return { grams, bedst }
  }
  const mid = g.map(x => Math.round((x.minGrams + x.maxGrams) / 10) * 5)
  const starter = [g.map(x => x.minGrams), mid, g.map(x => x.maxGrams)].filter(ok)
  const { grams } = starter.map(klatre).sort((a, b) => a.bedst - b.bedst)[0] ?? { grams: g.map(x => x.minGrams) }
  const items = varer.map((name, i) => ({ name, foodId: idAf(name), grams: grams[i] }))
  const totals = sumMakro(items)
  const a = afvigelse(totals, maal)
  if (Math.abs(a.kcal) > MAKS_AFVIGELSE || Math.abs(a.protein) > MAKS_AFVIGELSE) return null
  return { items, totals, afvigelse: a }
}

// Realismeprøven og kontrakten (kostplan_v1_valid_meals i JS) for ét alternativ.
export function tjekAlternativ(alt, { goal = 'vedligehold', intensity = 0.5 } = {}) {
  const realisme = tjekMaaltid({ items: alt.items.map(i => ({ foodId: i.foodId, grams: i.grams })) })
  if (!realisme.ok) return { ok: false, problemer: realisme.problemer }
  try {
    supportedPlanSnapshot({ goal, intensity, meals: [{ name: alt.name, portions: alt.items.map(i => ({ grams: i.grams, food: madSnapshot(i.foodId) })) }] })
  } catch (e) { return { ok: false, problemer: [e.message] } }
  return { ok: true, problemer: [] }
}
const madSnapshot = foodId => {
  const f = byId.get(foodId)
  return Object.fromEntries(Object.entries(f).filter(([k]) => ['id', 'name', 'preparation', 'basisGrams', 'nutrientsPer100g', 'source', 'prioritet', 'prioritetBegrundelse'].includes(k)))
}

// Rettens hovedvare: varen, der giver mest protein. To alternativer har aldrig samme.
export const hovedvare = items => items.map(i => [navnAf(i), makro(navnAf(i), i.grams).protein]).sort((a, b) => b[1] - a[1])[0]?.[0]

// Ord fra fritekst-ønsker, der rammer en vare i retten (fx "laks", "wrap").
const tekstPoint = (varer, tekster) => tekster.reduce((s, t) => s + norm(t).split(/[^a-zæøå0-9%]+/).filter(w => w.length >= 3)
  .filter(w => varer.some(n => norm(n).includes(w))).length, 0)

// 2 til 3 alternativer til ét måltid. maaltid: { name, items: [{ name | foodId | food, grams }] } fra dagens plan.
// Rækkefølge: atletens ønskeretter for måltidstypen, så dagens egen ret, så bibliotekets retter (fritekst-ønsker
// først). En ret med en "vil ikke have"-vare bruges aldrig; to alternativer har aldrig samme hovedvare (mest protein).
// skala ({ kcal, protein }, fx dagens mål delt med dagens plan) flytter de nye retters mål lidt mod dagens mål, så
// kombinationerne ikke alle ligger på samme side af dagen; 5 %-grænsen måles stadig mod måltidet selv.
// reserve: så mange retter ud over antal findes også (holdDagen vælger blandt dem og skærer ned til antal).
// kunVarer (ordre 4444, et Set af varenavne): kun retter, hvor alle varer er med, fx ugens indkøb for ugen fra Claude.
export function lavAlternativer(maaltid, { antal = MAKS_ALTERNATIVER, reserve = 0, oensker = {}, skala = null, goal, intensity, kunVarer = null } = {}) {
  if (!(antal >= MIN_ALTERNATIVER && antal <= MAKS_ALTERNATIVER)) throw new TypeError(`Antal alternativer skal være ${MIN_ALTERNATIVER} til ${MAKS_ALTERNATIVER}.`)
  const o = tjekOensker(oensker)
  const type = maaltidsType(maaltid.name) ?? 'snack'
  const egne = maaltid.items.map(i => ({ name: navnAf(i), grams: i.grams }))
  const maal = sumMakro(egne)
  // Retten må fylde lidt mere end dagens egen ret (andre varer har andre tætheder), men ikke uendeligt.
  const loft = egne.reduce((s, i) => s + i.grams, 0) * 1.25 + 50
  const ikke = new Set(o.vilIkke)
  const klem = x => Math.min(1 + 0.04, Math.max(1 - 0.04, x > 0 ? x : 1))
  const mod = skala ? { ...maal, kcal: maal.kcal * klem(skala.kcal), protein: maal.protein * klem(skala.protein) } : maal
  const kandidater = [
    ...o.retter.filter(r => r.maaltid === type).map(r => ({ varer: r.varer, kilde: 'oenske' })),
    { varer: egne.map(i => i.name), kilde: 'dagens', items: egne },
    ...RETTER_4423[type].map((varer, n) => ({ varer, kilde: 'bibliotek', n }))
      .sort((a, b) => tekstPoint(b.varer, o.tekster) - tekstPoint(a.varer, o.tekster) || a.n - b.n),
  ]
  const ud = [], hoved = new Set(), saet = new Set()
  const proev = k => {
    if (ud.length >= antal + reserve) return
    if (k.varer.some(n => ikke.has(n) || kunVarer && !kunVarer.has(n)) || saet.has([...k.varer].sort().join('|'))) return
    if (!k.varer.length) return
    const loest = k.kilde === 'dagens' && !k.loest && egne.every(i => DANSKE_DAGLIGVARER[i.name])
      ? { items: egne.map(i => ({ name: i.name, foodId: idAf(i.name), grams: i.grams })), totals: maal, afvigelse: { kcal: 0, protein: 0 } }
      : [mod, maal].map(m => loesRet(k.varer, m, { maaltidsnavn: maaltid.name, loft, fri: k.fri }))
        .map(l => l && { ...l, afvigelse: afvigelse(l.totals, maal) })
        .find(l => l && Math.abs(l.afvigelse.kcal) <= MAKS_AFVIGELSE && Math.abs(l.afvigelse.protein) <= MAKS_AFVIGELSE)
    if (!loest || hoved.has(hovedvare(loest.items))) return
    let alt = { name: maaltid.name, kilde: k.kilde, ...loest }
    if (!tjekAlternativ(alt, { goal, intensity }).ok) {
      // KONTROL 4423: Generérs egen ret kan ligge uden for en normal portion (fx tofu 90 g); så løses dens varer igen.
      if (k.kilde !== 'dagens' || k.loest) return
      return proev({ ...k, loest: true, items: null, varer: k.varer.filter(n => DANSKE_DAGLIGVARER[n]) })
    }
    ud.push(alt); hoved.add(hovedvare(alt.items)); saet.add([...k.varer].sort().join('|'))
    return true
  }
  kandidater.forEach(proev)
  // KONTROL 4423 (fra 2.800 kcal og ved 4 måltider kunne retterne ikke ramme måltider med meget fedt eller kulhydrat i
  // forhold til protein): mangler der retter, prøves hver ret igen med én fyldvare, der flytter kcal uden meget protein
  // eller protein uden meget kcal. Første fyldvare, der lader retten ramme, bruges.
  if (ud.length < antal + reserve) for (const k of kandidater.filter(k => k.kilde !== 'dagens')) {
    if (k.varer.length >= 8) continue
    for (const f of FYLD[type]) if (!k.varer.includes(f) && proev({ ...k, varer: [...k.varer, f] })) break
  }
  // Ordre 4429 (ca. 10 % af måltiderne fik kun én ret, 21 % med "vil ikke have" kyllingebryst): små frokoster og
  // aftensmåltider kan ikke ramme med hovedretsportioner (mindst 125 g protein og 200 g kulhydrat), så mangler der
  // stadig retter, prøves bibliotekets retter med det normale portionsspænd, først alene og så med én fyldvare.
  if (ud.length < antal + reserve && erHovedmaaltid(maaltid.name)) for (const k of kandidater.filter(k => k.kilde !== 'dagens')) {
    if (proev({ ...k, fri: true }) || k.varer.length >= 8) continue
    for (const f of FYLD[type]) if (!k.varer.includes(f) && proev({ ...k, fri: true, varer: [...k.varer, f] })) break
  }
  // Et måltid, der ikke kan få 2 retter, beholder dagens egen ret (faerre: true), så Generér aldrig stopper af valget.
  if (!ud.length) throw new TypeError(`${maaltid.name}: ingen ret kan ramme måltidets kcal og protein inden for 5 % uden "vil ikke have"-varerne.`)
  if (ud.length < MIN_ALTERNATIVER) ud[0] = { ...ud[0], faerre: true, grund: o.vilIkke.length ? GRUND_VIL_IKKE : GRUND_RAMMER }
  return ud
}

// Alternativer for en dagtype: én liste pr. måltid.
export const dagMedValg = (meals, opts = {}) => meals.map(m => lavAlternativer(m, opts))

// Atletens valg { 'dagtype|maaltid': alternativ }; intet valg betyder første alternativ.
export const valgNoegle = (dagtype, maaltid) => `${dagtype}|${maaltid}`
export function valgteMaaltider(alternativer, dagtype, valg = {}) {
  return alternativer.map((alts, j) => {
    const nr = valg[valgNoegle(dagtype, j)]
    return alts[Number.isInteger(nr) && nr >= 0 && nr < alts.length ? nr : 0]
  })
}

// Ugen efter valgene: dagtypeFor[i] er dag i's dagtype, alternativerPrDagtype[d][j] måltid j's alternativer.
export function ugeMedValg(dagtypeFor, alternativerPrDagtype, valg = {}) {
  return dagtypeFor.map(d => valgteMaaltider(alternativerPrDagtype[d], d, valg))
}

// Indkøbslisten af de valgte retter (ikke af alle alternativer): gram pr. vare, grupperet efter afdeling.
export function indkoebAfValg(dage) {
  const gram = new Map()
  for (const meals of dage) for (const m of meals) for (const i of m.items) {
    const name = navnAf(i)
    gram.set(name, (gram.get(name) ?? 0) + i.grams)
  }
  return [...gram].map(([name, g]) => ({ name, gram: g, afdeling: afdelingFor(name) }))
    .sort((a, b) => AFDELINGER.indexOf(a.afdeling) - AFDELINGER.indexOf(b.afdeling) || a.name.localeCompare(b.name, 'da'))
}

// Retter fra tidligere uger (versionernes meals) som liste at vælge ønskeretter fra. Kun retter, hvor alle varer
// er appens dagligvarer; samme ret står én gang.
export function retterFraUger(versions) {
  const ud = new Map()
  for (const v of versions ?? []) for (const m of v?.meals ?? []) {
    const type = maaltidsType(m?.name) ?? 'snack'
    const varer = (m?.portions ?? []).map(p => p?.food?.name ?? byId.get(p?.foodId)?.name).filter(Boolean)
    if (!varer.length || varer.length > 8 || varer.some(n => !DANSKE_DAGLIGVARER[n])) continue
    const key = type + '|' + [...varer].sort().join('|')
    if (!ud.has(key)) ud.set(key, { maaltid: type, varer, navn: varer.slice(0, 3).join(', ') })
  }
  return [...ud.values()]
}

// Versionsrækken med de valgte retter i meals (samme form som kostplan_v1_versions.meals), så atletens indkøb
// (approvedShoppingModel.sumApprovedShopping) og Ugen læser de valgte retter. alternativer: rækker fra
// kost_valg_v1_alternativer for versionen; valg: rækker fra kost_valg_v1_valg.
export function versionMedValg(version, alternativer = [], valg = []) {
  if (!alternativer.length) return version
  const meals = version.meals.map((meal, j) => {
    const v = valg.find(x => x.version_id === version.id && x.maaltid_nr === j)
    const alt = alternativer.find(a => a.version_id === version.id && a.maaltid_nr === j && a.alternativ_nr === (v?.alternativ_nr ?? 0))
    return alt?.meal ?? meal
  })
  return { ...version, meals }
}

// Enhver kombination af valg skal holde dagen: ligger den værste kombination (alle måltider højest eller lavest i
// kcal eller protein) mere end 5 % fra dagens mål, fjernes det alternativ, der trækker mest i den retning (aldrig
// første alternativ), til det holder. Et måltid beholder altid mindst sit første alternativ. Til sidst skæres hvert
// måltid ned til antal (reserveretter fra lavAlternativer bruges, når en ret er fjernet).
export function holdDagen(alternativer, maal, antal = MAKS_ALTERNATIVER) {
  const alts = alternativer.map(a => [...a])
  // Ordre 4429: ligger planens egen dag (første alternativer) allerede mere end 5 % fra målet, må et valg ikke flytte
  // dagen længere væk end planen; før blev alle andre retter fjernet, fordi bruddet aldrig kunne lukkes.
  const plan = key => alts.reduce((s, a) => s + a[0].totals[key], 0)
  const graense = (key, ret) => Math.max(MAKS_AFVIGELSE * maal[key], ret * (plan(key) - maal[key]) + 1e-9)
  for (let n = 0; n < 100; n++) {
    let brud = null
    for (const key of ['kcal', 'protein']) for (const ret of [1, -1]) {
      const sum = alts.reduce((s, a) => s + Math.max(...a.map(x => ret * x.totals[key])) * ret, 0)
      if (ret * (sum - maal[key]) > graense(key, ret)) brud = { key, ret }
    }
    if (!brud) break
    // Det alternativ, der ligger længst fra sit eget måltids første alternativ i brudets retning.
    // Ordre 4429: et måltid med flere end 2 retter giver først en ret fra sig; først når intet andet måltid kan,
    // tages en ret fra et måltid med 2, så det ikke ender med kun én.
    let fjern = null, mest = 0
    for (const minLaengde of [MIN_ALTERNATIVER + 1, 2]) {
      alts.forEach((a, j) => a.length >= minLaengde && a.forEach((x, k) => {
        const d = brud.ret * (x.totals[brud.key] - a[0].totals[brud.key])
        if (k > 0 && d > mest) { fjern = [j, k]; mest = d }
      }))
      if (fjern) break
    }
    if (!fjern) break
    alts[fjern[0]].splice(fjern[1], 1)
    const planUde = Math.abs(plan(brud.key) - maal[brud.key]) > MAKS_AFVIGELSE * maal[brud.key]
    if (alts[fjern[0]].length === 1) alts[fjern[0]][0] = { ...alts[fjern[0]][0], faerre: true, grund: planUde ? GRUND_PLAN : GRUND_DAGEN }
  }
  return alts.map(a => a.slice(0, antal))
}

// "Vil ikke have" ud af en dagtype (lav-uge): varen fjernes fra måltidet; står intet tilbage, bruges første ret fra
// biblioteket for måltidstypen uden de varer.
export function udenVilIkke(type, vilIkke = []) {
  const ikke = new Set(vilIkke)
  return type.map(m => {
    const items = m.items.filter(n => !ikke.has(n))
    // Var den fjernede vare en proteinkilde (mindst 10 g pr. 100 g), kan resten ikke bære måltidet; så bruges en ret.
    const protein = m.items.some(n => ikke.has(n) && (byName.get(n)?.nutrientsPer100g.proteinG ?? 0) >= 10)
    if (items.length === m.items.length || items.length && !protein) return { ...m, items }
    const ret = RETTER_4423[maaltidsType(m.name) ?? 'snack'].find(r => !r.some(n => ikke.has(n)))
    if (!ret) throw new TypeError(`${m.name}: ingen ret uden "vil ikke have"-varerne.`)
    return { ...m, items: [...ret] }
  })
}
