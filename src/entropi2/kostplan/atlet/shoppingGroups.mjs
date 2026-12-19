import { preparationSuffix, shoppingNumber } from './approvedShoppingModel.mjs'

// 3954: indkøbslisten vises som skillens liste: tørvægt for kogte varer og afdelinger i butikkens rækkefølge.
// Faktorerne er skillens (opskrift-uge.mjs, PAKNINGER): kogt gram divideret med faktoren giver tørre gram.
// Kartofler kogte er kun en pakkefaktor i skillen (x1,1 til skræl), så de vises uændret.
const TOER = [
  [/\bris\b/, 2.8, 'Ris'], [/\bpasta\b/, 2.4, 'Pasta'], [/\bbulgur\b/, 2.7, 'Bulgur'], [/\bcouscous\b/, 2.3, 'Couscous'],
]
const KOGT = /\b(kogt|kogte)\b/

export const AFDELINGER = ['Frugt og grønt', 'Brød', 'Mejeri', 'Kød og fisk', 'Køl', 'Frost', 'Kolonial', 'Øvrige']

// Rækkefølgen er vigtig: første træf vinder, så "kokosmælk" rammer Kolonial før "mælk" rammer Mejeri.
const REGLER = [
  ['Frost', /frost|frosne/], ['Kolonial', /kokosmælk|dåse|tomatpuré|soja|honning|olie|sesam|nødder|mandler|kerner|havregryn|müsli|musli|\bris\b|pasta|bulgur|couscous|quinoa|linser|kikærter|bønner|hvedemel|marmelade|syltetøj|salsa|pesto|riskager|cornflakes/],
  ['Brød', /brød|wrap|tortilla|knækbrød|burgerbolle/], ['Kød og fisk', /kylling|oksekød|svin|kalkun|laks|torsk|rejer|bøf|filet|kød|fisk|tun\b|makrel/],
  ['Køl', /hummus|pålæg|skinke|tofu/], ['Mejeri', /skyr|kvark|yoghurt|hytteost|mælk|\bost\b|parmesan|creme|smør|(?<![a-zæøå])æg(?![a-zæøå])|\bæg\b/],
  ['Frugt og grønt', /banan|æble|appelsin|pære|bær|tomat|agurk|peber|salat|broccoli|løg|gulerod|kartof|spinat|champignon|kål|porre|rødbede|frugt|grønt/],
]
export const afdelingFor = name => {
  const n = String(name).toLowerCase()
  return REGLER.find(([, re]) => re.test(n))?.[0] ?? 'Øvrige'
}

// Tørvægt: "Ris kogt" 920 g bliver "Ris tør" ca. 330 g. Alt andet vises uændret.
export function toerVisning(item) {
  const name = item.names.join(' / '), n = name.toLowerCase()
  const kogt = KOGT.test(n) || /kogt|kogte/.test(String(item.preparation))
  const regel = kogt ? TOER.find(([re]) => re.test(n)) : null
  if (!regel) return { navn: name, gram: Number(item.grams), toer: false }
  return { navn: `${regel[2]} (tør)`, gram: Math.round(Number(item.grams) / regel[1]), toer: true }
}

export const gramTekst = visning => `${shoppingNumber(visning.gram)} g`

// Beholder varens plads (index) i result.items; købt-markeringer og print bruger samme plads.
export function groupShopping(items) {
  const grupper = new Map(AFDELINGER.map(a => [a, []]))
  items.forEach((item, index) => {
    const visning = toerVisning(item)
    grupper.get(afdelingFor(item.names.join(' / ')))?.push({ index, item, visning })
  })
  return AFDELINGER.map(afdeling => ({ afdeling, rows: grupper.get(afdeling) }))
    .filter(g => g.rows.length)
    .map(g => ({ ...g, rows: g.rows.sort((a, b) => a.visning.navn.localeCompare(b.visning.navn, 'da')) }))
}

// 4293 (Marc 15. dec.: "over 10 sek at scrolle"): samme vare fra flere måltider eller dage står som én linje med samlet mængde.
// Varer er ens, når de vises med samme navn og (for uomregnede varer) samme tilberedning. indexes er varernes pladser i result.items,
// så købt-markeringen sættes på dem alle på én gang. Kilder og Kopiér bruger stadig de enkelte varer.
const sumGram = values => String(Math.round(values.reduce((sum, v) => sum + Number(v), 0) * 10) / 10)
export function shoppingLines(items) {
  return groupShopping(items).map(g => {
    const linjer = new Map()
    for (const row of g.rows) {
      const noegle = `${row.visning.navn.toLocaleLowerCase('da-DK')}|${row.visning.toer ? '' : row.item.preparation}`
      const foer = linjer.get(noegle)
      linjer.set(noegle, foer ? { ...foer, indexes: [...foer.indexes, row.index], rows: [...foer.rows, row] }
        : { key: row.item.key, indexes: [row.index], rows: [row] })
    }
    return { afdeling: g.afdeling, lines: [...linjer.values()].map(l => {
      if (l.rows.length === 1) return { ...l, item: l.rows[0].item, visning: l.rows[0].visning }
      const item = { ...l.rows[0].item, grams: sumGram(l.rows.map(r => r.item.grams)) }
      return { ...l, item, visning: toerVisning(item) }
    }) }
  })
}
// 4440: ét tal for antal varer: linjerne, som listen viser (knappen på Kost og den færdige liste efter valget).
// Uden varer med navne (stubbe) tælles varerne selv.
export const indkoebAntal = items => items.every(i => Array.isArray(i?.names))
  ? shoppingLines(items).reduce((n, g) => n + g.lines.length, 0) : items.length
export const lineBought = (line, bought) => line.indexes.every(i => bought.includes(i))

// Rækketekst til skærm og print. Uomregnede varer har præcis den gamle tekst (navn, gram, tilberedning);
// omregnede kogte varer vises som tør vare uden tilberedning.
export const rowTekst = ({ item, visning }) => visning.toer
  ? `${visning.navn}: ${gramTekst(visning)}.`
  : `${item.names.join(' / ')}: ${shoppingNumber(item.grams)} g.${preparationSuffix(item.preparation)}`
