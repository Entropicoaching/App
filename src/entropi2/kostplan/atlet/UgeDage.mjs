import * as React from 'react'
import { TYPER, maaltidsType, rettensNavn, ugedagKort } from './ugeOverblikModel.mjs'
import { mealValues } from './dayModel.mjs'
import { opskriftFor } from './MealRecipe.mjs'
import MealFoodData from './MealFoodData.mjs'
import MaaltidHandling from './MaaltidHandling.mjs'
import { kcalTekst, gramTekst } from '../kcalVisning.mjs'
import { maaltidsTider } from '../maaltidsRegler.mjs'

// 4205 (Marc 14. dec.): "lige nu er det lidt or meget tekstvæg ... nemt kan overskue ugens måltider og dykke ned i det enkelte måltid".
// Ugen som 7 dagknapper, dagens måltider som kort med store tal, og ét tryk åbner måltidet i dybden.
// 4238: dagens måltid har Spist, Ret gram og kontrol af blokerede måltider (MaaltidHandling); andre dage er kun læsning.
const h = React.createElement
const { useEffect, useRef } = React
const knap = { minHeight: 44, minWidth: 44, fontFamily: 'inherit', fontSize: 'inherit', background: '#1c1c18', color: '#edeae2', border: '1px solid #414139', borderRadius: 8, cursor: 'pointer', boxSizing: 'border-box' }
const tal = value => new Intl.NumberFormat('da-DK', { maximumFractionDigits: 1 }).format(value)
const stort = { fontSize: 26, fontWeight: 700, lineHeight: 1.1 }
const lille = { fontSize: 13, opacity: 0.8 }

export const vaerdier = meal => mealValues(meal?.foods ?? [])
// Dagens måltider i planens rækkefølge (bygUge gemmer dem i maaltider; ældre rækker har kun cellerne).
export const dagensMaaltider = r => r?.maaltider ?? TYPER.flatMap(t => (r?.celler?.[t.id] ?? []).map(item => item.meal))
const klokken = name => /^\s*kl\.?\s*(\d{1,2}[.:]\d{2})/i.exec(String(name ?? ''))?.[1]?.replace('.', ':') ?? null
// 4417 (Marc 18. dec.: "for mange måltider mellem 7-16"): tid er måltidets tidsrum fra maaltidsTider (fx "kl. 16-17"),
// så atleten ser, at dagen er let og aftenen større. Et klokkeslæt i navnet går forud.
export const typeEtiket = (meal, tid = null) => [klokken(meal.name) ?? tid, TYPER.find(t => t.id === maaltidsType(meal.name))?.navn].filter(Boolean).join(' · ')
export const dagensTider = meals => maaltidsTider(meals.map(meal => meal.name)).map(t => t?.tekst ?? null)

// 4239: ét måltids tal til kortet og summen. Spist som Map giver de spiste tal (rettede gram); ellers planens.
export const maaltidsTal = (meal, spist = null) => spist instanceof Map && spist.has(meal.id) ? spist.get(meal.id) : vaerdier(meal)

// Plan for dagen og, for i dag, det spiste af planens måltider. Ukendte tal er ukendte, ikke 0.
// 4229: spist som Map (måltid -> spiste tal) tæller de rettede gram; et Set tæller planens tal som før.
export function dagSum(r, spist = null) {
  const meals = dagensMaaltider(r)
  const sum = (list, key, tal = vaerdier) => list.reduce((n, meal) => { const v = tal(meal); return n === null || !v ? null : n + v[key] }, 0)
  const spiste = spist ? meals.filter(meal => spist.has(meal.id)) : null
  const spistTal = meal => maaltidsTal(meal, spist)
  return {
    plan: { kcal: sum(meals, 'kcal'), protein: sum(meals, 'protein') },
    spist: spiste ? { kcal: sum(spiste, 'kcal', spistTal), protein: sum(spiste, 'protein', spistTal) } : null,
    maal: { kcal: Number.isFinite(r?.maal?.kcal) ? r.maal.kcal : null, protein: Number.isFinite(r?.maal?.protein) ? r.maal.protein : null },
  }
}

function Bjaelke({ navn, vaerdi, maal, enhed }) {
  const pct = Number.isFinite(vaerdi) && maal > 0 ? Math.min(100, Math.round(vaerdi / maal * 100)) : null
  return h('div', { 'data-sum': navn, style: { minWidth: 0 } },
    h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 4, flexWrap: 'wrap' } },
      h('span', { style: { ...stort, fontSize: 22 } }, navn === 'kcal' ? kcalTekst(vaerdi) : gramTekst(vaerdi)),
      h('span', { style: lille }, maal > 0 ? `/ ${navn === 'kcal' ? kcalTekst(maal) : gramTekst(maal)} ${enhed}` : enhed)),
    pct !== null && h('div', { role: 'meter', 'aria-label': navn === 'kcal' ? 'Energi mod dagens mål' : 'Protein mod dagens mål',
      'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': pct,
      style: { height: 8, borderRadius: 4, background: '#414139', marginTop: 4, overflow: 'hidden' } },
    h('div', { style: { width: pct + '%', height: '100%', background: '#f2c14e' } })))
}

// Øverst: dagens sum som to bjælker. I dag med spist (planens måltider markeret spist); andre dage planen.
export function DagSum({ sum }) {
  const vis = sum.spist ?? sum.plan
  return h('div', { 'data-dag-sum': sum.spist ? 'spist' : 'plan', style: { display: 'grid', gridTemplateColumns: 'auto 1fr 1fr', gap: 12, alignItems: 'end', margin: '4px 0 12px' } },
    h('span', { style: { ...lille, alignSelf: 'center' } }, sum.spist ? 'Spist' : 'Plan'),
    h(Bjaelke, { navn: 'kcal', vaerdi: vis.kcal, maal: sum.maal.kcal, enhed: 'kcal' }),
    h(Bjaelke, { navn: 'protein', vaerdi: vis.protein, maal: sum.maal.protein, enhed: 'g protein' }))
}

// 4333: logget (Map dato -> spiste tal) markerer ugens tidligere dage med log: ✓ under datoen og "logget" i navnet.
export function DagsRaekke({ raekker, today, valgt, onVaelg, logget = null }) {
  return h('div', { role: 'group', 'aria-label': 'Vælg dag', 'data-uge-dage': '', style: { display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4, marginBottom: 8 } },
    ...raekker.map(r => {
      const [dag, nr] = ugedagKort(r.date).split(' ')
      const iDag = r.date === today, er = r.date === valgt, harLog = r.date < today && !!logget?.has(r.date)
      return h('button', { key: r.date, type: 'button', 'data-uge-dag': r.date, 'aria-pressed': er,
        ...(iDag ? { 'aria-current': 'date', 'data-i-dag': '' } : {}), ...(harLog ? { 'data-logget': '' } : {}),
        'aria-label': `${ugedagKort(r.date)}${iDag ? ' (i dag)' : ''}${harLog ? ', logget' : ''}`,
        style: { ...knap, minWidth: 0, padding: '4px 0', display: 'flex', flexDirection: 'column', alignItems: 'center', lineHeight: 1.2,
          ...(iDag ? { border: '2px solid #f2c14e' } : {}), ...(er ? { background: '#edeae2', color: '#1c1c18', fontWeight: 700 } : {}) },
        onClick: () => onVaelg(r.date) },
      h('span', { style: { fontSize: 12 } }, iDag ? 'I dag' : dag), h('span', { style: { fontSize: 17, fontWeight: 700 } }, nr.replace('.', '')),
      harLog && h('span', { 'aria-hidden': 'true', style: { fontSize: 12, color: '#f2c14e', fontWeight: 700 } }, '✓'))
    }))
}

// 4239: tal er maaltidsTal (samme som dagens sum), så et spist måltid med rettede gram viser det spiste.
// 4301: naesteOver: Kost i dags Næste-knap over Ugen viser allerede ret, kcal og protein; kortet står som én linje og åbner det samme.
export function MaaltidKort({ meal, spist = false, blokeret = false, tal: v = vaerdier(meal), onAabn, naesteOver = false, tid = null }) {
  const navn = rettensNavn(meal), etiket = typeEtiket(meal, tid) || meal.name
  // 4417: næste-linjen nævner kun måltidet (som 4372); tidsrummet står på de andre kort.
  if (naesteOver && !spist && !blokeret) return h('button', { type: 'button', 'data-maaltid-kort': meal.id, 'data-naeste-over': '', 'aria-label': `${typeEtiket(meal) || meal.name}: ${navn}, næste måltid, åbn måltidet`,
    style: { ...knap, display: 'flex', width: '100%', alignItems: 'baseline', textAlign: 'left', padding: '8px 12px', marginTop: 8, background: '#2e2e27' },
    onClick: onAabn },
  // 4372: "Næste" står kun ét sted på første skærm (Kost i dags knap); kortet nævner kun måltidet.
  h('span', { style: lille }, typeEtiket(meal) || meal.name),
  h('span', { 'aria-hidden': true, style: { marginLeft: 'auto', fontSize: 22, opacity: 0.6 } }, '›'))
  return h('button', { type: 'button', 'data-maaltid-kort': meal.id, 'aria-label': `${etiket}: ${navn}, åbn måltidet`,
    style: { ...knap, display: 'block', width: '100%', textAlign: 'left', padding: 12, marginTop: 8, background: '#2e2e27', overflowWrap: 'anywhere' },
    onClick: onAabn },
  h('span', { style: { ...lille, display: 'block' } }, etiket, spist && h('span', { 'data-spist': '', style: { color: '#f2c14e', fontWeight: 700 } }, ' · ✓ Spist'),
    blokeret && h('span', { 'data-blokeret': '', style: { color: '#f2c14e', fontWeight: 700 } }, ' · Kontrollér')),
  h('span', { style: { display: 'block', fontWeight: 600, fontSize: 17, margin: '2px 0 6px' } }, navn),
  h('span', { style: { display: 'flex', gap: 16, alignItems: 'baseline', flexWrap: 'wrap' } },
    h('span', { 'data-kort-kcal': '' }, h('span', { style: stort }, v ? kcalTekst(v.kcal) : '?'), h('span', { style: lille }, ' kcal')),
    h('span', { 'data-kort-protein': '' }, h('span', { style: stort }, v ? gramTekst(v.protein) : '?'), h('span', { style: lille }, ' g protein')),
    h('span', { 'aria-hidden': true, style: { marginLeft: 'auto', fontSize: 22, opacity: 0.6 } }, '›')))
}

const foodTal = (food, key) => Number.isFinite(food[key + '100']) && Number.isFinite(food.grams) ? food[key + '100'] * food.grams / 100 : null

// 4217 (Marc 15. dec.: vis portioner i opskriften): opskriftens antal portioner; uden felt er det én portion.
// Mængderne under Ingredienser er altid atletens egen portion.
export function portionTekst(recipe) {
  const n = Number.isInteger(recipe?.portioner) && recipe.portioner > 0 ? recipe.portioner : 1
  return n === 1 ? '1 portion' : `${n} portioner`
}

// Pladsen "Opskrift": fremgangsmåden fra opskriftsbanken (opskriftFor, husstand/opskrifter.mjs), når måltidet har en opskrift;
// ellers intet, heller ingen tom boks.
export function OpskriftPlads({ meal }) {
  const recipe = opskriftFor(meal)
  if (!recipe || !Array.isArray(recipe.steps) || !recipe.steps.length) return null
  return h('section', { 'aria-label': 'Opskrift', 'data-opskrift-plads': recipe.id, style: { marginTop: 16 } },
    h('h4', { style: { margin: '0 0 4px', fontSize: 18 } }, 'Opskrift'),
    // 4362: rettens navn (rettensNavn = opskriftens navn) står allerede som overskrift i Ugens måltid; her kun tid og portioner.
    h('p', { style: { ...lille, margin: '0 0 8px' } }, [Number.isFinite(recipe.minutter) ? `${recipe.minutter} min` : null, portionTekst(recipe)].filter(Boolean).join(' · ')),
    Array.isArray(recipe.krydderier) && recipe.krydderier.length > 0 && h('p', { style: { margin: '0 0 8px', fontSize: 14 } }, `Krydderier: ${recipe.krydderier.join(', ')}`),
    h('ol', { style: { paddingInlineStart: '1.25rem', margin: 0 } }, ...recipe.steps.map((step, i) => h('li', { key: i, style: { marginBottom: 6 } }, step))))
}

// 4246: spist måltid viser samme tal som kortet (tal = maaltidsTal) og de spiste gram (spisteFoods fra dagsmodellen).
export function MaaltidDybde({ meal, dato, spist = false, tal: v = vaerdier(meal), spisteFoods = null, koen, styring = null, onTilbage, tid = null }) {
  const top = useRef(null)
  useEffect(() => { top.current?.scrollIntoView?.({ block: 'start' }) }, [meal.id])
  const foods = spisteFoods ?? meal.foods
  return h('div', { ref: top, 'data-maaltid-dybde': meal.id, style: { scrollMarginTop: 72, overflowWrap: 'anywhere' } },
    h('button', { type: 'button', 'data-tilbage': '', style: { ...knap, padding: '8px 14px' }, onClick: onTilbage }, `‹ Tilbage til ${ugedagKort(dato)}`),
    h('p', { style: { ...lille, margin: '12px 0 0' } }, typeEtiket(meal, tid) || meal.name, spist && h('span', { style: { color: '#f2c14e', fontWeight: 700 } }, ' · ✓ Spist')),
    h('h3', { style: { margin: '2px 0 8px', fontSize: 22, color: '#edeae2' } }, rettensNavn(meal)),
    h('div', { 'data-dybde-tal': '', style: { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 } },
      ...[['kcal', 'kcal'], ['protein', 'g protein'], ['carb', 'g kulh.'], ['fat', 'g fedt']].map(([key, enhed]) => h('div', { key, style: { minWidth: 0 } },
        h('div', { style: { ...stort, fontSize: key === 'kcal' || key === 'protein' ? 24 : 18 } }, v ? (key === 'kcal' ? kcalTekst(v[key]) : gramTekst(v[key])) : '?'),
        h('div', { style: lille }, enhed)))),
    h('h4', { style: { margin: '16px 0 4px', fontSize: 18 } }, 'Ingredienser'),
    h('ul', { 'data-ingredienser': '', style: { listStyle: 'none', margin: 0, padding: 0 } },
      ...foods.map(food => h('li', { key: food.id, style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: '0 8px', padding: '6px 0', borderTop: '1px solid #414139' } },
        h('span', { style: { fontWeight: 600 } }, food.name),
        h('span', { style: { fontWeight: 700, whiteSpace: 'nowrap' } }, `${tal(food.grams)} g`),
        h('span', { style: { ...lille, gridColumn: '1 / -1' } }, [
          `${kcalTekst(foodTal(food, 'kcal'))} kcal`, `${gramTekst(foodTal(food, 'protein'))} g protein`,
          `${gramTekst(foodTal(food, 'carb'))} g kulh.`, `${gramTekst(foodTal(food, 'fat'))} g fedt`].join(' · '))))),
    // 4238: Spist, Ret gram og kontrol for dagens måltid (styring kun for i dag; ellers intet).
    styring && h(MaaltidHandling, { styring, mealId: meal.id }),
    h(OpskriftPlads, { meal }),
    h('div', { style: { marginTop: 12 } }, h(MealFoodData, { meal, koen })))
}
