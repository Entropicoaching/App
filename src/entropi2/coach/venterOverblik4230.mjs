// Ordre 4230 (Marc 12. dec.: coach- og feedbacksiden udvikles; Marc 28. nov.: gør Entropi Coaching bedre):
// forsiden samler det, der venter på coachen, i én kort blok øverst i Kræver dig i dag: ulæste beskeder, videoer til
// feedback, check-ins med smerte og kostatleter uden logget kost eller vægt i 4 dage. Hvert punkt er ét tryk fra handlingen.
// Kun data, der findes i produktion i dag (messages, video_analyses, weekly_checkin_v1, kostplan_v1_plans, meal_logs,
// weight_logs); ingen ny tabel og intet om push. En tom kategori vises ikke; en læsefejl giver ingen kategori.
import { createElement as h, useEffect, useState } from 'react'
import { SMERTE_GRAENSE } from './checkinSignal.mjs'

export const STILLE_DAGE = 4
// Serveren giver højst 1000 rækker; et fuldt svar kan være afskåret og bruges ikke (så vises kategorien ikke).
const LOFT = 1000
const civil = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const smerteTal = v => Number.isInteger(v) && v >= 0 && v <= 10 ? v : null

// Første dag i vinduet: i dag og de 3 dage før (4 kalenderdage).
export function stilleFra(day) {
  if (!civil(day)) return null
  return new Date(Date.parse(`${day}T00:00:00Z`) - (STILLE_DAGE - 1) * 86400000).toISOString().slice(0, 10)
}

// Set med de atleter (af athleteIds), der har logget kost eller vægt fra stilleFra(day) til i dag. null ved fejl eller loft.
export async function laesKostVaegtLog(client, athleteIds, day) {
  const ids = Array.isArray(athleteIds) ? [...new Set(athleteIds.filter(id => typeof id === 'string' && id))] : []
  const fra = stilleFra(day)
  if (!client || typeof client.from !== 'function' || !ids.length || !fra) return null
  try {
    const [kost, vaegt] = await Promise.all([
      client.from('meal_logs').select('athlete_id,date').in('athlete_id', ids).gte('date', fra).limit(LOFT),
      client.from('weight_logs').select('athlete_id,logged_at').in('athlete_id', ids).gte('logged_at', fra).limit(LOFT),
    ])
    if (kost?.error || vaegt?.error || !Array.isArray(kost?.data) || !Array.isArray(vaegt?.data)) return null
    if (kost.data.length >= LOFT || vaegt.data.length >= LOFT) return null
    const harLog = new Set()
    for (const row of kost.data) if (civil(row?.date) && row.date >= fra && row.date <= day) harLog.add(row.athlete_id)
    for (const row of vaegt.data) {
      const dag = typeof row?.logged_at === 'string' ? row.logged_at.slice(0, 10) : null
      if (civil(dag) && dag >= fra && dag <= day) harLog.add(row.athlete_id)
    }
    return harLog
  } catch {
    return null
  }
}

// Hook på forsiden: ét opslag pr. dag og kostatletliste. Svar for en gammel liste kasseres.
export function useKostVaegtStille({ client, athleteIds, day }) {
  const [result, setResult] = useState(null)
  const ids = Array.isArray(athleteIds) ? [...athleteIds].sort() : []
  const key = client && civil(day) && ids.length ? JSON.stringify([day, ids]) : null
  useEffect(() => {
    if (!key) return undefined
    let active = true
    const [keyDay, keyIds] = JSON.parse(key)
    laesKostVaegtLog(client, keyIds, keyDay).then(harLog => { if (active) setResult({ key, value: harLog ? { day: keyDay, ids: keyIds, harLog } : null }) }, () => {})
    return () => { active = false }
  }, [key, client])
  return result?.key === key ? result.value : null
}

// De kostatleter (kostPakke fra kostplan_v1_plans), der ikke har logget kost eller vægt i 4 dage. [] uden komplet læsning.
export function stilleKostAtleter(athletes, stille, day) {
  if (!stille || stille.day !== day || !(stille.harLog instanceof Set) || !Array.isArray(stille.ids)) return []
  const laest = new Set(stille.ids)
  return (Array.isArray(athletes) ? athletes : []).filter(a => a?.kostPakke === true && laest.has(a.id) && !stille.harLog.has(a.id))
}

// Rene data ind. rows: forsidens besked- og videorækker (model.inbox efter Fjern og samme ulæst-regel som tråden).
// checkinSignaler: ventende check-ins pr. atlet (pain fra weekly_checkin_v1). Smerte følger check-in-linjens grænse (5 af 10).
// Returnerer kun kategorier med indhold, i fast orden.
// Ordre 4276 (Marc 15. dec.: hver oplysning ét sted): vist er nøglerne på de rækker, der allerede står synligt i Kræver dig i dag;
// de gentages ikke her. Det, der kun ligger i Vis alle eller i en Også-linje, står stadig i overblikket.
export function venterKategorier({ rows = [], athletes = [], checkinSignaler = {}, stille = null, day = null, vist = [] } = {}) {
  const iListen = new Set(Array.isArray(vist) ? vist : [])
  const liste = Array.isArray(rows) ? rows.filter(row => row?.athlete?.id && row.item && !iListen.has(row.key)) : []
  const synlige = new Map((Array.isArray(athletes) ? athletes : []).filter(a => a?.id).map(a => [a.id, a]))
  const beskeder = liste.filter(row => row.item.kind === 'message')
  const videoer = liste.filter(row => row.item.kind === 'video')
  const smerte = Object.entries(checkinSignaler ?? {}).map(([id, signal]) => ({ athlete: synlige.get(id), pain: smerteTal(signal?.pain) }))
    .filter(p => p.athlete && p.pain !== null && p.pain >= SMERTE_GRAENSE)
    .sort((a, b) => b.pain - a.pain || a.athlete.name.localeCompare(b.athlete.name, 'da'))
  const kost = stilleKostAtleter([...synlige.values()], stille, day)
    .sort((a, b) => a.name.localeCompare(b.name, 'da'))
  const antal = beskeder.reduce((sum, row) => sum + (Number.isInteger(row.item.count) && row.item.count > 0 ? row.item.count : 1), 0)
  return [
    beskeder.length > 0 && { key: 'beskeder', titel: `${antal} ${antal === 1 ? 'ulæst besked' : 'ulæste beskeder'}`,
      punkter: beskeder.map(row => ({ key: row.key, athlete: row.athlete, tekst: row.item.track === 'teknik' ? 'teknik' : null, row })) },
    videoer.length > 0 && { key: 'videoer', titel: `${videoer.length} ${videoer.length === 1 ? 'video' : 'videoer'} til feedback`,
      punkter: videoer.map(row => ({ key: row.key, athlete: row.athlete, tekst: null, row })) },
    smerte.length > 0 && { key: 'smerte', titel: `${smerte.length} ${smerte.length === 1 ? 'check-in' : 'check-ins'} med smerte`,
      punkter: smerte.map(p => ({ key: `smerte-${p.athlete.id}`, athlete: p.athlete, tekst: `${p.pain}/10`, tab: 'oversigt' })) },
    kost.length > 0 && { key: 'kost', titel: `${kost.length} uden kost eller vægt i ${STILLE_DAGE} dage`,
      punkter: kost.map(a => ({ key: `kost-${a.id}`, athlete: a, tekst: null, tab: 'kost' })) },
  ].filter(Boolean)
}

// Én linje pr. kategori med overskrift og et knap pr. atlet. Beskeder og videoer åbner tråden eller videoen
// (samme vej som rækkerne), check-in åbner Oversigt, kost åbner atletens Kost. Intet vises uden kategorier.
export function VenterOverblik({ kategorier, onRow, onProfile, disabled = false, button = {} }) {
  if (!Array.isArray(kategorier) || !kategorier.length) return null
  return h('div', { 'data-coach-venter-overblik': true, style: { margin: '0 0 12px', padding: '4px 0 8px', borderBottom: '1px solid #3a3a2e' } },
    ...kategorier.map(k => h('div', { key: k.key, 'data-coach-venter': k.key, style: { margin: '4px 0' } },
      h('p', { style: { margin: '0 0 4px', color: '#d9d4c8' } }, h('strong', null, k.titel)),
      h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 8 } },
        ...k.punkter.map(p => h('button', { key: p.key, type: 'button', disabled, 'data-coach-venter-punkt': p.key,
          'aria-label': `${k.titel}: åbn ${p.athlete.name}`,
          style: { ...button, minHeight: 44, paddingBlock: 8, margin: 0, maxWidth: '100%' },
          onClick: disabled ? undefined : () => p.row ? onRow(p.row) : onProfile(p.athlete, p.tab) },
        p.athlete.name, p.tekst ? h('span', { style: { color: '#b9b4a8' } }, ` · ${p.tekst}`) : null))))))
}
