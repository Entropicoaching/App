import { exerciseHistory, historyNumber as n, historyEstimate as estimate } from './exerciseHistory.mjs'

function Curve(h, { points }) {
  const min = Math.min(...points.map(p => p.e1rm)), max = Math.max(...points.map(p => p.e1rm))
  const start = Date.parse(points[0].day), end = Date.parse(points.at(-1).day)
  const coordinates = points.map(p => ({ ...p,
    x: end === start ? 160 : 36 + (Date.parse(p.day) - start) / (end - start) * 248,
    y: max === min ? 70 : 108 - (p.e1rm - min) / (max - min) * 76 }))
  return h('figure', { style: { margin: 0 } },
    h('figcaption', null, 'Cirka hvor meget du kunne løfte én gang (kg). Regnet ud fra dit bedste sæt hver dag.'),
    h('svg', { viewBox: '0 0 320 150', role: 'img',
      'aria-label': `Cirka hvor meget du kunne løfte én gang: ${points.map(p => `${p.date}: ${estimate(p.e1rm)} kg`).join('; ')}`,
      style: { display: 'block', width: '100%', maxWidth: 520, height: 'auto', color: '#f5f5ee' } },
    h('line', { x1: 36, y1: 112, x2: 284, y2: 112, stroke: 'currentColor' }),
    h('text', { x: 4, y: 24, fill: 'currentColor', fontSize: 12 }, `${estimate(max)} kg`),
    min !== max ? h('text', { x: 4, y: 106, fill: 'currentColor', fontSize: 12 }, `${estimate(min)} kg`) : null,
    points.length > 1 ? h('polyline', { points: coordinates.map(p => `${p.x},${p.y}`).join(' '),
      fill: 'none', stroke: '#d7e4aa', strokeWidth: 2 }) : null,
    ...coordinates.map(p => h('circle', { key: p.day, cx: p.x, cy: p.y, r: 4, fill: '#d7e4aa' })),
    h('text', { x: 36, y: 138, fill: 'currentColor', fontSize: 11 }, points[0].day),
    points.length > 1 ? h('text', { x: 284, y: 138, textAnchor: 'end', fill: 'currentColor', fontSize: 11 }, points.at(-1).day) : null),
    points.length === 1 ? h('p', null, 'Én træningsdag endnu. Kurven kræver mindst to dage.') : null)
}

// Shared content for React and the session DOM fold. No fetch or writes.
// enabled must be exactly true. Caller handles opening/closing and identity reset.
export function exerciseHistoryContent(h, props = {}) {
  if (props.enabled !== true) return null
  const model = exerciseHistory(props)
  if (model.status === 'empty') return null
  return h('section', { 'aria-label': 'Øvelseshistorik', 'data-e2-exercise-history': '',
    style: { minWidth: 0, maxWidth: '100%', padding: 16, borderRadius: 12,
      color: '#f5f5ee', background: '#1c1c18', overflowWrap: 'anywhere', boxSizing: 'border-box' } },
    h('h2', null, 'Øvelseshistorik'),
    h('p', null, typeof props.exerciseName === 'string' ? props.exerciseName : 'Øvelse'),
    model.status === 'loading' ? h('p', { role: 'status' }, 'Historikken hentes…') :
    model.status === 'error' ? h('div', null,
      h('p', { role: 'alert' }, model.message),
      typeof props.onRetry === 'function' ? h('button', { type: 'button', onClick: props.onRetry,
        style: { minHeight: 48, minWidth: 44, maxWidth: '100%', padding: '12px 16px',
          whiteSpace: 'normal', font: 'inherit', color: '#f5f5ee', background: '#1c1c18',
          border: '1px solid #77776d', borderRadius: 10 } }, 'Hent igen') : null) :
    h('div', { style: { display: 'grid', gap: 16 } },
      h('div', null, h('h3', null, 'Seneste tunge sæt'),
        h('ol', { style: { margin: 0, paddingLeft: 24 } }, ...model.sets.map((s, i) =>
          h('li', { key: i, style: { paddingBlock: 6, lineHeight: 1.5 } },
            h('time', { dateTime: s.day }, s.date), ' · ',
            `${n(s.weight)} kg × ${s.reps}${s.rpe == null ? '' : ` · RPE ${n(s.rpe)}${Number.isInteger(s.rpe) && s.rpe >= 6 && s.rpe <= 10 ? ` (stop med ${10 - s.rpe} gentagelser tilbage)` : ''}`}${s.antaget ? ' (gemt med Pas lavet, som planlagt)' : ''}`)))),
      model.curve.length ? Curve(h, { points: model.curve }) : null,
      h('details', null, h('summary', { style: { minHeight: 44, paddingBlock: 10, boxSizing: 'border-box', cursor: 'pointer' } }, 'Om historikken'),
        h('p', null, 'Her ser du dine sidste otte sæt i denne øvelse, nyeste først. Kun tunge sæt med 1 til 8 gentagelser er med. Lette sæt og lette uger er ikke med.'),
        h('p', null, 'Kurven er et skøn over, hvor meget du kunne løfte én gang, regnet ud fra vægt og gentagelser. Den er ikke et testet maksimum. Afstanden mellem datoerne passer med kalenderen.'))),
    model.omitted > 0 ? h('p', null, 'Sæt med ugyldige eller fremtidige værdier er udeladt.') : null)
}
