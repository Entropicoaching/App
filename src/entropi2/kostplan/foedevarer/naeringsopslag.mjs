// 4163 (Marc 13. dec.): "vitaminer og mineraler står som ukendt ... fødevaredata for dette måltid
// er bare en tekst". Her slås hver planlagt fødevare op i Frida 5.5 (naeringsdata.data.mjs) via
// planens eget Frida-snapshot, appens kobling af lokale navne eller Fridas præcise navn. Intet gættes
// ud fra kategori eller makroer; en fødevare uden række nævnes ved navn som den, der mangler data.
import { FRIDA_NAERING } from './naeringsdata.data.mjs'
import { LOKAL_TIL_FRIDA } from './naeringsdataKobling.mjs'

export const KILDE_FRIDA = 'Den Danske Fødevaredatabase, Frida version 5.5, november 2025, DTU Fødevareinstituttet (CC BY 4.0, doi:10.11583/DTU.29500682.v8).'
export const KILDE_NNR = 'Nordic Nutrition Recommendations 2023 (Nordisk Ministerråd, doi:10.6027/nord2023-003), tabel 12 til 15, voksne 25 til 50 år.'

// Daglige referenceværdier for voksne 25 til 50 år, aflæst i NNR 2023 tabel 12 til 15.
// RI = anbefalet indtag, AI = tilstrækkeligt indtag. Zink forudsætter blandet kost (ca. 600 mg fytat).
export const STOFFER = Object.freeze([
  ['vitaminDUg', 'D-vitamin', 'µg', 'RI', 10, 10],
  ['vitaminB12Ug', 'B12-vitamin', 'µg', 'AI', 4, 4],
  ['folateUg', 'Folat', 'µg', 'RI', 330, 330],
  ['vitaminCMg', 'C-vitamin', 'mg', 'RI', 110, 95],
  ['vitaminAUg', 'A-vitamin', 'µg RE', 'RI', 800, 700],
  ['ironMg', 'Jern', 'mg', 'RI', 9, 15],
  ['calciumMg', 'Calcium', 'mg', 'RI', 950, 950],
  ['magnesiumMg', 'Magnesium', 'mg', 'AI', 350, 300],
  ['zincMg', 'Zink', 'mg', 'RI', 12.7, 9.7],
  ['potassiumMg', 'Kalium', 'mg', 'AI', 3500, 3500],
  ['iodineUg', 'Jod', 'µg', 'AI', 150, 150],
  ['seleniumUg', 'Selen', 'µg', 'AI', 90, 75],
].map(([key, label, unit, type, m, f]) => Object.freeze({ key, label, unit, type, m, f })))

export const LAV_PROCENT = 70

const MAKRO = Object.freeze({ energyKcal: 'kcal100', proteinG: 'protein100', carbohydrateG: 'carb100', fatG: 'fat100' })
const fridaNavne = new Map(Object.entries(FRIDA_NAERING).map(([id, row]) => [row.name.trim(), Number(id)]))
const tal = value => typeof value === 'number' && Number.isFinite(value) && value >= 0
const gram = value => {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').trim().replace(',', '.'))
  return Number.isFinite(n) && n > 0 ? n : null
}

// Planens eget snapshot bruges kun, når det beskriver netop denne linje (samme navn, basis 100 g).
const snapshot = food => {
  const n = food?.nutrition
  return n && typeof n === 'object' && n.basisGrams === 100 && typeof n.name === 'string'
    && n.name.trim() === String(food.name ?? '').trim() && n.nutrientsPer100g && typeof n.nutrientsPer100g === 'object' ? n : null
}

// Frida-rækken bag en planlagt fødevare, eller null.
export function fridaRaekke(food) {
  const snap = /^frida55:(\d+)$/.exec(String(snapshot(food)?.id ?? ''))
  const navn = String(food?.name ?? '').trim()
  const kobling = LOKAL_TIL_FRIDA[navn]
  const foodId = snap && FRIDA_NAERING[snap[1]] ? Number(snap[1]) : kobling?.foodId ?? fridaNavne.get(navn) ?? null
  if (foodId === null || !FRIDA_NAERING[foodId]) return null
  return { foodId, navn: FRIDA_NAERING[foodId].name, slags: !snap && kobling ? kobling.slags : 'direkte',
    values: FRIDA_NAERING[foodId].values }
}

// Værdi pr. 100 g. Makroerne er planens egne (samme tal som måltidets kcal-linje); resten Frida.
export function pr100(food, key, raekke = fridaRaekke(food)) {
  if (MAKRO[key] && tal(food?.[MAKRO[key]])) return food[MAKRO[key]]
  const snap = snapshot(food)?.nutrientsPer100g?.[key]
  if (tal(snap) && snap <= 1e12) return snap
  const v = raekke?.values?.[key]
  return tal(v) ? v : null
}

// Summer over portioner. value er summen af de kendte; mangler er navnene uden tal for stoffet.
function summer(foods, keys) {
  const out = Object.fromEntries(keys.map(key => [key, { value: 0, kendte: 0, mangler: [] }]))
  for (const food of foods) {
    const g = gram(food?.grams)
    if (g === null) continue
    const raekke = fridaRaekke(food)
    for (const key of keys) {
      const v = pr100(food, key, raekke)
      if (v === null) { if (!out[key].mangler.includes(food.name)) out[key].mangler.push(String(food.name).trim()) }
      else { out[key].value += v * g / 100; out[key].kendte++ }
    }
  }
  for (const s of Object.values(out)) if (!s.kendte) s.value = null
  return out
}

const TABEL = ['energyKcal', 'proteinG', 'carbohydrateG', 'fatG', 'fibreG', 'saltG']

// Måltidets tabel: en række pr. ingrediens og en sum. Ukendte celler er null.
export function maaltidsTabel(meal) {
  const raekker = (meal?.foods ?? []).map(food => {
    const g = gram(food.grams), raekke = fridaRaekke(food)
    return { id: food.id, navn: String(food.name).trim(), gram: g,
      kilde: raekke ? { foodId: raekke.foodId, navn: raekke.navn, slags: raekke.slags } : null,
      ...Object.fromEntries(TABEL.map(key => {
        const v = pr100(food, key, raekke)
        return [key, v === null || g === null ? null : v * g / 100]
      })) }
  })
  const sum = summer(meal?.foods ?? [], TABEL)
  return { raekker, total: { gram: raekker.reduce((n, r) => n + (r.gram ?? 0), 0),
    ...Object.fromEntries(TABEL.map(key => [key, sum[key].value])) },
  mangler: [...new Set(TABEL.flatMap(key => sum[key].mangler))] }
}

// Vitaminer og mineraler for en mængde fødevarer, delt med antal dage (1 for en dag, 7 for et ugesnit).
// koen: 'm', 'f' eller ukendt. Kendes kønnet ikke, sammenlignes med den laveste af de to værdier.
export function mikroSum(foods, { dage = 1, koen } = {}) {
  const sum = summer(foods, STOFFER.map(s => s.key))
  return STOFFER.map(stof => {
    const s = sum[stof.key]
    const ref = koen === 'm' ? stof.m : koen === 'f' ? stof.f : Math.min(stof.m, stof.f)
    const value = s.value === null ? null : s.value / dage
    const procent = value === null ? null : Math.round(value / ref * 100)
    return { ...stof, value, ref, refKoen: koen === 'm' || koen === 'f' || stof.m === stof.f,
      // En delsum (en fødevare mangler tallet) er "mindst" og markeres ikke som lav.
      procent, mindst: value !== null && s.mangler.length > 0,
      lav: procent !== null && procent < LAV_PROCENT && !s.mangler.length, mangler: s.mangler }
  })
}
