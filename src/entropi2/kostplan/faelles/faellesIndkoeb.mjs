// Ordre 4099: fælles indkøbsliste for husstanden. Ingen ny regnemodel:
// hvert medlems gram kommer fra "Indkøb fra kostplanen" (sumApprovedShopping), og hele pakninger
// efter afdeling regnes af husstandens bygIndkoeb, som scripts/kostplan/opskrift-uge.mjs også bruger.
import { FOODS } from '../foedevarer/index.mjs'
import { afdelingFor, AFDELINGER } from '../realisme.mjs'
import { PAKNINGER, bygIndkoeb } from '../husstand/indkoeb.mjs'
import { SLOTS } from '../husstand/plan.mjs'

const byId = new Map(FOODS.map(food => [food.id, food]))
const varenavn = item => byId.get(item.foodId)?.name ?? item.names?.[0]
const gramTal = value => {
  const n = typeof value === 'number' ? value : Number(String(value))
  if (!Number.isFinite(n) || n <= 0) throw new TypeError('Ugyldig mængde i indkøbet')
  return n
}

// medlemmer: [{ athleteId, navn, result }] hvor result er sumApprovedShopping-resultatet (complete).
// Returnerer { personer, pakninger, gram }: pakninger er bygIndkoebs rækker med hvem; gram er varer uden kendt pakning.
export function samletIndkoeb(medlemmer) {
  if (!Array.isArray(medlemmer)) throw new TypeError('Medlemmer mangler')
  const personer = [], items = [], ukendte = new Map(), hvem = new Map()
  for (const m of medlemmer) {
    if (!m?.result?.complete || !Array.isArray(m.result.items)) continue
    personer.push({ athleteId: m.athleteId, navn: m.navn, dates: [...m.result.dates] })
    for (const item of m.result.items) {
      const navn = varenavn(item), grams = gramTal(item.grams)
      if (typeof navn !== 'string' || !navn.trim()) throw new TypeError('Vare uden navn')
      hvem.set(navn, [...new Set([...(hvem.get(navn) ?? []), m.navn])])
      if (PAKNINGER[navn]) items.push({ athleteId: m.athleteId, item: { foodId: item.foodId, name: navn, vare: navn, grams } })
      else {
        const row = ukendte.get(navn) ?? { key: navn, tekst: navn, gram: 0, afdeling: afdelingFor(navn) }
        row.gram += grams
        ukendte.set(navn, row)
      }
    }
  }
  // bygIndkoeb læser dage med personer og måltidspladser; alle varer lægges i én dag og første plads pr. person.
  const dag = { personer: {} }
  for (const { athleteId, item } of items) {
    const plan = dag.personer[athleteId] ??= { maaltider: Object.fromEntries(SLOTS.map(slot => [slot, { recipeId: 'kostplan', items: [] }])) }
    plan.maaltider[SLOTS[0]].items.push(item)
  }
  const pakninger = items.length ? bygIndkoeb([dag]).map(({ maaltider, ...row }) => ({ ...row, hvem: hvem.get(row.key) })) : []
  const orden = [...AFDELINGER]
  const gram = [...ukendte.values()].map(row => ({ ...row, hvem: hvem.get(row.key) }))
    .sort((a, b) => orden.indexOf(a.afdeling) - orden.indexOf(b.afdeling) || a.tekst.localeCompare(b.tekst, 'da'))
  return { personer, pakninger, gram }
}

const kortDato = date => `${Number(date.slice(8, 10))}.${Number(date.slice(5, 7))}.`
export const periode = dates => (dates.length > 1 ? `${kortDato(dates[0])} til ${kortDato(dates[dates.length - 1])}` : dates.length ? kortDato(dates[0]) : 'ingen dage')

// Afdelingerne i butikkens rækkefølge; pakninger og gramvarer i samme afdeling står sammen.
export function afdelingsgrupper(liste) {
  const orden = [...AFDELINGER, 'Basisvarer (tjek skabet først)']
  const grupper = new Map()
  for (const row of liste.pakninger) {
    const g = grupper.get(row.afdeling) ?? []
    g.push({ key: 'pk:' + row.key, tekst: `${row.antal} ${row.enhed} ${row.tekst}`, note: `planen bruger ${Math.round(row.behovGram)} g`, hvem: row.hvem })
    grupper.set(row.afdeling, g)
  }
  for (const row of liste.gram) {
    const g = grupper.get(row.afdeling) ?? []
    g.push({ key: 'g:' + row.key, tekst: `${row.tekst}: ${Math.round(row.gram)} g`, note: '', hvem: row.hvem })
    grupper.set(row.afdeling, g)
  }
  return [...grupper.entries()].sort(([a], [b]) => orden.indexOf(a) - orden.indexOf(b)).map(([afdeling, linjer]) => ({ afdeling, linjer }))
}

export function samletIndkoebTekst(liste) {
  const ud = ['Fælles indkøbsliste (hele pakninger, Netto eller Dagli\'Brugsen)']
  for (const p of liste.personer) ud.push(`${p.navn}: ${periode(p.dates)}`)
  for (const { afdeling, linjer } of afdelingsgrupper(liste)) {
    ud.push(afdeling)
    for (const l of linjer) ud.push(`  ${l.tekst}${l.note ? ` (${l.note})` : ''} (${l.hvem.join(', ')})`)
  }
  return ud.join('\n')
}
