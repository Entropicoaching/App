import { antalOrd } from '../antalOrd.mjs'
import { createElement as h } from 'react'
import { weeklyReportModel, hasWeeklyReportData } from './weeklyReportModel.mjs'

const displayDate = day => day.split('-').reverse().join('.')

// Ordre 3133: en klient oprettet inde i de 7 dage tælles kun fra sin første dag, som kostlinjen (3067).
const kostNaevner = ({ startDay, day } = {}) => {
  const dato = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? Date.parse(`${v}T00:00:00Z`) : NaN
  const dage = (dato(day) - dato(startDay)) / 86400000 + 1
  return Number.isInteger(dage) && dage >= 1 && dage < 7 ? dage : 7
}
// Ordre 3321: pas markeret lavet uden log nævnes kun når der er nogen.
const antagneTekst = t => (t.antagnePas > 0 ? ` (${t.antagnePas} markeret lavet uden log)` : '') +
  (t.ikkeLavetPas > 0 ? ` (${t.ikkeLavetPas} markeret ikke lavet)` : '')
// Ordre 1692: atletens ugerapport uden navn, til rækken i Dine atleter.
// Ordre 4302: utenKostdage udelader kostdagslinjen, når atletkortet allerede viser den.
export function weeklyReportLines({ training: t, nutrition: n }, kostVindue, { utenKostdage = false } = {}) {
  return [
    t.start && h('p', null, 'Programuge fra ', h('time', { dateTime: t.start }, displayDate(t.start))),
    t.holidayUntil && h('p', null, `På ferie til ${Number(t.holidayUntil.slice(8))}/${Number(t.holidayUntil.slice(5, 7))}, ugen tæller ikke som tabt`),
    t.completed !== null ? h('p', null, t.planned !== null
      ? `Pas påbegyndt: ${t.completed} af ${t.planned} ${antalOrd(t.planned, 'planlagt', 'planlagte')}${antagneTekst(t)}` : `Pas påbegyndt: ${t.completed}${antagneTekst(t)}`) :
      t.planned !== null && h('p', null, `Pas planlagt: ${t.planned}`),
    t.rpe !== null && h('p', null,
      `Seneste pas · RPE-snit: ${t.rpe.toFixed(1).replace('.', ',')} (${t.rpeCount} sæt med RPE)`),
    n && !utenKostdage && h('p', null, `Kostdage logget: ${n.logged}/${kostNaevner(kostVindue)}`),
    n && n.plan && h('p', null,
      `Proteinmål nået mod kostplan: ${n.plan.reached} af ${n.plan.logged} ${antalOrd(n.plan.logged, 'logget dag', 'loggede dage')} (seneste 7 dage)`),
    n && n.plan && (n.plan.carb || n.plan.fat) && h('p', null,
      [['carb', 'Kulhydrat', n.plan.carb], ['fat', 'Fedt', n.plan.fat]].filter(([, , m]) => m)
        .map(([, label, m]) => `${label} inden for 10 % af planen: ${m.reached} af ${m.logged}`).join(' · ')),
    n && n.plan && n.reached !== null && n.profileLogged > 0 && h('p', null,
      `Øvrige dage mod profilens mål: ${n.reached} af ${n.profileLogged} ${antalOrd(n.profileLogged, 'logget dag', 'loggede dage')}`),
    n && !n.plan && n.reached !== null && h('p', null,
      `Proteinmål nået: ${n.reached} af ${n.logged} ${antalOrd(n.logged, 'logget dag', 'loggede dage')} (seneste 7 dage)`),
  ].filter(Boolean)
}

export default function WeeklyReport({ today, utenAtleter = false, ...props }) {
  const model = weeklyReportModel(props, today)
  const rows = model.rows.filter(hasWeeklyReportData)
  if (!model.ready || !rows.length) return null
  return h('section', { 'aria-label': 'Ugerapport pr. atlet' },
    h('h2', null, 'Ugerapport'),
    h('details', { 'data-u9-forklaring': '' }, h('summary', { style: { cursor: 'pointer', minHeight: 44 } }, 'Forklaring'), h('p', null, 'Træning: aktuel programuge til i dag. Et pas tælles én gang, når mindst ét sæt er logget uden at være sprunget over. Kost: seneste 7 dage til og med i dag.')),
    utenAtleter ? h('p', null, 'Atleternes egne tal står under hver atlet i Dine atleter.') :
    h('ul', { style: { listStyle: 'none', padding: 0 } }, ...rows.map(({ athlete, training: t, nutrition: n }) =>
      h('li', { key: athlete.id, 'data-coach-weekly-report': athlete.id, style: { marginBlock: 16 } },
        h('h3', null, athlete.name),
        ...weeklyReportLines({ training: t, nutrition: n })))))
}
