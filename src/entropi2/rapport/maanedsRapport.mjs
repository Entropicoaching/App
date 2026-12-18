// Ordre 4407 (Marc 18. dec.: "Atletens fremgangsrapport", månedlig rapport til atleten med e1RM og top sets,
// vægt, loggede pas og måltider). Ren læser for én atlet og én måned eller de sidste 4 uger.
// Genbruger appens regler: tunge sæt og Epley fra 4228 (aldrig "Pas lavet", regel 3285), vægtsnit fra
// 4285 (ugeVaegt, mindst 2 vejedage), pas fra sessionCounts og dagskvitteringer fra mealEvidence.
// Mangler data, står det i `mangler`; intet tal gættes.
import { HOVEDLOEFT_FAMILIER, hovedloeftFamilie, erAntagetSaet } from '../../exerciseProgress.js'
import { tungtSaet, tungere, kopenhavnDag } from '../session/fremgang/topSetFremgang.mjs'
import { ugeVaegt, VAEGT_MIN_DAGE } from '../nutrition/ugeVaegt.mjs'
import { sessionCounts } from '../u3/sessionCounts.mjs'
import { isDayReceipt } from '../../mealEvidence.mjs'
import { calendarDay, addCalendarDays } from '../../calendarDate.js'

export const MAX_HOEJDEPUNKTER = 3
// Under denne ændring (kg) fra start til slut kaldes vægten stabil.
export const STABIL_VAEGT_KG = 0.5
// Ordre 4413: kostplanens goal (kostplan_v1_versions); andet er ingen fase. Stævne findes ikke som goal.
export const FASER = ['cut', 'bulk', 'vedligehold']
const MAANEDER = ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december']

const kgTekst = v => (Math.round(v * 10) / 10).toLocaleString('da-DK', { maximumFractionDigits: 1 })
const fortegn = n => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${kgTekst(Math.abs(n))}`
const minDag = (a, b) => (a < b ? a : b)

// Perioden: hele måneden ('ÅÅÅÅ-MM', til og med i dag) eller de sidste 28 dage. Forrige periode ligger lige før.
export function rapportPeriode(maaned, today) {
  const idag = calendarDay(today)
  if (!idag) return null
  if (maaned == null) {
    const fra = addCalendarDays(idag, -27)
    return { fra, til: idag, label: 'de sidste 4 uger', foerOrd: 'de 4 uger før',
      forrige: { fra: addCalendarDays(fra, -28), til: addCalendarDays(fra, -1) } }
  }
  const m = typeof maaned === 'string' && /^(\d{4})-(0[1-9]|1[0-2])$/.exec(maaned)
  if (!m) return null
  const fra = `${maaned}-01`
  if (fra > idag) return null
  const naeste = m[2] === '12' ? `${Number(m[1]) + 1}-01-01` : `${m[1]}-${String(Number(m[2]) + 1).padStart(2, '0')}-01`
  const forrigeFra = m[2] === '01' ? `${Number(m[1]) - 1}-12-01` : `${m[1]}-${String(Number(m[2]) - 1).padStart(2, '0')}-01`
  return { fra, til: minDag(addCalendarDays(naeste, -1), idag), label: `${MAANEDER[Number(m[2]) - 1]} ${m[1]}`,
    foerOrd: 'måneden før', forrige: { fra: forrigeFra, til: addCalendarDays(fra, -1) } }
}

// Bedste top set (tungest, så flest reps) og bedste e1RM pr. hovedløft i en periode.
function loeftData(logs, now) {
  const pr = new Map()
  for (const row of Array.isArray(logs) ? logs : []) {
    const navn = row?.exercises?.name
    const familie = typeof navn === 'string' ? hovedloeftFamilie(navn) : null
    if (!familie) continue
    if (!pr.has(familie)) pr.set(familie, [])
    const saet = tungtSaet(row, navn)
    if (saet && saet.at <= now) pr.get(familie).push({ ...saet, dag: kopenhavnDag(saet.at) })
    else if (!saet && (row.antaget === true || erAntagetSaet(row)) && !row.skipped && !row._optimistic && Date.parse(row.logged_at) <= now)
      pr.get(familie).push({ antaget: true, dag: calendarDay(row.logged_at) })
  }
  return pr
}

function bedst(saet) {
  let top = null, e1rm = 0
  for (const s of saet) { if (tungere(s, top)) top = s; e1rm = Math.max(e1rm, s.e1rm) }
  return top ? { top: { weight: top.weight, reps: top.reps, dag: top.dag }, e1rm: Math.round(e1rm) } : null
}

function loeftRapport(logs, periode, now) {
  const inden = (s, p) => s.dag >= p.fra && s.dag <= p.til
  const data = loeftData(logs, now)
  return HOVEDLOEFT_FAMILIER.flatMap(({ key, label }) => {
    const alle = data.get(key) || []
    const maalte = alle.filter(s => !s.antaget)
    const nu = bedst(maalte.filter(s => inden(s, periode)))
    const foer = bedst(maalte.filter(s => inden(s, periode.forrige)))
    const antagne = alle.filter(s => s.antaget && inden(s, periode)).length
    if (!nu && !foer && !antagne) return []
    const tidligere = maalte.filter(s => s.dag < periode.fra)
    const rekord = !!nu && tidligere.length > 0 && nu.e1rm > Math.round(Math.max(...tidligere.map(s => s.e1rm)))
    const aendring = nu && foer ? { kg: Math.round((nu.top.weight - foer.top.weight) * 10) / 10, e1rm: nu.e1rm - foer.e1rm } : null
    let tekst = !nu ? `${label}: intet tungt sæt logget i perioden`
      : `${label}: top set ${kgTekst(nu.top.weight)} kg × ${nu.top.reps}, e1RM ${nu.e1rm} kg` +
        (aendring ? ` (${fortegn(aendring.kg)} kg og e1RM ${fortegn(aendring.e1rm)} kg mod ${periode.foerOrd})`
          : ` (intet at sammenligne med fra ${periode.foerOrd})`)
    if (antagne) tekst += `. ${antagne} sæt kun afkrydset som "Pas lavet" tæller ikke med`
    return [{ key, label, top: nu?.top || null, e1rm: nu?.e1rm ?? null, foer, aendring, rekord, antagne, tekst }]
  })
}

function vaegtRapport(vejninger, periode) {
  const dage = (Array.isArray(vejninger) ? vejninger : []).filter(r => typeof r?.date === 'string' && r.date >= periode.fra && r.date <= periode.til)
  const startTil = addCalendarDays(periode.fra, 6)
  if (startTil >= addCalendarDays(periode.til, -6))
    return { start: null, slut: null, aendring: null, tekst: null, mangler: 'Vægtændring kræver en periode på mindst 14 dage' }
  const start = ugeVaegt(dage, startTil), slut = ugeVaegt(dage, periode.til)
  if (start.days < VAEGT_MIN_DAGE || slut.days < VAEGT_MIN_DAGE || start.average === null || slut.average === null)
    return { start: null, slut: null, aendring: null, tekst: null,
      mangler: `Vægtændring kræver mindst ${VAEGT_MIN_DAGE} vejninger i periodens første og sidste 7 dage (der er ${start.days} og ${slut.days})` }
  // Ændringen regnes af de viste tal (én decimal), så start, slut og ændring altid passer sammen.
  const fra = Math.round(start.average * 10) / 10, til = Math.round(slut.average * 10) / 10
  const aendring = Math.round((til - fra) * 10) / 10
  const ord = aendring === 0 ? 'samme som ved start' : `${kgTekst(Math.abs(aendring))} kg ${aendring < 0 ? 'lavere' : 'højere'} end ved start`
  return { start: fra, slut: til, aendring, tekst: `Vægt: ${kgTekst(fra)} kg ved start og ${kgTekst(til)} kg ved slut, ${ord}` }
}

// Programuger der starter i perioden tælles hele ugen, dog højst til og med i dag.
function pasTal(weeks, logs, p, idag, now) {
  let planned = 0, done = 0, uger = 0, igang = false
  for (const week of Array.isArray(weeks) ? weeks : []) {
    const start = calendarDay(week?.start_date)
    if (!start || start < p.fra || start > p.til) continue
    const slut = addCalendarDays(start, 6)
    const c = sessionCounts(week, logs, { today: minDag(idag, slut), now: new Date(now) })
    if (c.planned === null || c.done === null) continue
    planned += c.planned; done += c.done; uger++
    if (slut >= idag) igang = true
  }
  return uger ? { planned, done, uger, igang } : null
}

function kostRapport(kost, periode) {
  const dage = new Set((Array.isArray(kost) ? kost : [])
    .filter(r => typeof r?.meal === 'string' && r.meal.trim() && !isDayReceipt(r) && calendarDay(r.date) && r.date >= periode.fra && r.date <= periode.til)
    .map(r => r.date))
  const iAlt = (Date.parse(periode.til) - Date.parse(periode.fra)) / 86400000 + 1
  return { dage: dage.size, iAlt, tekst: dage.size ? `Kost logget ${dage.size} af ${iAlt} dage` : null }
}

// logs: exercise_logs med exercises(name); weeks: programuger { start_date, sessions }; vejninger: én pr. dag
// ({ date, weight }); kost: meal_logs ({ date, meal }); kostBruges: om atleten har kost i appen;
// fase: kostplanens goal ('cut', 'bulk', 'vedligehold') eller intet; maaned: 'ÅÅÅÅ-MM' eller intet (sidste 4 uger).
export function maanedsRapport({ logs = [], weeks = [], vejninger = [], kost = [], kostBruges = false, fase = null,
  maaned = null, today, now = Date.now() } = {}) {
  const idag = calendarDay(today ?? (Number.isFinite(now) ? kopenhavnDag(now) : null))
  const periode = idag && rapportPeriode(maaned, idag)
  if (!periode || !Number.isFinite(now)) return null
  const mangler = []
  const loeft = loeftRapport(logs, periode, now)
  if (!loeft.some(l => l.top)) mangler.push('Ingen tunge sæt i squat, bænkpres eller dødløft logget i perioden')

  const vaegt = { ...vaegtRapport(vejninger, periode), fase: FASER.includes(fase) ? fase : null }
  if (vaegt.mangler) mangler.push(vaegt.mangler)

  const nuPas = pasTal(weeks, logs, periode, idag, now), foerPas = pasTal(weeks, logs, periode.forrige, idag, now)
  const pas = nuPas && { ...nuPas, foer: foerPas ? foerPas.done : null,
    tekst: `Pas logget: ${nuPas.done} af ${nuPas.planned} planlagte${nuPas.igang ? ' (ugen er ikke slut endnu)' : ''}` }
  if (!pas) mangler.push('Ingen programuger i perioden, så pas kan ikke tælles')

  let kost2 = null
  if (kostBruges) {
    kost2 = kostRapport(kost, periode)
    if (!kost2.dage) mangler.push('Ingen måltider logget i perioden')
  }

  // Højdepunkter efter faste regler, i denne rækkefølge: ny rekord, pas, stabil vægt i fase.
  const hoejdepunkter = []
  for (const l of loeft) if (l.rekord) hoejdepunkter.push({ type: 'rekord', key: l.key, tekst: `Ny rekord i ${l.label.toLowerCase()}: e1RM ${l.e1rm} kg` })
  if (pas && pas.planned > 0 && pas.done === pas.planned && !pas.igang)
    hoejdepunkter.push({ type: 'pas', tekst: `Alle ${pas.planned} planlagte pas logget` })
  else if (pas && pas.foer !== null && pas.done > pas.foer)
    hoejdepunkter.push({ type: 'pas', tekst: `Flere pas end ${periode.foerOrd}: ${pas.done} mod ${pas.foer}` })
  // 4413: i cut og bulk siges ændringen kun, når den går mindst STABIL_VAEGT_KG i fasens retning.
  const a = vaegt.aendring
  if (a !== null && vaegt.fase === 'vedligehold' && Math.abs(a) < STABIL_VAEGT_KG)
    hoejdepunkter.push({ type: 'vaegt', tekst: `Vægten holdt stabil i vedligehold: ${a === 0 ? 'samme som ved start' : `${fortegn(a)} kg på perioden`}` })
  else if (a !== null && (vaegt.fase === 'cut' ? a <= -STABIL_VAEGT_KG : vaegt.fase === 'bulk' && a >= STABIL_VAEGT_KG))
    hoejdepunkter.push({ type: 'vaegt', tekst: `Vægten gik ${kgTekst(Math.abs(a))} kg ${a < 0 ? 'ned' : 'op'} i ${vaegt.fase}, som fasen sigter mod` })

  return { periode: { fra: periode.fra, til: periode.til, label: periode.label }, forrige: periode.forrige,
    loeft, vaegt, pas, kost: kost2, hoejdepunkter: hoejdepunkter.slice(0, MAX_HOEJDEPUNKTER), mangler }
}
