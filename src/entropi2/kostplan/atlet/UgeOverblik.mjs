import * as React from 'react'
import { typerI, readUge, readLoggetEnGang, harMaaltider, startFane, ugedagKort } from './ugeOverblikModel.mjs'
import MealRecipe from './MealRecipe.mjs'
import { tagSeUgen, rulTilUgen, rulTilUgenSnart, lytAabnIUgen, lytNaesteIUgen, naesteIUgen, saetAabentIUgen } from './seUgenSignal.mjs'
import { plannedMicronutrientsView } from './plannedMicronutrients.mjs'
import { DagSum, DagsRaekke, MaaltidKort, MaaltidDybde, dagSum, dagensMaaltider, dagensTider, maaltidsTal } from './UgeDage.mjs'
import { blokeredeIds, dagensMaaltid } from './MaaltidHandling.mjs'
import { ugeTekst } from '../kunIndkoeb4419.mjs'

const h = React.createElement
const { useEffect, useRef, useState, useSyncExternalStore } = React

// 4101 (Marc 13. dec.): ugens måltider på ét blik. Ugedage som rækker, måltidstyper som kolonner;
// på telefonbredde vælges typen med faneknapper. Uden plan vises intet. Kun læsning.
const card = { margin: 16, padding: 16, borderRadius: 12, background: '#24241f', border: '1px solid #414139', color: '#edeae2', textAlign: 'left', overflowWrap: 'break-word' }
const knap = { minHeight: 44, minWidth: 44, font: 'inherit', background: '#1c1c18', color: '#edeae2', border: '1px solid #414139', borderRadius: 8, padding: '8px 12px', cursor: 'pointer' }
const BRED = 1024
const bredde = () => (typeof window === 'undefined' || !Number.isFinite(window.innerWidth) ? 0 : window.innerWidth)

function useBred() {
  const [w, setW] = useState(bredde)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
    const on = () => setW(bredde())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return w >= BRED
}

// 4152: har Hjem bestilt "Se ugens måltider", ruller Ugen sig frem, når den er tegnet. Kost i dag over den hentes samtidig
// og vokser, så der rulles igen et par gange det første par sekunder (rulTilUgenSnart, uafhængigt af gentegning).
const rulFrem = () => rulTilUgen()

// 4205: dage (kun atletens Kost) viser ugen som 7 dagknapper og måltidskort; tabellen pr. måltidstype foldes væk.
// Uden dage (coachens portal) er visningen uændret.
// 4238: styring ({ snapshot, controller } fra dagsmodellen) giver dagens måltider Spist, Ret gram og kontrol i Ugens måltid.
// 4241: iDagOverUgen (Kost i dag står over Ugen med dagens spist af mål) skjuler Ugens egen Spist-række for i dag, så tallet står ét sted.
// 4333: logget (Map dato -> { kcal, protein } fra kostloggen) viser ugens tidligere dage som Spist med det loggede.
export function UgeOverblikView({ raekker, today, bred = false, hour = 12, rul = rulFrem, koen, dage = false, spist = null, styring = null, iDagOverUgen = false, logget = null }) {
  const [fane, setFane] = useState(() => startFane(hour))
  const [valgt, setValgt] = useState(null)
  const [dagValg, setDagValg] = useState(null)
  const [aaben, saetAaben] = useState(null)
  // 4362: atletens Ugen melder dagens åbne måltid i samme tryk, så Kost i dag ikke gentager det i sin Næste-knap.
  const setAaben = v => { saetAaben(v); if (dage) saetAabentIUgen(v && v.date === today ? v.id : null) }
  useEffect(() => dage ? () => saetAabentIUgen(null) : undefined, [dage])
  const sektion = useRef(null)
  const harRaekker = !!(raekker && raekker.length)
  useEffect(() => { if (harRaekker && sektion.current && tagSeUgen()) rulTilUgenSnart(rul) }, [harRaekker, rul])
  // 4241: Kost i dags næste måltid åbner dagens måltid her (kun atletens dagvisning).
  useEffect(() => dage ? lytAabnIUgen(id => { setDagValg(null); setAaben({ date: today, id }) }) : undefined, [dage, today])
  // 4301: måltidet, Kost i dags Næste-knap viser (kun når Kost i dag står over Ugen).
  const naesteOver = useSyncExternalStore(lytNaesteIUgen, naesteIUgen, naesteIUgen)
  if (!raekker || !raekker.length) return null
  // 4176: faner og kolonner kun for måltider, planen har.
  const planTyper = typerI(raekker)
  const aktiv = planTyper.some(t => t.id === fane) ? fane : startFane(hour, planTyper.map(t => t.id))
  const typer = bred ? planTyper : planTyper.filter(t => t.id === aktiv)
  const ret = (r, t, item, i) => {
    const id = `${r.date}|${t.id}|${i}`
    return h('button', { key: id, type: 'button', 'data-ret': t.id, 'aria-expanded': valgt?.id === id,
      'aria-label': `${ugedagKort(r.date)} ${t.navn}: ${item.navn}`,
      style: { ...knap, display: 'block', width: '100%', textAlign: 'left', marginBlock: 2 },
      onClick: () => setValgt(valgt?.id === id ? null : { id, meal: item.meal, titel: `${ugedagKort(r.date)} · ${item.navn}` }) }, item.navn)
  }
  const celle = (r, t) => {
    const list = r.celler[t.id]
    return list.length ? list.map((item, i) => ret(r, t, item, i)) : h('span', { style: { opacity: 0.6 } }, '–')
  }
  const iDag = r => r.date === today
  const raekke = r => h('tr', { key: r.date, 'data-dag': r.date, ...(iDag(r) ? { 'aria-current': 'date', 'data-i-dag': '' } : {}),
    style: iDag(r) ? { background: '#3a3a2c', fontWeight: 600, boxShadow: 'inset 4px 0 0 #f2c14e' } : undefined },
  h('th', { scope: 'row', style: { textAlign: 'left', padding: '6px 8px', whiteSpace: 'nowrap', width: bred ? '12%' : '5.5rem' } }, ugedagKort(r.date), iDag(r) && h('span', { style: { display: 'block', fontSize: 12, fontWeight: 700, color: '#f2c14e' } }, 'I dag')),
  ...typer.map(t => h('td', { key: t.id, style: { padding: '2px 4px', verticalAlign: 'top' } }, celle(r, t))))
  const indhold = [
    !bred && h('div', { key: 'faner',  role: 'tablist', 'aria-label': 'Måltid', style: { display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 } },
      ...planTyper.map(t => h('button', { key: t.id, type: 'button', role: 'tab', 'aria-selected': aktiv === t.id,
        style: { ...knap, ...(aktiv === t.id ? { background: '#edeae2', color: '#1c1c18' } : {}) },
        onClick: () => { setFane(t.id); setValgt(null) } }, t.navn))),
    h('table', { key: 'tabel',  style: { width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' } },
      bred && h('thead', null, h('tr', null, h('th', { scope: 'col', style: { textAlign: 'left' } }, 'Dag'),
        ...planTyper.map(t => h('th', { key: t.id, scope: 'col', style: { textAlign: 'left' } }, t.navn)))),
      h('tbody', null, ...raekker.map(raekke))),
    valgt && h('div', { key: 'valgt', 'data-valgt-ret': '', style: { marginTop: 12 } },
      h('p', { style: { margin: '0 0 4px', fontWeight: 600 } }, valgt.titel),
      h(MealRecipe, { key: valgt.id, meal: valgt.meal, open: true }),
      !valgt.meal.opskriftId && h('ul', { style: { paddingInlineStart: '1.25rem' } },
        ...valgt.meal.foods.map(food => h('li', { key: food.id }, `${food.name} · ${food.grams.toLocaleString('da-DK', { maximumFractionDigits: 1 })} g`))))]
  const ramme = (...boern) => h('section', { ref: sektion, 'aria-label': 'Ugen', 'data-uge-overblik': '', style: { ...card, scrollMarginTop: 72 } },
    h('h2', { style: { margin: '0 0 8px', color: '#edeae2' } }, 'Ugen'),
    raekker.sendtUge?.length > 0 && h('p', { 'data-sendt-uge': '', style: { margin: '0 0 8px', color: '#a9a69d' } }, `Kostugen og indkøbet gælder ${ugeTekst(raekker.sendtUge)}`),
    ...boern)
  if (!dage) return ramme(...indhold, ugensMikro(raekker, koen))
  // 4205: valgt dag (i dag fra start); Tilbage fra et måltid fører til samme dag.
  const dagNu = raekker.find(r => r.date === dagValg?.date && dagValg.today === today) ?? raekker.find(iDag) ?? raekker[0]
  const iDagSpist = dagNu.date === today && (spist instanceof Set || spist instanceof Map) ? spist : null
  const maaltid = aaben && aaben.date === dagNu.date ? dagensMaaltider(dagNu).find(meal => meal.id === aaben.id) : null
  const iDagStyring = dagNu.date === today ? styring : null
  const blokeret = blokeredeIds(iDagStyring)
  const spisteFoods = maaltid && iDagSpist?.has(maaltid.id) && dagensMaaltid(iDagStyring, maaltid.id)?.eaten ? dagensMaaltid(iDagStyring, maaltid.id).foods : null
  const tider = dagensTider(dagensMaaltider(dagNu))
  if (maaltid) return ramme(h(MaaltidDybde, { key: 'dybde', meal: maaltid, tid: tider[dagensMaaltider(dagNu).indexOf(maaltid)] ?? null, dato: dagNu.date, spist: !!iDagSpist?.has(maaltid.id), tal: maaltidsTal(maaltid, iDagSpist), spisteFoods, koen, styring: iDagStyring, onTilbage: () => setAaben(null) }))
  const meals = dagensMaaltider(dagNu)
  const sum = dagSum(dagNu, iDagSpist)
  if (dagNu.date < today && logget?.has(dagNu.date)) sum.spist = logget.get(dagNu.date)
  return ramme(
    !(iDagOverUgen && dagNu.date === today) && h(DagSum, { key: 'sum', sum }),
    h(DagsRaekke, { key: 'dage', raekker, today, valgt: dagNu.date, logget, onVaelg: date => { setDagValg({ date, today }); setAaben(null) } }),
    // 4301: i dag foldes kortet for næste måltid til én linje, når Kost i dags Næste-knap allerede viser ret, kcal og protein.
    meals.length ? h('div', { key: 'kort', 'data-dag-kort': dagNu.date }, ...meals.map((meal, i) => h(MaaltidKort, { key: meal.id, meal, tid: tider[i], spist: !!iDagSpist?.has(meal.id), blokeret: blokeret.has(meal.id), tal: maaltidsTal(meal, iDagSpist),
      naesteOver: iDagOverUgen && dagNu.date === today && naesteOver != null && meal.id === naesteOver,
      onAabn: () => setAaben({ date: dagNu.date, id: meal.id }) })))
      : h('p', { key: 'tom', style: { opacity: 0.75 } }, 'Ingen plan denne dag.'),
    // 4217 (Marc 15. dec.: ja til at fjerne den tomme boks): "Ugen pr. måltid" er væk fra atletens Ugen; dagknapperne viser det samme.
    ugensMikro(raekker, koen))
}

// 4163 (Marc 13. dec.): ugens vitaminer og mineraler som snit pr. plandag.
function ugensMikro(raekker, koen) {
  const dage = raekker.map(r => Object.values(r.celler).flat().flatMap(item => item.meal.foods ?? [])).filter(foods => foods.length)
  return dage.length ? plannedMicronutrientsView(h, dage.flat(), { dage: dage.length, koen, titel: 'Ugens vitaminer og mineraler', uge: true }) : null
}

// 4238: læsenøglen for Ugen: ny plan eller planversion giver ny nøgle; uden plan (mellem to hentninger) beholdes den forrige.
export const ugeVersion = (forrige, s) => s?.planId && s?.planRevision ? `${s.planId}|${s.planRevision}` : forrige

export default function UgeOverblik({ athleteId, date, client, koen, dage = false, spist = null, styring = null, iDagOverUgen = false }) {
  const [res, setRes] = useState(null)
  const bred = useBred()
  // 4238: Ugen læser igen, når dagsmodellen får en ny plan eller planversion (godkendt eller gensendt, mens Kost er åben).
  // Mellem to hentninger (plan tom) beholdes den sidste version, så et spist måltid ikke læser ugen igen.
  const version = useRef(null)
  const laes = version.current = ugeVersion(version.current, styring?.snapshot)
  useEffect(() => {
    let live = true
    readUge({ client, athleteId, today: date, isCurrent: () => live }).then(raekker => {
      if (live) setRes({ athleteId, date, client, raekker })
    }, () => { if (live) setRes(null) })
    return () => { live = false }
  }, [athleteId, date, client, laes])
  // 4333: kun atletens dagvisning (dage) læser ugens tidligere dages log; en fejl markerer intet.
  const [log, setLog] = useState(null)
  useEffect(() => {
    if (!dage) return undefined
    let live = true
    readLoggetEnGang({ client, athleteId, today: date }).then(m => { if (live) setLog({ athleteId, date, client, m }) }, () => {})
    return () => { live = false }
  }, [dage, athleteId, date, client])
  const nu = res && res.athleteId === athleteId && res.date === date && res.client === client ? res.raekker : null
  const logget = log && log.athleteId === athleteId && log.date === date && log.client === client ? log.m : null
  if (!nu || !harMaaltider(nu)) return null
  return h(UgeOverblikView, { raekker: nu, today: date, bred, hour: new Date().getHours(), koen, dage, spist, styring, iDagOverUgen, logget })
}
