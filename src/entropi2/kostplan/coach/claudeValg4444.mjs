// Ordre 4444 (Marc 18. dec. kl. 21:10: atleten skal "selv vælge fx mellem 2 til 3 måltider"; kl. 21:24: "en mulighed
// for individuel variation på dagen"): ugen fra Claude får også 2 til 3 retter pr. måltid, når coachen sender den.
// Ret 1 er Claudes måltid, uændret. De andre retter laves af lavAlternativer (4423) kun med varer fra ugens indkøb (varer
// i ugens 7 dage, med den næring, de står med i ugen) og aldrig med atletens "vil ikke have"; holdDagen holder dagen.
// Retterne skrives med coachens hjælper fra 4430 (skrivAlternativer). Uden tabellerne eller ved fejl sendes ugen som før.
import { lavAlternativer, holdDagen, sumMakro, MAKS_ALTERNATIVER, MIN_ALTERNATIVER, RESERVE } from '../valg4423.mjs'
import { DANSKE_DAGLIGVARER } from '../realisme.mjs'
import { supportedPlanSnapshot } from '../sqlSnapshot.mjs'
import { skrivAlternativer } from '../planAdapter.mjs'

const navn = p => p?.food?.name
const saet = varer => [...varer].sort().join('|')

// Ugens indkøb: varenavn til fødevaren, som den står gemt i ugens versioner.
export function ugensVarer(versions) {
  const ud = new Map()
  for (const v of versions) for (const m of Array.isArray(v?.meals) ? v.meals : []) for (const p of m?.portions ?? [])
    if (typeof navn(p) === 'string' && p.food && !ud.has(navn(p))) ud.set(navn(p), p.food)
  return ud
}

// Rækkerne til kost_valg_v1_alternativer for én dag. Ret 0 er versionens måltid, som det står. Et måltid får kun
// rækker, når det har mindst 2 retter; kan dagens egne måltider ikke regnes ud, får dagen ingen.
export function claudeDagRaekker({ version, date, varer, vilIkke = [], targets }) {
  const meals = version?.meals
  if (!Array.isArray(meals) || !meals.length || meals.length > 8 || !(targets?.kcal > 0) || !(targets?.protein > 0)) return []
  const ikke = new Set(vilIkke)
  const kunVarer = new Set([...varer.keys()].filter(n => !ikke.has(n) && DANSKE_DAGLIGVARER[n]))
  // intensity er numeric i databasen og kan komme som tekst ('0.5').
  const opts = { goal: version.goal ?? undefined, intensity: Number.isFinite(Number(version.intensity)) && version.intensity !== null ? Number(version.intensity) : undefined }
  const retMeal = (meal, ret) => ({ name: meal.name, portions: ret.items.map(i => ({ food: varer.get(i.name), grams: i.grams })) })
  const gyldig = meal => { try { supportedPlanSnapshot({ ...opts, meals: [meal] }); return true } catch { return false } }
  let alts
  try {
    alts = meals.map(meal => {
      const egne = (meal.portions ?? []).map(p => ({ name: navn(p), grams: p.grams }))
      const foerste = { name: meal.name, kilde: 'claude', meal, items: egne, totals: sumMakro(egne) }
      let andre = []
      try { andre = lavAlternativer({ name: meal.name, items: egne }, { reserve: RESERVE, kunVarer, ...opts }) } catch { andre = [] }
      andre = andre.filter(a => a.kilde !== 'dagens' && saet(a.items.map(i => i.name)) !== saet(egne.map(i => i.name)))
        .map(a => ({ ...a, meal: retMeal(meal, a) })).filter(a => gyldig(a.meal))
      return [foerste, ...andre]
    })
  } catch { return [] }
  const dagtype = (new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7
  return holdDagen(alts, targets, MAKS_ALTERNATIVER).flatMap((retter, j) => retter.length >= MIN_ALTERNATIVER
    ? retter.map((ret, k) => ({ dagtype, maaltid_nr: j, alternativ_nr: k, meal: ret.meal })) : [])
}

// Rækkerne pr. dag, som "Send uge" skriver (samme regning bruges af coachens linje før afsendelse, 4471).
// Giver 'uden-tabel', 'fejl' eller [{ d, raekker }]; kaster aldrig.
export async function claudeUgeRaekker({ client, athleteId, days, versions, targets }) {
  try {
    const oensker = await client.from('kost_oensker_v1').select('slags,varer').eq('athlete_id', athleteId).limit(200)
    if (['42P01', 'PGRST205'].includes(oensker?.error?.code)) return 'uden-tabel'
    // Kan "vil ikke have" ikke læses, laves ingen retter, så en vare atleten ikke vil have aldrig sendes.
    if (oensker?.error || !Array.isArray(oensker?.data)) return 'fejl'
    const vilIkke = oensker.data.filter(o => o?.slags === 'vil_ikke' && Array.isArray(o.varer)).flatMap(o => o.varer)
    const varer = ugensVarer(versions)
    return days.map(d => ({ d, raekker: claudeDagRaekker({ version: versions.find(v => v.id === d.versionId), date: d.date, varer, vilIkke, targets })
      .map(r => ({ version_id: d.versionId, ...r })) }))
  } catch { return 'fejl' }
}

// 4471: linjen over "Send uge til atleten", regnet af de rækker, der skrives. Intet at vise giver null.
export function valgLinje(uge) {
  if (!Array.isArray(uge)) return null
  const dage = uge.filter(x => x.raekker.length)
  if (!dage.length) return null
  const tael = dage.flatMap(x => { const pr = new Map(); for (const r of x.raekker) pr.set(r.maaltid_nr, (pr.get(r.maaltid_nr) ?? 0) + 1); return [...pr.values()] })
  const lav = Math.min(...tael), hoej = Math.max(...tael)
  return `Atleten kan vælge mellem ${lav === hoej ? lav : `${lav} til ${hoej}`} retter på ${dage.length} ${dage.length === 1 ? 'dag' : 'dage'}`
}

// Før godkendelserne (RLS: retter skrives kun, mens planen er et forslag). days: ugens dage, der sendes nu.
// Giver 'uden-tabel', 'fejl' eller antallet af dage med retter; kaster aldrig.
export async function gemClaudeValg({ client, athleteId, days, versions, targets }) {
  try {
    const uge = await claudeUgeRaekker({ client, athleteId, days, versions, targets })
    if (!Array.isArray(uge)) return uge
    let dage = 0
    for (const { d, raekker } of uge) {
      const svar = await skrivAlternativer(client, d.versionId, raekker)
      if (svar === 'uden-tabel') return svar
      if (svar === 'gemt') dage++
    }
    return dage
  } catch { return 'fejl' }
}
