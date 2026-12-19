import { versionMedValg, MAKS_OENSKE_RETTER, MAKS_VIL_IKKE, OENSKE_LOFT } from '../valg4423.mjs'
import { foodKey } from './approvedShoppingModel.mjs'
import { shoppingLines } from './shoppingGroups.mjs'

// Ordre 4424 (Marc 18. dec.: "kan vi lave en bedre måde / interfase hvor atleten måske kunne ønske måltider mere
// effektivt og evt selv vælge fx mellem 2 til 3 måltider"). Atleten vælger næste uges retter før indkøb: ét måltid ad
// gangen pr. dagtype (ikke 7 dage), og indkøbslisten laves af valgene. Valg kan ændres, indtil ugen starter; derefter
// byttes kun inden for indkøbet (4419). Kun læsning og atletens egne valg og ønsker (RLS i 4423 og 4424).
export const VAELG_LINJE = 'Vælg dine retter til næste uge'
export const RET_VALG = 'Ret dine valg til næste uge'
export const VALGT = 'Valgt'
export const IKKE_VALGT = 'Ikke valgt endnu'
const plusDag = (date, n) => new Date(Date.parse(date + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const DAGE = ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør']
const ugedag = date => DAGE[new Date(date + 'T12:00:00Z').getUTCDay()]
const lille = s => s.charAt(0).toLocaleLowerCase('da-DK') + s.slice(1)

const naering = (p, key) => (Number(p?.grams) || 0) * (Number(p?.food?.nutrientsPer100g?.[key]) || 0) / 100
const sum = (meal, key) => (meal?.portions ?? []).reduce((s, p) => s + naering(p, key), 0)
// Retten hedder efter sin proteinkilde og sin største anden vare, fx "Laks fersk med ris kogt".
export function retNavn(meal) {
  const ps = (meal?.portions ?? []).filter(p => p?.food?.name)
  if (!ps.length) return meal?.name ?? 'Ret'
  const hoved = [...ps].sort((a, b) => naering(b, 'proteinG') - naering(a, 'proteinG'))[0]
  const anden = ps.filter(p => p !== hoved).sort((a, b) => b.grams - a.grams)[0]
  return anden ? `${hoved.food.name} med ${lille(anden.food.name)}` : hoved.food.name
}
// De 3 vigtigste varer: dem, der giver flest kcal.
export const topVarer = meal => [...(meal?.portions ?? [])].filter(p => p?.food?.name)
  .sort((a, b) => naering(b, 'energyKcal') - naering(a, 'energyKcal')).slice(0, 3).map(p => `${p.food.name} ${Math.round(p.grams)} g`)
const FARVER = ['#c8923a', '#5f8f6b', '#5b7fa8']

// dage: [{ date, versionId, meals }] (næste uges godkendte dagsversioner); alternativer og valg: rækker fra 4423's tabeller.
// Ét skridt pr. dagtype og måltid med mindst 2 retter. Dage med samme dagtype vælges samlet.
export function vaelgSkridt(dage = [], alternativer = [], valg = []) {
  const grupper = new Map()
  for (const d of [...dage].sort((a, b) => a.date.localeCompare(b.date))) {
    const egne = alternativer.filter(a => a.version_id === d.versionId)
    if (!egne.length) continue
    // Ordre 4475: den igangværende uges dage (foerUge fra kommendeDage) vælges for sig, ikke sammen med næste uges.
    const type = d.foerUge ? `${egne[0].dagtype}·${d.foerUge}` : egne[0].dagtype
    if (!grupper.has(type)) grupper.set(type, [])
    grupper.get(type).push(d)
  }
  const skridt = []
  let typeNr = 0
  for (const [dagtype, gruppe] of grupper) {
    typeNr++
    const foerste = gruppe[0]
    const egne = alternativer.filter(a => a.version_id === foerste.versionId)
    const maaltider = [...new Set(egne.map(a => a.maaltid_nr))].sort((a, b) => a - b)
    for (const j of maaltider) {
      const alts = egne.filter(a => a.maaltid_nr === j).sort((a, b) => a.alternativ_nr - b.alternativ_nr)
      if (alts.length < 2) continue
      const v = valg.find(x => x.version_id === foerste.versionId && x.maaltid_nr === j)
      skridt.push({ noegle: `${dagtype}|${j}`, dagtype, typeNr, maaltidNr: j, navn: foerste.meals?.[j]?.name ?? alts[0].meal?.name ?? 'Måltid',
        dage: gruppe.map(d => d.date), dageTekst: gruppe.map(d => ugedag(d.date)).join(', '), versionIds: gruppe.map(d => d.versionId),
        valgt: Number.isInteger(v?.alternativ_nr) ? v.alternativ_nr : null,
        alts: alts.map((a, k) => ({ nr: a.alternativ_nr, navn: retNavn(a.meal), varer: topVarer(a.meal), farve: FARVER[k % FARVER.length],
          kcal: Math.round(sum(a.meal, 'energyKcal')), protein: Math.round(sum(a.meal, 'proteinG')) })) })
    }
  }
  const antalTyper = typeNr
  const alleDage = [...grupper.values()].flat().map(d => d.date).sort()
  // Ordre 4437: nr og antal gælder dagtypen ("valg 1 af 2"), og de andre dages egne dage nævnes.
  return skridt.map(s => {
    const iTypen = skridt.filter(x => x.dagtype === s.dagtype)
    return { ...s, antalTyper, nrITypen: iTypen.indexOf(s) + 1, antalITypen: iTypen.length,
      andreDageTekst: alleDage.filter(d => !s.dage.includes(d)).map(ugedag).join(', ') }
  })
}

// Ordre 4441: de andre dagtyper som tryk under "Valget gælder": deres dage, hvor mange måltider der er valgt, og trinnet
// trykket fører til (det første uden valg, ellers dagtypens første trin, så valget kan rettes).
export function andreDagtyper(skridt = [], s) {
  const typer = [...new Set(skridt.map(x => x.dagtype))].filter(t => t !== s?.dagtype)
  return typer.map(dagtype => {
    const egne = skridt.filter(x => x.dagtype === dagtype)
    const valgt = egne.filter(x => x.valgt !== null).length
    const aaben = skridt.findIndex(x => x.dagtype === dagtype && x.valgt === null)
    const navne = egne.map(x => x.navn.toLocaleLowerCase('da-DK'))
    const maaltiderTekst = navne.length > 1 ? `${navne.slice(0, -1).join(', ')} og ${navne.at(-1)}` : navne[0]
    return { dagtype, dageTekst: egne[0].dageTekst, maaltiderTekst, valgt, antal: egne.length, faerdig: valgt === egne.length,
      trin: aaben >= 0 ? aaben : skridt.indexOf(egne[0]) }
  })
}

// Ordre 4449 og 4456: overskriften siger dagene med hele navne og dato ("Tirsdag 22., torsdag 24.: vælg aftensmad").
const FULDE = { søn: 'søndag', man: 'mandag', tir: 'tirsdag', ons: 'onsdag', tor: 'torsdag', fre: 'fredag', lør: 'lørdag' }
const stort = s => s.charAt(0).toLocaleUpperCase('da-DK') + s.slice(1)
// Ordre 4461: i morgen står først som "i morgen mandag 21.".
const iMorgen = (d, today) => today && d === plusDag(today, 1) ? 'i morgen ' : ''
export const dageMedDato = (dage, today) => dage.map(d => `${iMorgen(d, today)}${FULDE[ugedag(d)]} ${Number(d.slice(8, 10))}.`).join(', ')
// Ordre 4465: kort overskrift med verbum først ("Vælg morgenmad: i morgen man, ons, fre, søn"), så den højst fylder to linjer ved 390 px.
// Ordre 4483: er i morgen med, står den alene i overskriften ("Vælg aftensmad i morgen (lør)"), og de øvrige dage står derunder.
export const vaelgOverskrift = (s, today) => {
  const navn = s.navn.toLocaleLowerCase('da-DK'), imorgen = today && s.dage.find(d => d === plusDag(today, 1))
  return imorgen ? `Vælg ${navn} i morgen (${ugedag(imorgen)})` : `Vælg ${navn}: ${s.dage.map(d => dagChip(d, today)).join(', ')}`
}
// "også man, ons, fre"; står en ugedag flere gange, får den dato ("også søn 27.").
export function vaelgOgsaa(s, today) {
  const imorgen = today && plusDag(today, 1)
  if (!imorgen || !s.dage.includes(imorgen)) return ''
  const andre = s.dage.filter(d => d !== imorgen)
  if (!andre.length) return ''
  const gentaget = d => s.dage.filter(x => ugedag(x) === ugedag(d)).length > 1
  return `også ${andre.map(d => gentaget(d) ? `${ugedag(d)} ${Number(d.slice(8, 10))}.` : ugedag(d)).join(', ')}`
}
export const dagChip = (d, today) => `${iMorgen(d, today)}${ugedag(d)}`

// Ordre 4461 (4456s blindtest: vælgeren åbnede ikke på i morgen): vælgeren åbner på dagtypen med i morgen, ellers den
// første kommende dag med valg, og dér på første trin uden valg. Er den dagtype færdig, åbner den på første trin uden valg.
export function startTrin(skridt = [], today) {
  const fra = today ? plusDag(today, 1) : ''
  const dag = skridt.flatMap(s => s.dage).filter(d => d >= fra).sort()[0]
  const i = skridt.findIndex(s => s.dage.includes(dag) && s.valgt === null)
  return i >= 0 ? i : Math.max(0, skridt.findIndex(s => s.valgt === null))
}

// Ordre 4470 (4459s blindtest: ét valg gælder flere dage uden at atleten ser det): går måltidet igen på flere dage,
// vælger atleten "Alle dage med denne ret (...)" (standard, ingen ekstra tryk) eller kun dagtypens første kommende dag.
export const ALLE = 'alle', KUN = 'kun'
export const omfangTekster = (s, today) => ({ [ALLE]: `Alle dage med denne ret (${s.dageTekst})`,
  [KUN]: today && s.dage[0] === plusDag(today, 1) ? 'Kun i morgen' : `Kun ${FULDE[ugedag(s.dage[0])]}` })
export const omfangDage = (s, omfang = ALLE) => omfang === KUN ? s.dage.slice(0, 1) : s.dage
const omfangVersioner = (s, omfang = ALLE) => omfang === KUN ? s.versionIds.slice(0, 1) : s.versionIds

// Ordre 4449: beskeden efter et valg nævner næste trin; ligger det på andre dage, nævnes de.
// Ordre 4470: med dage siger den først, hvilke dage valget nu gælder ("Valgt og gemt til tir, tor, lør. Næste: frokost", 4482; 4488 sætter rettens navn foran).
// Ordre 4488 (4482 og 4483 blindtest): linjen nævner retten ("Laks valgt og gemt til i morgen (lør), alle dage: man, ons"),
// og i morgen står for sig før de øvrige dage; en ugedag, der står flere gange, får dato som i vaelgOgsaa.
export function gemtDage(dage, today) {
  const imorgen = today && plusDag(today, 1)
  const andre = dage.filter(d => d !== imorgen)
  const gentaget = d => dage.filter(x => ugedag(x) === ugedag(d)).length > 1
  const liste = andre.map(d => gentaget(d) ? `${ugedag(d)} ${Number(d.slice(8, 10))}.` : ugedag(d)).join(', ')
  if (andre.length === dage.length) return liste
  return andre.length ? `i morgen (${ugedag(imorgen)}), alle dage: ${liste}` : `i morgen (${ugedag(imorgen)})`
}
export function valgtBesked(s, naeste, dage, today, ret) {
  const navn = naeste?.navn.toLocaleLowerCase('da-DK')
  const til = naeste && naeste.dagtype !== s.dagtype ? ` til ${naeste.dageTekst}` : ''
  if (!dage) return naeste ? `Valgt og gemt, næste: ${navn}${til}` : 'Valgt og gemt'
  return `${ret ? `${ret} valgt` : 'Valgt'} og gemt til ${gemtDage(dage, today)}.${naeste ? ` Næste: ${navn}${til}` : ''}`
}

// Ordre 4441: efter et valg går atleten til næste trin uden valg (efter det nuværende, ellers før). Er alt valgt, går det
// som før ét trin frem, og efter sidste trin vises Færdig (-1).
export function naesteTrin(skridt = [], trin) {
  const aabne = skridt.map((x, i) => (x.valgt === null && i !== trin ? i : -1)).filter(i => i >= 0)
  if (aabne.length) return aabne.find(i => i > trin) ?? aabne[0]
  return trin + 1 < skridt.length ? trin + 1 : -1
}

// Ugen at vælge i: de seneste 7 dage med retter at vælge imellem (en sendt uge er 7 dage). Slutter den gamle uge i dag,
// er det den nye uge fra i morgen; er ugens første dag i dag eller før, er ugen startet (kanVaelge er falsk).
export function ugeDage(dage = [], alternativer = []) {
  const med = dage.filter(d => alternativer.some(a => a.version_id === d.versionId))
  if (!med.length) return []
  const sidst = med.map(d => d.date).sort().at(-1), fra = plusDag(sidst, -6)
  return med.filter(d => d.date >= fra).sort((a, b) => a.date.localeCompare(b.date))
}

// Ordre 4453 (Marc 18. dec. kl. 21:24: variation på dagen for atleten): atleten vælger til de kommende dage med retter at
// vælge imellem, også når coachen kun har aktiveret én dag i dags-editoren. I dag er låst (RLS låser hver dag, når den
// starter). Dagene tages fra den første kommende dag og 7 dage frem, så to ugers dagtyper ikke blandes.
// Ordre 4475 (4469 fund 1): er den første dag i morgen i en igangværende uge, og har næste uge (fra mandag) også retter,
// tages næste uge med til og med søndag, så i morgen kan vælges uanset ugedag, og næste uge ikke afkortes. Den
// igangværende uges dage får foerUge (næste uges mandag), så vaelgSkridt ikke blander de to ugers dagtyper.
export function kommendeDage(dage = [], alternativer = [], today) {
  const med = dage.filter(d => d.date > today && alternativer.some(a => a.version_id === d.versionId))
  if (!med.length) return []
  const foerste = med.map(d => d.date).sort()[0], mandag = naesteMandag(foerste)
  const toUger = foerste === plusDag(today, 1) && mandag !== foerste && med.some(d => d.date >= mandag)
  const til = plusDag(toUger ? mandag : foerste, 6)
  return med.filter(d => d.date <= til).sort((a, b) => a.date.localeCompare(b.date))
    .map(d => toUger && d.date < mandag ? { ...d, foerUge: mandag } : d)
}
// Mandagen efter date (date selv, hvis den er en mandag).
const naesteMandag = date => plusDag(date, (8 - new Date(date + 'T12:00:00Z').getUTCDay()) % 7)

// Ordre 4462: valgets dage, som Færdig viser dem (kommende dage med retter at vælge imellem). Indkøb på Kost i dag tæller
// som standard de samme dage. Ingen valg eller læsefejl giver [], og Indkøb bruger sit gamle standardvalg.
export async function valgetsDage({ client, athleteId, today }) {
  try {
    const uge = await laesNaesteUge({ client, athleteIds: athleteId ? [athleteId] : [], today })
    if (!uge) return []
    const dage = kommendeDage(uge.dage.filter(d => d.athleteId === athleteId), uge.alternativer, today)
    return vaelgSkridt(dage, uge.alternativer, uge.valg).length && kanVaelge(dage, today) ? dage.map(d => d.date) : []
  } catch { return [] }
}

export const alleValgt = skridt => skridt.length > 0 && skridt.every(s => s.valgt !== null)
// Valg kan ændres for hver dag, indtil dagen starter (RLS i 4424-migrationen låser hver dag, når den starter).
// 4453: mindst én kommende dag er nok; en hel uge kræves ikke længere.
export const kanVaelge = (dage, today) => dage.some(d => d.date > today)

const kortDato = date => `${ugedag(date)} ${date.slice(8, 10)}.${date.slice(5, 7)}.`
const helUge = dage => dage.length === 7 && dage[0].date === plusDag(dage.at(-1).date, -6)
// 4453: linjen siger, hvilke dage valget gælder. En hel sendt uge er "næste uge" som før.
export function vaelgLinje(dage = []) {
  if (!dage.length || helUge(dage)) return VAELG_LINJE
  // 4483: linjen siger startdag og antal dage, som Færdig.
  return dage.length === 1 ? `Vælg dine retter til ${kortDato(dage[0].date)}` : `Vælg dine retter fra ${kortDato(dage[0].date)} i ${dage.length} dage`
}
// Færdig: "N varer til ..." (hel uge: "næste uge, 21.12. til 27.12." som i 4434) og fra hvilken dato valget gælder.
export function faerdigTekst(dage = [], antal) {
  const d = x => `${x.slice(8, 10)}.${x.slice(5, 7)}.`
  const periode = helUge(dage) ? `næste uge, ${d(dage[0].date)} til ${d(dage.at(-1).date)}`
    : dage.length === 1 ? kortDato(dage[0].date) : `${dage.length} dage: ${dage.map(x => ugedag(x.date)).join(', ')} (${d(dage[0].date)} til ${d(dage.at(-1).date)}).`
  // Datoerne ender på punktum; sætningens eget punktum fordobles ikke.
  return `${antal} ${antal === 1 ? 'vare' : 'varer'} til ${periode} Lavet af dine valg. Valget gælder fra ${kortDato(dage[0].date)}`
}
// Færdig: de valgte retter pr. dag (uden valg står første ret, som i indkøbet), med ugedag og dato.
export const valgteRetter = (dage = [], alternativer = [], valg = []) => dage.map(d => {
  const egne = alternativer.filter(a => a.version_id === d.versionId)
  const retter = [...new Set(egne.map(a => a.maaltid_nr))].sort((a, b) => a - b).map(j => {
    const alts = egne.filter(a => a.maaltid_nr === j).sort((a, b) => a.alternativ_nr - b.alternativ_nr)
    const v = valg.find(x => x.version_id === d.versionId && x.maaltid_nr === j)
    const ret = alts.find(a => a.alternativ_nr === v?.alternativ_nr) ?? alts[0]
    return { maaltidNr: j, maaltid: d.meals?.[j]?.name ?? ret?.meal?.name ?? 'Måltid', navn: retNavn(ret?.meal) }
  })
  return { date: d.date, dag: kortDato(d.date), retter }
})

// Rækker til kost_valg_v1_valg, én pr. dag: valget gælder alle dage med samme dagtype, eller kun den første (4470).
export const valgRaekker = (skridt, nr, athleteId, omfang = ALLE) => omfangVersioner(skridt, omfang).map(version_id =>
  ({ version_id, maaltid_nr: skridt.maaltidNr, alternativ_nr: nr, athlete_id: athleteId }))

export function medNytValg(valg, skridt, nr, omfang = ALLE) {
  const ids = omfangVersioner(skridt, omfang)
  const andre = valg.filter(v => !(ids.includes(v.version_id) && v.maaltid_nr === skridt.maaltidNr))
  return [...andre, ...ids.map(version_id => ({ version_id, maaltid_nr: skridt.maaltidNr, alternativ_nr: nr }))]
}

// Indkøbslisten af valgene for hele ugen (uden valg: første ret). 4440: samme varer og samme linjer som Indkøb
// (sumApprovedShopping og shoppingLines), så antallet er det samme på knappen og i den færdige liste.
export function indkoebAfVaelg(dage, alternativer, valg) {
  const varer = new Map()
  for (const d of dage) for (const m of versionMedValg({ id: d.versionId, meals: d.meals }, alternativer, valg).meals)
    for (const { grams, food } of m.portions ?? []) {
      if (!food?.name) continue
      const key = foodKey({ ...food, source: food.source ?? {} }), for_ = varer.get(key)
      varer.set(key, { key, foodId: food.id, names: for_?.names ?? [food.name], preparation: food.preparation,
        source: food.source, grams: (for_?.grams ?? 0) + (Number(grams) || 0) })
    }
  return shoppingLines([...varer.values()]).flatMap(g => g.lines.map(l => ({ name: l.visning.navn, gram: Math.round(l.visning.gram), afdeling: g.afdeling })))
}

// Ønsker til coachen: fritekst ("Ønsk en ret"), ønskeretter og "Vil ikke have" pr. vare.
export function oenskeTekst(oensker = []) {
  const tekster = oensker.filter(o => o.slags === 'tekst' && o.tekst).map(o => o.tekst)
  const ret = oensker.filter(o => o.slags === 'ret' && Array.isArray(o.varer)).map(o => o.varer.slice(0, 3).join(', '))
  const vilIkke = oensker.filter(o => o.slags === 'vil_ikke' && Array.isArray(o.varer)).map(o => o.varer[0])
  return [[...tekster, ...ret].length && `ønsker ${[...tekster, ...ret].join('; ')}`, vilIkke.length && `vil ikke have ${vilIkke.join(', ')}`]
    .filter(Boolean).join(' · ')
}

const data = svar => { if (svar?.error || !Array.isArray(svar?.data)) throw Error('læsning'); return svar.data }

// Godkendte dage fra i dag med retter at vælge imellem. Læser først de nye alternativer (RLS: atleten ser kun egne
// godkendte, coachen sine atleters, oprettet de seneste 21 dage); uden alternativer læses intet mere, så Kost uden
// valg kun får én læsning ekstra. Kaster ved læsefejl.
// fra: første dato at tage med (coachens Kost-fane i 4436 tager også en igangværende uge med).
export async function laesNaesteUge({ client, athleteIds, today, fra = today }) {
  if (!client || !athleteIds?.length || !today) return null
  const tom = { dage: [], alternativer: [], valg: [] }
  const alle = data(await client.from('kost_valg_v1_alternativer').select('version_id,dagtype,maaltid_nr,alternativ_nr,meal')
    .gt('created_at', plusDag(today, -21) + 'T00:00:00Z').limit(3000))
  if (!alle.length) return tom
  const versions = data(await client.from('kostplan_v1_versions').select('id,plan_id,version_no,meals').in('id', [...new Set(alle.map(a => a.version_id))]).limit(500))
  if (!versions.length) return tom
  const plans = data(await client.from('kostplan_v1_plans').select('id,athlete_id,valid_from,status').in('id', [...new Set(versions.map(v => v.plan_id))])
    .in('athlete_id', athleteIds).eq('status', 'godkendt').limit(500)).filter(p => p.valid_from >= fra && p.valid_from <= plusDag(today, 13))
  if (!plans.length) return tom
  const ids = versions.filter(v => plans.some(p => p.id === v.plan_id)).map(v => v.id)
  const alternativer = alle.filter(a => ids.includes(a.version_id))
  const valg = data(await client.from('kost_valg_v1_valg').select('version_id,maaltid_nr,alternativ_nr').in('version_id', ids).limit(2000))
  // Én dag pr. atlet og dato: den nyeste version.
  const dage = new Map()
  for (const p of plans) for (const v of versions.filter(x => x.plan_id === p.id)) {
    const key = p.athlete_id + '|' + p.valid_from, tidl = dage.get(key)
    if (!tidl || v.version_no > tidl.versionNo)
      dage.set(key, { athleteId: p.athlete_id, date: p.valid_from, versionId: v.id, versionNo: v.version_no, meals: Array.isArray(v.meals) ? v.meals : [] })
  }
  return { dage: [...dage.values()].sort((a, b) => a.date.localeCompare(b.date)), alternativer, valg }
}

// 4462: når et valg er gemt, får lyttere besked (samme klient), så Indkøb på Kost i dag læser igen og tæller samme
// retter som Færdig. Kun i hukommelsen, som vedFaellesMaaltid (4170).
const valgLyttere = new Set()
export function vedValg(fn) { valgLyttere.add(fn); return () => { valgLyttere.delete(fn) } }

export async function gemValg(client, raekker) {
  const svar = await client.from('kost_valg_v1_valg').upsert(raekker, { onConflict: 'version_id,maaltid_nr' })
  if (svar?.error) throw Error('gem')
  for (const fn of [...valgLyttere]) { try { fn(client) } catch { /* listen kan stadig hentes igen med knappen */ } }
  return true
}

// Ordre 4447: højst MAKS_OENSKE_RETTER ønsker (fritekst og ønskeretter) og MAKS_VIL_IKKE "vil ikke have" pr. atlet.
// Ved loftet gemmes intet, og fejlen har teksten til atleten (e.loft).
export async function gemOenske(client, raekke) {
  const vilIkke = raekke?.slags === 'vil_ikke', slags = vilIkke ? ['vil_ikke'] : ['tekst', 'ret']
  const har = data(await client.from('kost_oensker_v1').select('slags').eq('athlete_id', raekke?.athlete_id).in('slags', slags))
  if (har.length >= (vilIkke ? MAKS_VIL_IKKE : MAKS_OENSKE_RETTER))
    throw Object.assign(Error('loft'), { loft: vilIkke ? `Du kan højst have ${MAKS_VIL_IKKE} varer under "vil ikke have". Fjern en vare først.` : OENSKE_LOFT })
  const svar = await client.from('kost_oensker_v1').insert(raekke)
  if (svar?.error) throw Error('gem')
  return true
}

export async function laesOensker(client, athleteIds) {
  return data(await client.from('kost_oensker_v1').select('athlete_id,slags,maaltid,varer,tekst,created_at').in('athlete_id', athleteIds)
    .order('created_at', { ascending: false }).limit(200))
}

// Dagsversionen med atletens valgte retter (I dag og Indkøb læser samme meals). Kan valgene ikke læses (fx før
// migrationen), er versionen uændret.
export async function medValg(client, version) {
  if (!client || !version?.id || !Array.isArray(version.meals)) return version
  try {
    const alternativer = data(await client.from('kost_valg_v1_alternativer').select('version_id,dagtype,maaltid_nr,alternativ_nr,meal').eq('version_id', version.id).limit(30))
    if (!alternativer.length) return version
    const valg = data(await client.from('kost_valg_v1_valg').select('version_id,maaltid_nr,alternativ_nr').eq('version_id', version.id).limit(10))
    return versionMedValg(version, alternativer, valg)
  } catch { return version }
}
