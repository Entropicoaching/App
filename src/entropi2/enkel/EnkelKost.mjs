// Ordre 3289: kostklient i Enkel visning ser dagens plan som "X af Y måltider" og protein mod plan på Hjem, og logger næste
// planmåltid med ét tryk. Samme læsere som Hjems Mad-række (readTodayPlan, readTodayMeals, planTally) og samme ét-tryks-vej
// (bestilPlanMaaltid; Kost i dag gemmer med sin egen "spist som planlagt"). Ingen plan eller læsefejl: intet vises.
import { createElement as h, useEffect, useState } from 'react'
import { homeStyles as s } from '../home/homeStyles.mjs'
import { readTodayPlan, readTodayMeals } from '../home/today/todayRead.mjs'
import { planTally } from '../home/today/todayModel.mjs'
import { bestilPlanMaaltid } from '../kostplan/atlet/kostGemSignal.mjs'
import { laesNyKostugeSikkert, NY_KOSTUGE_TEKST } from '../kostplan/atlet/nyKostuge.mjs'

// Ren model: antal planmåltider logget, protein og næste åbne planmåltid. null uden plan eller uden måltidsdata.
export function enkelKostModel(plan, meals) {
  if (!plan || !Array.isArray(plan.names) || !plan.names.length || meals?.status !== 'ready') return null
  const todayNames = [...(meals.todayNames ?? [])]
  const naeste = plan.names.find((navn, i) => String(navn ?? '').trim() && planTally(plan.names.slice(0, i + 1), todayNames).logged < i + 1)
  const klaret = Math.min(plan.names.length, planTally(plan.names, todayNames).logged)
  return { klaret, antal: plan.names.length, protein: Number(meals.todayProtein) || 0, proteinMaal: plan.protein ?? null,
    kcal: Number(meals.todayKcal) || 0, kcalMaal: plan.kcal ?? null,
    naeste: naeste ? String(naeste).trim() : null }
}

// Ordre 3332: kostklient i hul mellem to kostuger får "Ny kostuge er på vej" som fuld Hjem, også når en udløbet plan stadig kan læses
// (laesNyKostugeSikkert giver aldrig true ved fejl). Ikke-kostklienter læser intet nyt. Læsefejl i planen kaster, så intet vises.
export async function laesEnkelKost({ athleteId, today, client, readPlan, readMeals, kostKlient, readHul }) {
  const [plan, meals, hul] = await Promise.all([readPlan({ athleteId, today, client }), readMeals({ athleteId, today, client }),
    kostKlient ? readHul({ athleteId, today, client }) : false])
  return hul === true ? { model: null, hul: true } : { model: enkelKostModel(plan, meals), hul: false, kostTal: kostTalFraMaaltider(meals) }
}

// Ordre 3342: kosttallet uden plan læses fra dagens måltidslogger (samme readMeals som resten af kortet), ikke fra nutritionToday.
// Intet logget eller læsefejl: null, så intet vises.
export function kostTalFraMaaltider(meals) {
  if (meals?.status !== 'ready' || !(meals.today > 0)) return null
  const dele = [Number(meals.todayKcal) > 0 && `${Number(meals.todayKcal).toLocaleString('da-DK')} kcal`,
    Number(meals.todayProtein) > 0 && `${Number(meals.todayProtein).toLocaleString('da-DK')} g protein`].filter(Boolean)
  return dele.length ? `Kost i dag: ${dele.join(' · ')}` : null
}

// Ordre 3337: ren afgørelse, om kosttallet vises uden plan: kostklient, kosttal i dag, ingen plan og ingen hul-besked.
export const visKostTalUdenPlan = ({ model, hul, kostKlient, kostTal }) => !!(kostKlient && kostTal && !model && hul === false)

export default function EnkelKost({ athleteId, today, client, setTab, readPlan = readTodayPlan, readMeals = readTodayMeals,
  kostKlient = false, readHul = laesNyKostugeSikkert }) {
  const [data, setData] = useState(null)
  useEffect(() => {
    let active = true
    setData(null)
    laesEnkelKost({ athleteId, today, client, readPlan, readMeals, kostKlient, readHul }).then(
      svar => { if (active) setData({ athleteId, today, ...svar }) }, () => {})
    return () => { active = false }
  }, [athleteId, today, client, readPlan, readMeals, kostKlient, readHul])
  const m = data?.athleteId === athleteId && data.today === today ? data.model : null
  if (!m && data?.athleteId === athleteId && data.today === today && data.hul === true) {
    return h('section', { 'data-enkel-kost': '', 'aria-label': 'Dagens kost', style: { ...s.page, paddingTop: 0 } },
      h('p', { style: s.eyebrow }, 'Mad i dag'),
      h('p', { 'data-ny-kostuge': '', style: { margin: '4px 0 8px' } }, NY_KOSTUGE_TEKST))
  }
  // Ordre 3337: kostklient uden godkendt plan men med dagens kosttal ser samme linje som fuld Hjem; ét tryk åbner Kost. Kun når
  // læsningen er færdig og hul-beskeden ikke vises (ingen dobbelt linje).
  const gyldig = data?.athleteId === athleteId && data.today === today
  if (gyldig && visKostTalUdenPlan({ model: data.model, hul: data.hul, kostKlient, kostTal: data.kostTal })) {
    return h('section', { 'data-enkel-kost': '', 'aria-label': 'Dagens kost', style: { ...s.page, paddingTop: 0 } },
      h('button', { type: 'button', 'data-enkel-kost-tal-uden-plan': '', style: s.secondary,
        disabled: typeof setTab !== 'function', onClick: () => setTab('kost') }, data.kostTal))
  }
  if (!m) return null
  const tal = `${m.klaret} af ${m.antal} ${m.antal === 1 ? 'måltid' : 'måltider'}${m.proteinMaal ? `, ${m.protein} af ${m.proteinMaal} g protein` : ''}${m.kcalMaal ? `, ${m.kcal} af ${m.kcalMaal} kcal` : ''}`
  return h('section', { 'data-enkel-kost': '', 'aria-label': 'Dagens kost', style: { ...s.page, paddingTop: 0 } },
    h('p', { style: s.eyebrow }, 'Mad i dag'),
    h('p', { 'data-enkel-kost-tal': '', style: { margin: '4px 0 8px' } }, tal),
    m.naeste && typeof setTab === 'function' && h('button', { type: 'button', style: s.primary, 'data-enkel-kost-log': '',
      'aria-label': `Spist som planlagt: ${m.naeste}`,
      onClick: () => { bestilPlanMaaltid(athleteId, today, m.naeste); setTab('kost') } }, `${m.naeste} som planlagt`))
}
