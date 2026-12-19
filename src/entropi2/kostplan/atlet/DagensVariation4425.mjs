// 4425: atletens tilpasning af dagen. "Tilpas" på et måltid i I dag åbner ét panel, hvor hver handling er ét tryk mere
// (højst 2 tryk): spiste ude (lille, normal, stor eller en vare fra listen), spring over, byt til en ret fra ugens indkøb,
// slå sammen med næste måltid, flyt til et frit klokkeslæt (4487). Afvigelserne gemmes i kost_dag_afvigelser_v1 (og på telefonen, hvis tabellen
// ikke findes endnu); coachens sendte plan ændres aldrig.
import * as React from 'react'
import { SKOEN, bytMuligheder } from './variation4425.mjs'
import { typeNavn } from './iDag4418.mjs'
import { sendtUge } from '../kunIndkoeb4419.mjs'
import { FLYT_TIDER } from './flytFrit4487.mjs'

const h = React.createElement
const { useEffect, useState } = React
export const TABEL = 'kost_dag_afvigelser_v1'
// Almindelige ting spist ude (syntetiske skøn pr. portion).
export const UDE_VARER = [
  { navn: 'Sandwich', kcal: 550, protein: 28 }, { navn: 'Burger og pommes', kcal: 1100, protein: 40 },
  { navn: 'Pizza, halv', kcal: 900, protein: 38 }, { navn: 'Sushi, 10 stk.', kcal: 550, protein: 22 },
  { navn: 'Shawarma', kcal: 800, protein: 40 }, { navn: 'Salat med kylling', kcal: 450, protein: 35 },
]
const lokalNoegle = (athleteId, date) => `entropi2:kost:afvigelser:4425:${athleteId}:${date}`
const manglerTabel = error => ['42P01', 'PGRST205'].includes(error?.code)
const lokal = {
  laes(k) { try { const v = JSON.parse(globalThis.localStorage?.getItem(k) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] } },
  skriv(k, v) { try { globalThis.localStorage?.setItem(k, JSON.stringify(v)) } catch { /* privat tilstand */ } },
}

export async function laesAfvigelser(client, athleteId, date) {
  const her = lokal.laes(lokalNoegle(athleteId, date))
  if (typeof client?.from !== 'function') return her
  try {
    const { data, error } = await client.from(TABEL).select('handlinger').eq('athlete_id', athleteId).eq('dato', date).limit(1)
    if (error) return her
    const r = Array.isArray(data) ? data[0] : null
    return Array.isArray(r?.handlinger) ? r.handlinger : her
  } catch { return her }
}

export async function gemAfvigelser(client, athleteId, date, handlinger, versionId = null) {
  lokal.skriv(lokalNoegle(athleteId, date), handlinger)
  if (typeof client?.from !== 'function') return { gemt: 'telefon' }
  try {
    const { error } = await client.from(TABEL).upsert([{ athlete_id: athleteId, dato: date, version_id: versionId, handlinger,
      updated_at: new Date().toISOString() }], { onConflict: 'athlete_id,dato' })
    if (error) return { gemt: 'telefon', fejl: !manglerTabel(error) }
    return { gemt: 'server' }
  } catch { return { gemt: 'telefon', fejl: true } }
}

const plusDag = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const tilFoods = meal => ({ id: meal?.id, name: meal?.name, foods: (meal?.portions ?? meal?.foods ?? []).map(p => p.food
  ? { name: p.food.name, grams: p.grams, kcal100: p.food.nutrientsPer100g?.energyKcal, protein100: p.food.nutrientsPer100g?.proteinG,
    carb100: p.food.nutrientsPer100g?.carbohydrateG ?? null, fat100: p.food.nutrientsPer100g?.fatG ?? null }
  : { ...p }) })
// Retterne i den sendte uge, som dagen hører til (4419: kun dage inden for ugen; ugens indkøb er lavet af dem). [{ date, meal }].
export async function laesUgensMaaltider(client, athleteId, date) {
  if (typeof client?.from !== 'function' || !athleteId || !date) return []
  try {
    const plans = (await client.from('kostplan_v1_plans').select('id,athlete_id,valid_from,status').eq('athlete_id', athleteId)
      .eq('status', 'godkendt').gte('valid_from', plusDag(date, -6)).lte('valid_from', plusDag(date, 6)).limit(40))?.data ?? []
    const uge = sendtUge(plans.map(p => p.valid_from))
    const iUgen = plans.filter(p => (uge ?? [date]).includes(p.valid_from))
    if (!iUgen.length) return []
    const versions = (await client.from('kostplan_v1_versions').select('id,plan_id,version_no,meals').in('plan_id', iUgen.map(p => p.id)).limit(200))?.data ?? []
    const nyeste = new Map()
    for (const v of versions) if (!nyeste.has(v.plan_id) || v.version_no > nyeste.get(v.plan_id).version_no) nyeste.set(v.plan_id, v)
    return iUgen.flatMap(p => (nyeste.get(p.id)?.meals ?? []).map(m => ({ date: p.valid_from, meal: tilFoods(m) })))
  } catch { return [] }
}

export function useDagAfvigelser({ client, athleteId, date, versionId = null }) {
  const [handlinger, setHandlinger] = useState([])
  useEffect(() => {
    let aktiv = true
    setHandlinger(lokal.laes(lokalNoegle(athleteId, date)))
    if (athleteId && date) laesAfvigelser(client, athleteId, date).then(v => { if (aktiv) setHandlinger(v) })
    return () => { aktiv = false }
  }, [client, athleteId, date])
  const tilfoej = h => {
    const ny = [...handlinger.filter(x => !(x.mealId === h.mealId && x.type === h.type)), h]
    setHandlinger(ny)
    return gemAfvigelser(client, athleteId, date, ny, versionId)
  }
  const fortryd = mealId => {
    const ny = handlinger.filter(x => x.mealId !== mealId && x.medId !== mealId)
    setHandlinger(ny)
    return gemAfvigelser(client, athleteId, date, ny, versionId)
  }
  return { handlinger, tilfoej, fortryd }
}

const chip = { minHeight: 44, minWidth: 44, font: 'inherit', padding: '6px 12px', borderRadius: 10, border: '1px solid rgba(237,234,226,0.35)',
  background: 'rgba(237,234,226,0.06)', color: 'inherit', cursor: 'pointer' }
const raekke = { display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', margin: '6px 0 0' }
const label = { fontSize: 13, opacity: 0.8, width: '100%' }
const tidGitter = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(58px, 1fr))', gap: 6, width: '100%' }
const hhmm = min => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`

// Panelet for ét måltid. meal: planmåltidet; naeste: næste åbne måltid (til "slå sammen"); ugensMaaltider: [{ meal }] fra ugen.
export function TilpasPanel({ meal, minut, naeste, ugensMaaltider, tilfoej, fortryd, harAfvigelse, luk }) {
  // Måltidets type gemmes med, så coachen og kost-skillen kan læse "frokost spist ude" uden planen.
  const goer = h => { void tilfoej({ ...h, navn: typeNavn(meal.name) ?? meal.name }); luk() }
  const byt = bytMuligheder(meal, ugensMaaltider, typeNavn)
  return h('div', { 'data-tilpas-panel': meal.id, role: 'group', 'aria-label': `Tilpas ${typeNavn(meal.name) ?? meal.name}`,
    style: { margin: '4px 0 0', padding: '8px 10px', borderRadius: 10, border: '1px solid rgba(224,178,82,0.5)' } },
    h('div', { style: raekke }, h('span', { style: label }, 'Spiste ude, ca. så meget:'),
      ...Object.entries(SKOEN).map(([k, tekst]) => h('button', { key: k, type: 'button', 'data-tilpas': `ude-${k}`, style: chip,
        onClick: () => goer({ type: 'ude', mealId: meal.id, skoen: k }) }, tekst))),
    h('div', { style: raekke }, h('span', { style: label }, 'Eller hvad du spiste:'),
      ...UDE_VARER.map(v => h('button', { key: v.navn, type: 'button', 'data-tilpas': `vare-${v.navn}`, style: chip,
        onClick: () => goer({ type: 'ude', mealId: meal.id, vare: v }) }, v.navn))),
    byt.length > 0 && h('div', { style: raekke }, h('span', { style: label }, 'Byt til en ret fra ugens indkøb:'),
      ...byt.map((r, i) => h('button', { key: i, type: 'button', 'data-tilpas': `byt-${i}`, style: chip,
        onClick: () => goer({ type: 'byt', mealId: meal.id, ret: r }) }, r.navn))),
    // 4487 (KONTROL 4425: "Flyt er kun en time ad gangen"): et frit klokkeslæt fra 07:00 til 21:00 med ét tryk.
    h('div', { style: raekke }, h('span', { style: label }, 'Flyt til kl.:'),
      h('div', { 'data-flyt-tider': '', style: tidGitter }, ...FLYT_TIDER.map(t => h('button', { key: t, type: 'button', 'data-tilpas': `flyt-${hhmm(t)}`,
        'aria-pressed': t === minut, disabled: t === minut, style: { ...chip, minWidth: 0, padding: '6px 0', ...(t === minut ? { border: '2px solid var(--gold, #e0b252)', cursor: 'default' } : {}) },
        onClick: () => goer({ type: 'flyt', mealId: meal.id, minut: t }) }, hhmm(t))))),
    h('div', { style: raekke },
      h('button', { type: 'button', 'data-tilpas': 'spring', style: chip, onClick: () => goer({ type: 'spring', mealId: meal.id }) }, 'Spring over'),
      naeste && h('button', { type: 'button', 'data-tilpas': 'saml', style: chip, onClick: () => goer({ type: 'saml', mealId: meal.id, medId: naeste.id }) },
        `Slå sammen med ${String(typeNavn(naeste.name) ?? naeste.name).toLowerCase()}`),
      harAfvigelse && h('button', { type: 'button', 'data-tilpas': 'fortryd', style: chip, onClick: () => { void fortryd(meal.id); luk() } }, 'Som planlagt igen'),
      h('button', { type: 'button', 'data-tilpas': 'luk', style: { ...chip, border: 'none' }, onClick: luk }, 'Luk')))
}
