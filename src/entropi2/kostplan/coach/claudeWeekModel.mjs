// U10b (ordre 115): coachens uge fra Claude. Læser forslagene (én plan pr. dag) fra de
// live kostplan_v1-tabeller med coachens egen klient og sender ugen med én godkendelse
// pr. dag. Databasen sætter selv planen til godkendt; atleten ser kun godkendte versioner.
// Kostmålet er athletes.kcal_target/protein_target. Planens total vises mod det, aldrig som nyt mål.
import { createPlanSnapshot, summarizePlanSnapshot } from '../planSnapshot.mjs'
import { medMikronaering } from '../ugeMikronaering.mjs'
import { day, identifier } from './model.mjs'
import { gaeldende, gaeldendeFoerst, arkiverAeldreGodkendte } from '../gaeldendePlan.mjs'
import { friFraBasis, friProcent, medFriPct, FRI_NIVEAUER } from '../friPulje.mjs'
import { aftenRegel, AFTEN_ANDEL_MIN, FOER_KL16_MAX } from '../maaltidsRegler.mjs'

const PLANS = 'kostplan_v1_plans', VERSIONS = 'kostplan_v1_versions', APPROVALS = 'kostplan_v1_approvals', SEEN = 'kostplan_v1_seen'
export const MAKS_AFVIGELSE_PROCENT = 10
// Ordre 4243: coachens råd gemmes ikke længere, men uger gemt før 4232 har det i teksten. Ingen læser (familie eller coach) får det med.
export const FOERSTE_UGE_RAAD = 'Ret dagene og send ugen.'
// Kun første uge (kopier af en uge har rådet i sin begrundelse med vilje).
export const FOERSTE_UGE = 'Første uge ud fra kostønskerne'
export const udenRaad = t => (typeof t === 'string' && t.startsWith(FOERSTE_UGE) ? t.replace(` ${FOERSTE_UGE_RAAD}`, '') : t)
// Begrundelsen, planAdapter.activate skriver på en dag, coachen har rettet i hånden.
export const MANUEL_BEGRUNDELSE = 'Coachen har gennemgået og aktiveret den lokale dagsplan.'
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
export const plusDage = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)
const fail = () => { throw Error('Ugen fra Claude kunne ikke læses.') }
const rows = result => {
  if (!result || result.error || !Array.isArray(result.data) || result.data.length >= 501) fail()
  return result.data
}
const kort = new Intl.DateTimeFormat('da-DK', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
export const dagNavn = date => kort.format(new Date(`${date}T12:00:00Z`))
const tal = value => new Intl.NumberFormat('da-DK', { maximumFractionDigits: 0 }).format(value)
const kbh = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit' })
const sendtDag = value => { const ms = Date.parse(value); return Number.isFinite(ms) ? kbh.format(new Date(ms)) : null }
const positiv = value => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null

// Arkiverede planer kan ikke godkendes og indgår ikke.
const planer = (plans, versions, approvals, athlete) =>
  plans.filter(p => p.athlete_id === athlete.id && uuid(p.id) && day(p.valid_from) && p.status !== 'arkiveret').map(p => {
    const own = versions.filter(v => v.plan_id === p.id).sort((a, b) => b.version_no - a.version_no)
    const latest = own[0]
    if (!latest) return null
    const ownApprovals = approvals.filter(a => a.plan_id === p.id && own.some(v => v.id === a.version_id))
    const latestApproval = ownApprovals.find(a => a.version_id === latest.id)
    // Et forslag fra Claude genkendes på sin første version: samme begrundelse og grundlagsdato for hele ugen.
    const first = own.at(-1)
    return { plan: p, latest, batch: JSON.stringify([first.rationale ?? null, first.basis_as_of ?? null]),
      sent: Boolean(latestApproval), everSent: ownApprovals.length > 0,
      sentOn: latestApproval ? sendtDag(latestApproval.approved_at) : null,
      sentAt: latestApproval ? Date.parse(latestApproval.approved_at) : NaN, createdAt: Date.parse(latest.created_at),
      godkendt: latestApproval?.approved_at ?? null }
  }).filter(Boolean)
// 4416: samme vælger som atletens Kost (gaeldendePlan.mjs): senest gældende dato, derefter senest godkendt.
const noegle = x => ({ fra: x.latest.effective_from, godkendt: x.godkendt })

// Ugerne er 7 dage i træk fra samme forslag. Enkeltdagsplaner (fx en manuel aktivering) er ingen uge.
// 3434: starter et løb ved læsevinduets første dag (from), kan forslagets første dage være skåret
// væk. Så regnes ugerne bagfra fra løbets sidste dag, så et forslag på flere uger beholder sine uger.
// 3834: to forslag med samme startdag (fx en kopi, hvor det gamle udkast ikke blev arkiveret) viser det nyeste.
const weekDates = w => Array.from({ length: 7 }, (_, i) => plusDage(w.start, i))
function ugerAf(perPlan, from) {
  const weeks = []
  for (const batch of new Set(perPlan.map(x => x.batch))) {
    const own = perPlan.filter(x => x.batch === batch)
    const dates = [...new Set(own.map(x => x.plan.valid_from))].sort()
    const nyest = Math.max(...own.map(x => x.createdAt).filter(Number.isFinite), -Infinity)
    for (let i = 0; i < dates.length; i++) {
      if (i && dates[i - 1] === plusDage(dates[i], -1)) continue
      let n = 1
      while (dates.includes(plusDage(dates[i], n))) n++
      const skaaret = day(from) && dates[i] <= from ? n % 7 : 0
      for (let k = skaaret; k + 7 <= n; k += 7) weeks.push({ batch, start: plusDage(dates[i], k), nyest })
    }
  }
  return weeks.sort((a, b) => a.start.localeCompare(b.start) || b.nyest - a.nyest)
}

// 3834: "Start fra sidste uge". Kilden er den seneste uge, hvor alle 7 dage er hos atleten; pr. dag den seneste
// godkendelse (den atleten ser). Målet er ugen efter, så længe den ikke er forbi. Er alle målets dage allerede
// sendt, er der intet at starte. drafts tæller målets usendte planer, som kun erstattes efter coachens ja.
export function copyModel({ plans = [], versions = [], approvals = [], athlete, today, from = null }) {
  if (!identifier(athlete?.id) || !day(today)) fail()
  const perPlan = planer(plans, versions, approvals, athlete)
  const hosAtlet = date => gaeldende(perPlan.filter(x => x.sent && x.plan.valid_from === date), noegle).valgt
  const kilde = ugerAf(perPlan, from).filter(w => weekDates(w).every(hosAtlet)).at(-1)
  if (!kilde) return null
  const start = plusDage(kilde.start, 7)
  const dates = weekDates({ start })
  if (dates[6] < today || dates.every(hosAtlet)) return null
  // Kun planer, der aldrig har været hos atleten, kan arkiveres; en arkiveret godkendt plan forsvinder hos atleten.
  const drafts = perPlan.filter(x => !x.everSent && x.plan.status === 'forslag' && dates.includes(x.plan.valid_from))
  return { source: { start: kilde.start, end: plusDage(kilde.start, 6) }, start, end: dates[6],
    days: dates.map(date => ({ date, from: hosAtlet(plusDage(date, -7)).latest.id })),
    drafts: new Set(drafts.map(x => x.plan.valid_from)).size, draftPlanIds: drafts.map(x => x.plan.id) }
}

// Ren model: rækkerne fra de tre tabeller bliver til 7 dage, status og en låsegrund.
export function weekModel({ plans = [], versions = [], approvals = [], seen = null, athlete, today, start: fixedStart, from = null }) {
  if (!identifier(athlete?.id) || !day(today)) fail()
  const targets = { kcal: positiv(Number(athlete.kcal_target)), protein: positiv(Number(athlete.protein_target)) }
  const perPlan = planer(plans, versions, approvals, athlete)
  const weeks = ugerAf(perPlan, from)
  const hosAtlet = date => gaeldende(perPlan.filter(x => x.sent && x.plan.valid_from === date), noegle).valgt
  const inWeek = (w, date) => perPlan.filter(x => x.batch === w.batch && x.plan.valid_from === date)
  const pick = (w, date) => {
    // Én plan pr. dato i ugen. Står der flere, vinder et usendt forslag, ellers den nyest sendte.
    const candidates = inWeek(w, date)
      .sort((a, b) => Number(a.sent) - Number(b.sent) || gaeldendeFoerst(noegle(a), noegle(b)))
    // 3442: en dag, coachen har rettet og aktiveret i hånden ("Ret denne dag"), efter at forslaget blev skrevet,
    // er hos atleten. Forslaget samme dato må ikke godkendes oven i den, for den seneste godkendelse vinder.
    // Et nyere forslag (skrevet efter rettelsen) kan stadig sendes. Ukendt tid regnes som før rettelsen.
    const draft = candidates[0] && !candidates[0].sent ? candidates[0] : null
    const manual = draft ? gaeldende(perPlan.filter(x => x.batch !== w.batch && x.plan.valid_from === date && x.sent
      && !(x.sentAt <= draft.createdAt)), noegle).valgt
      // 4198: en sendt dag, coachen har rettet bagefter, viser rettelsen (den seneste godkendelse er den, atleten ser).
      // 4416: det gælder enhver senere sending af samme dag, ikke kun Ret denne dag; kun rettelsen hedder manuel.
      : candidates[0] ? hosAtlet(date) : null
    const nyere = !draft && manual && manual !== candidates[0] ? manual : null
    if (!draft) return { draft, manual: nyere?.latest.rationale === MANUEL_BEGRUNDELSE ? nyere : null, chosen: nyere ?? candidates[0] }
    return { draft, manual, chosen: manual ?? candidates[0] }
  }
  // 3474: en rettet dag er hos atleten og gør ikke ugen usendt.
  const unsentWeek = w => weekDates(w).some(d => { const { draft, manual } = pick(w, d); return draft && !manual })
  const hosAtletDage = w => weekDates(w).filter(d => hosAtlet(d)?.batch === w.batch).length
  // Den tidligste uge med noget at sende, som ikke er helt forbi; ellers den nyeste sendte uge.
  const current = w => plusDage(w.start, 6) >= today
  const chosenWeek = day(fixedStart) ? weeks.find(w => w.start === fixedStart)
    : weeks.find(w => unsentWeek(w) && current(w)) ?? weeks.filter(w => !unsentWeek(w) && current(w))
      // 4416: to sendinger med samme startdag: den uge, atleten ser (flest dage hos atleten, så nyeste).
      .sort((a, b) => a.start.localeCompare(b.start) || hosAtletDage(a) - hosAtletDage(b) || a.nyest - b.nyest).at(-1)
  // 3417: en uge, der er gået uden at blive sendt, siges til coachen i stedet for at forsvinde.
  // Er en dag sendt i en anden udgave, tæller ugen ikke som glemt.
  const sentDates = new Set(perPlan.filter(x => x.sent).map(x => x.plan.valid_from))
  const glemt = weeks.filter(w => !current(w) && weekDates(w).every(d => !sentDates.has(d))).at(-1)
  const missed = glemt ? { start: glemt.start, end: plusDage(glemt.start, 6) } : null
  if (!chosenWeek) return { state: 'empty', targets, missed }
  const start = chosenWeek.start
  const dates = Array.from({ length: 7 }, (_, i) => plusDage(start, i))
  const days = dates.map(date => {
    const { manual, chosen } = pick(chosenWeek, date)
    if (!chosen) return { date, label: dagNavn(date), state: 'mangler', meals: [], mealCount: 0, kcal: null, protein: null }
    let meals = [], summary = null, unreadable = false, foods = []
    try {
      const snapshot = createPlanSnapshot(chosen.latest)
      meals = snapshot.meals.map(meal => ({ name: meal.name,
        portions: meal.portions.map(p => ({ name: p.food.name, grams: p.grams, foodId: p.food.id })) }))
      // 4198: de gemte fødevarer (næring pr. 100 g), så "Ret denne dag" regner ud fra dagens egne tal.
      foods = snapshot.meals.map(meal => meal.portions.map(p => p.food))
      if (meals.length) summary = summarizePlanSnapshot(snapshot).nutrients
    } catch { meals = []; summary = null; unreadable = true }
    return { date, label: dagNavn(date), planId: chosen.plan.id, versionId: chosen.latest.id,
      versionNo: chosen.latest.version_no, rationale: manual ? null : udenRaad(chosen.latest.rationale) ?? null, manual: Boolean(manual),
      state: chosen.sent ? 'sendt' : unreadable ? 'ulaeselig' : chosen.everSent ? 'aendret' : 'udkast', sentOn: chosen.sentOn, unreadable,
      meals, mealCount: meals.length,
      // 4198: "Ret denne dag" gemmer dagen med samme mål, intensitet og portionsråd som den viste version.
      foods, goal: chosen.latest.goal ?? null, intensity: chosen.latest.intensity ?? null, portionGuidance: chosen.latest.portion_guidance ?? null,
      seenOn: chosen.sent && Array.isArray(seen) ? seen.filter(r => r.version_id === chosen.latest.id).map(r => sendtDag(r.seen_at)).filter(Boolean).sort().at(-1) ?? null : null,
      friPct: friFraBasis(chosen.latest.calculation_basis),
      kcal: summary?.energyKcal?.value ?? null, protein: summary?.proteinG?.value ?? null }
  })
  const afvig = (value, target) => value === null || target === null ? null : Math.abs(value - target) / target * 100
  for (const d of days) {
    const procent = [afvig(d.kcal, targets.kcal), afvig(d.protein, targets.protein)]
    d.deviation = procent.includes(null) ? null : Math.max(...procent)
    d.ok = d.state !== 'mangler' && d.mealCount > 0 && d.deviation !== null && d.deviation <= MAKS_AFVIGELSE_PROCENT
  }
  // Delvist sendt (fx en afbrudt sending) er stadig et udkast; ændret efter sending kræver en nyere version.
  const status = days.every(d => d.state === 'sendt') ? 'sendt' : days.some(d => d.state === 'aendret') ? 'aendret' : 'udkast'
  const sentOn = status === 'sendt' ? days.map(d => d.sentOn).sort().at(-1) : null
  const rationale = days.find(d => d.rationale)?.rationale ?? null
  // Set-mærket: kun for en sendt uge og kun når set-tabellen kunne læses (ellers vises intet).
  const seenDays = days.filter(d => d.seenOn).length
  const seenState = status !== 'sendt' || !Array.isArray(seen) ? null : seenDays === 7 ? 'set' : seenDays ? 'delvist' : 'ikke'
  const seenOn = seenState && seenDays ? days.map(d => d.seenOn).filter(Boolean).sort().at(-1) : null
  // 2137: ugens niveau; null når dagene er blandede (fx en afbrudt ændring).
  const planDays = days.filter(d => d.state !== 'mangler' && !d.manual)
  const friPct = planDays.length && planDays.every(d => d.friPct === planDays[0].friPct) ? planDays[0].friPct : null
  return { state: 'ready', status, sentOn, friPct, missed, seen: seenState, seenDays, seenOn, start, end: dates[6], days, targets, rationale,
    lock: status === 'sendt' ? null : lockReason(days, targets) }
}

// Én linje, der siger hvorfor knappen er låst. Null betyder, at ugen kan sendes.
export function lockReason(allDays, targets) {
  // 3442: en rettet dag er allerede hos atleten og sendes ikke; den låser ikke resten af ugen.
  const days = allDays.filter(d => !d.manual)
  const missing = days.find(d => d.state === 'mangler')
  if (missing) return `${missing.label} mangler en plan.`
  const unreadable = days.find(d => d.state === 'ulaeselig')
  if (unreadable) return `${unreadable.label} kan ikke læses.`
  const empty = days.find(d => d.mealCount === 0)
  if (empty) return `${empty.label} har 0 måltider.`
  if (targets.kcal === null || targets.protein === null) return 'Atleten mangler et kostmål.'
  const off = days.find(d => d.deviation === null || d.deviation > MAKS_AFVIGELSE_PROCENT)
  if (off) return off.deviation === null ? `${off.label} kan ikke regnes ud.`
    : `${off.label} afviger ${tal(off.deviation)} % fra målet.`
  return null
}

async function readRows(client, athleteId, today) {
  const from = plusDage(today, -13)
  const plans = rows(await client.from(PLANS).select('id,athlete_id,valid_from,status')
    .eq('athlete_id', athleteId).gte('valid_from', from).order('valid_from', { ascending: true }).limit(501))
  if (!plans.length) return { plans, versions: [], approvals: [], seen: null, from }
  const ids = plans.map(p => p.id)
  const versions = rows(await client.from(VERSIONS)
    .select('id,plan_id,version_no,effective_from,basis_as_of,rationale,goal,intensity,meals,calculation_basis,portion_guidance,created_at').in('plan_id', ids).limit(501))
  const approvals = rows(await client.from(APPROVALS)
    .select('version_id,plan_id,athlete_id,approved_at,approval_kind').in('plan_id', ids).eq('athlete_id', athleteId).limit(501))
  // Set-tabellen er ny (U10f). Mangler den eller svarer den med fejl, vises intet Set-mærke, og ugen læses som før.
  const seenResult = versions.length ? await client.from(SEEN).select('version_id,athlete_id,seen_at')
    .in('version_id', versions.map(v => v.id)).eq('athlete_id', athleteId).limit(501) : null
  const seen = seenResult && !seenResult.error && Array.isArray(seenResult.data) && seenResult.data.length < 501 ? seenResult.data : null
  return { plans, versions, approvals, seen, from }
}

async function laesUge({ client, athlete, today, start }) {
  if (typeof client?.from !== 'function' || !identifier(athlete?.id) || !day(today)) fail()
  const rows = await readRows(client, athlete.id, today)
  // U10d: mikronæring fra de samme versioner, som ugen viser.
  return { week: { ...medMikronaering(weekModel({ ...rows, athlete, today, start }), rows.versions, athlete), copy: copyModel({ ...rows, athlete, today }) },
    versions: rows.versions }
}
export const readClaudeWeek = async options => (await laesUge(options)).week

// 3834: "Start fra sidste uge" skriver samme rækker som Claudes uge: én plan pr. dag (forslag) med version 1,
// datoerne én uge frem. Der godkendes intet, så atleten ser intet, før coachen trykker "Send uge".
// Usendte udkast i målugen erstattes kun med overwrite: true; de arkiveres først, når kopien står.
export const kopiBegrundelse = copy => `Kopi af ugen ${dagNavn(copy.source.start)} til ${dagNavn(copy.source.end)} Ret dagene og send ugen.`
export async function copyLastWeek({ client, athlete, today, shown, overwrite = false }) {
  if (typeof client?.from !== 'function' || !identifier(athlete?.id) || !day(today)) fail()
  const data = await readRows(client, athlete.id, today)
  const copy = copyModel({ ...data, athlete, today })
  if (!copy || copy.start !== shown?.start || copy.source.start !== shown.source?.start) throw Error('Ugerne er ændret. Se dem igen, før du kopierer.')
  if (copy.drafts && overwrite !== true) throw Error('Ugen har allerede et udkast. Bekræft, før det erstattes.')
  const id = () => { const value = globalThis.crypto.randomUUID(); if (!uuid(value)) fail(); return value }
  const rationale = kopiBegrundelse(copy), nye = []
  for (const d of copy.days) {
    const src = data.versions.find(v => v.id === d.from)
    const planId = id()
    const plan = await client.from(PLANS).insert({ id: planId, athlete_id: athlete.id, valid_from: d.date }).select('id')
    if (plan?.error) throw Error('Ugen blev ikke kopieret helt. Prøv igen.')
    const versionId = id()
    nye.push(versionId)
    const version = await client.from(VERSIONS).insert({ id: versionId, plan_id: planId, version_no: 1, effective_from: d.date,
      basis_as_of: copy.start, calculation_basis: src.calculation_basis, rationale, goal: src.goal, intensity: src.intensity,
      meals: src.meals, portion_guidance: src.portion_guidance ?? null }).select('id')
    if (version?.error) throw Error('Ugen blev ikke kopieret helt. Prøv igen.')
  }
  for (const planId of copy.draftPlanIds) {
    const result = await client.from(PLANS).update({ status: 'arkiveret' }).eq('id', planId).select('id')
    if (result?.error) throw Error('Det gamle udkast blev ikke erstattet. Hent ugen igen.')
  }
  const week = await readClaudeWeek({ client, athlete, today, start: copy.start })
  if (week.state !== 'ready' || week.status !== 'udkast' || week.days.some((d, i) => d.versionId !== nye[i]))
    throw Error('Kopien blev ikke bekræftet. Hent ugen igen.')
  return { week }
}

// 4471: coachens linje før afsendelse: hvor mange retter atleten kan vælge mellem, regnet af de samme rækker som "Send uge"
// skriver. Hentes først, når ugen er et usendt udkast. Uden tabeller, uden retter eller ved fejl: null (intet vises).
export async function claudeValgLinje({ client, athlete, today, shown }) {
  try {
    if (shown?.state !== 'ready' || shown.status === 'sendt' || shown.lock) return null
    const { week: fresh, versions } = await laesUge({ client, athlete, today, start: shown.start })
    const m = await import('./claudeValg4444.mjs')
    return m.valgLinje(await m.claudeUgeRaekker({ client, athleteId: athlete.id, days: fresh.days.filter(d => d.state !== 'sendt'),
      targets: fresh.targets, versions: versions.filter(v => fresh.days.some(d => d.versionId === v.id)) }))
  } catch { return null }
}

// 4486: aftenreglen (4417/4431) målt på de dage, "Send uge" sender, med dagens egne gemte fødevarer. Kun læsning; ugen
// ændres aldrig. tekst er linjen over knappen, brud de dage, der bryder reglen. Ingen dag at måle: null.
export function aftenLinje(week) {
  if (week?.state !== 'ready' || week.status === 'sendt') return null
  const maalt = week.days.filter(d => d.state !== 'sendt' && d.mealCount > 0).map(d => {
    const kcal = d.meals.map((meal, mi) => meal.portions.reduce((sum, p, pi) => {
      const k = d.foods?.[mi]?.[pi]?.nutrientsPer100g?.energyKcal
      return sum + (Number.isFinite(k) ? k * p.grams / 100 : NaN)
    }, 0))
    return kcal.every(Number.isFinite) ? { d, ...aftenRegel(d.meals.map((meal, i) => ({ name: meal.name, kcal: kcal[i] }))) } : null
  }).filter(x => x && x.efter !== null)
  if (!maalt.length) return null
  const pct = x => Math.floor(x * 100)
  const flest = Math.max(...maalt.map(x => x.foer))
  return { tekst: `Aften: mindst ${pct(Math.min(...maalt.map(x => x.efter)))} % efter kl. 16, højst ${flest} ${flest === 1 ? 'måltid' : 'måltider'} før kl. 16`,
    brud: maalt.filter(x => !x.ok).map(({ d, efter, foer }) => ({ date: d.date, tekst: `${d.label}: ${[
      foer > FOER_KL16_MAX && `${foer} måltider før kl. 16`, efter < AFTEN_ANDEL_MIN && `${pct(efter)} % efter kl. 16`].filter(Boolean).join(', ')}` })) }
}

// "Send uge": én godkendelse pr. dag med seneste version. Ugen læses igen først, så
// en ændret version aldrig godkendes blindt. Bagefter kontrolleres netop de viste 7 dage.
export async function sendClaudeWeek({ client, athlete, today, shown }) {
  const { week: fresh, versions } = await laesUge({ client, athlete, today })
  if (fresh.state !== 'ready' || shown?.state !== 'ready' || fresh.start !== shown.start
    || fresh.days.some((d, i) => d.versionId !== shown.days[i]?.versionId)) throw Error('Ugen er ændret. Se den igen, før du sender.')
  if (fresh.lock) throw Error(fresh.lock)
  const sendte = fresh.days.filter(d => d.state !== 'sendt')
  // 4444: atletens 2 til 3 retter pr. måltid, mens planerne er forslag (før godkendelserne). Kun ugens egne versioner
  // er indkøbet. Uden tabellerne eller ved fejl sendes ugen som før; valget stopper aldrig afsendelsen.
  // Hentes først ved afsendelse, så retgeneratoren ikke kommer med i coachens start (4398).
  const gemClaudeValg = await import('./claudeValg4444.mjs').then(m => m.gemClaudeValg, () => async () => 'fejl')
  await gemClaudeValg({ client, athleteId: athlete.id, days: sendte, targets: fresh.targets,
    versions: versions.filter(v => fresh.days.some(d => d.versionId === v.id)) })
  for (const d of sendte) {
    const result = await client.from(APPROVALS).insert({ version_id: d.versionId, approval_kind: 'coach' }).select('version_id')
    // 23505: godkendelsen findes allerede (fx et tidligere svar, der gik tabt). Den tæller.
    if (result?.error && result.error.code !== '23505') throw Error('Ugen kunne ikke sendes. Prøv igen.')
  }
  // 4416: én gældende plan pr. dag. Ældre godkendte planer for de sendte dage arkiveres, så atlet, indkøb og coach
  // ser den samme uge. Databasens trigger gør det samme i transaktionen, når migrationen er kørt.
  await arkiverAeldreGodkendte({ client, athleteId: athlete.id, beholdt: sendte.map(d => ({ planId: d.planId, date: d.date }))
  }).catch(() => { throw Error('Ugen er sendt, men en ældre uge blev ikke lagt væk. Prøv igen.') })
  const sent = await readClaudeWeek({ client, athlete, today, start: fresh.start })
  if (sent.status !== 'sendt' || sent.days.some((d, i) => d.versionId !== fresh.days[i].versionId))
    throw Error('Ugen blev ikke bekræftet som sendt. Prøv igen.')
  return { sent }
}

// 2137: coachen sætter ugens fri pulje (0, 10, 15, 20 eller 30 %) før afsendelse. Niveauet ligger i
// versionens calculation_basis.fri_pct, og en ny version pr. dag (samme måltider) bærer det, så ingen
// sendt version ændres. Ugen læses igen først; en ændret uge afvises. Allerede rette dage springes over.
export async function setClaudeWeekFri({ client, athlete, today, shown, pct }) {
  if (!FRI_NIVEAUER.includes(Number(pct))) throw Error('Vælg 0, 10, 15, 20 eller 30 %.')
  const fri = friProcent(Number(pct))
  if (typeof client?.from !== 'function' || !identifier(athlete?.id) || !day(today)) fail()
  if (shown?.state !== 'ready' || shown.status === 'sendt') throw Error('Niveauet kan kun sættes, før ugen er sendt.')
  const data = await readRows(client, athlete.id, today)
  const fresh = weekModel({ ...data, athlete, today, start: shown.start })
  if (fresh.state !== 'ready' || fresh.days.some((d, i) => d.versionId !== shown.days[i]?.versionId)) throw Error('Ugen er ændret. Se den igen, før du ændrer niveauet.')
  for (const d of fresh.days.filter(d => d.versionId && !d.manual && d.friPct !== fri)) {
    const latest = data.versions.find(v => v.id === d.versionId)
    const result = await client.from(VERSIONS).insert({ plan_id: latest.plan_id, version_no: latest.version_no + 1,
      effective_from: latest.effective_from, basis_as_of: latest.basis_as_of, calculation_basis: medFriPct(latest.calculation_basis, fri),
      rationale: latest.rationale, goal: latest.goal, intensity: latest.intensity, meals: latest.meals,
      portion_guidance: latest.portion_guidance ?? null }).select('id')
    if (result?.error) throw Error('Niveauet blev ikke gemt for alle dage. Prøv igen.')
  }
  const after = await readClaudeWeek({ client, athlete, today, start: fresh.start })
  if (after.friPct !== fri) throw Error('Niveauet blev ikke bekræftet. Prøv igen.')
  return { week: after }
}
