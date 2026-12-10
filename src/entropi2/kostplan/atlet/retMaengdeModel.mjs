import { parseInputNumber, roundNutrition } from '../../../athlete/kostNumbers.mjs'

// 1923 (Marc 19. nov.: "gøre en træls gentagelig handling lidt nemmere"): et logget
// fødevaremåltid i dag ("Fødevare · 60 g" eller "Fødevare · 1 stk (150 g)") rettes
// til en ny mængde i samme række. Ren model over kostloggens egen snapshot; ingen læsning.
const GRAM = /^(.+?) · (?:(\d+(?:[.,]\d+)?) g|[^·]*\((\d+(?:[.,]\d+)?) g\))$/

// Kun rækker, kostloggen selv lader rette (editableIds), og som har gram i navnet.
// 1924: planmåltidets rækker (skip) rettes under "Spist", også når coachen har
// navngivet planmåltidet "· N g".
export function loggetIDag(snapshot, skip = () => false) {
  if (!snapshot?.loaded || !Array.isArray(snapshot.logs)) return []
  const ret = new Set(snapshot.editableIds ?? [])
  return snapshot.logs.filter(row => ret.has(row?.id) && !skip(row)).flatMap(row => {
    const m = GRAM.exec(String(row.meal ?? ''))
    const grams = m ? parseInputNumber(m[2] ?? m[3]) : null
    return grams > 0 ? [{ id: row.id, row, name: m[1], grams }] : []
  })
}

// Ny mængde i gram: fødevarens egne tal pr. 100 g, ellers rækkens tal skaleret.
// 3219 (F3185 fund 7): hver makro tages fra fødevarens tal pr. 100 g, når de findes, så de
// afrundede tal i rækken ikke skaleres videre (3 g gemt som 4 kcal giver 120 kcal ved 100 g,
// ikke 133). Mangler makroen både i fødevaren og i rækken, er den ukendt (null), ikke 0;
// ukendt lister dem, og så kan rettelsen ikke gemmes.
const MAKRO = ['kcal', 'protein', 'carb', 'fat']
const navn = value => String(value ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('da')
// 3734 (3705 F4): mængden gemmes i navnet som hele gram, og makroerne regnes på samme tal,
// så 60,6 g står og regnes som 61 g; en mængde der rundes til 0 g gemmes ikke.
export function nyMaengde(snapshot, item, amount) {
  const input = parseInputNumber(amount)
  const grams = input === null ? null : Math.round(input)
  if (!item || !(grams > 0) || !(item.grams > 0)) return null
  const key = navn(item.name)
  const food = (snapshot?.foods ?? []).find(f => f?.name === item.name)
    ?? (snapshot?.foods ?? []).find(f => typeof f?.name === 'string' && navn(f.name) === key)
  const result = { meal: `${item.name} · ${grams} g` }, ukendt = []
  for (const k of MAKRO) {
    const per100 = food ? parseInputNumber(food[k + '100']) : null
    const gemt = parseInputNumber(item.row?.[k])
    const value = per100 !== null ? per100 * (grams / 100) : gemt !== null ? gemt * (grams / item.grams) : null
    const rounded = value === null ? null : roundNutrition(value)
    if (value !== null && rounded === null) return null
    result[k] = rounded
    if (rounded === null) ukendt.push(k)
  }
  return ukendt.length ? { ...result, ukendt } : result
}
