// Ordre 2626 (Marc 29. nov.: forsiden skal være rolig, "alt andet foldes eller bor på atletens side"): 2566m foldede
// Mangler ny uge og Sendt ind i Ugen på forsiden. Atletens egen side siger det nu også, én linje øverst i Program.
// Samme regel som ugeStatus i coachModel.mjs: udløbet, eller fredag til søndag uden uge til næste mandag.
import { createElement as h } from 'react'
import { ugenErHel } from '../ugenErHel.mjs'

const MAANEDER = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']
const dag = iso => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 86400000)
const tekst = n => { const iso = new Date(n * 86400000).toISOString(); return `${Number(iso.slice(8, 10))}. ${MAANEDER[Number(iso.slice(5, 7)) - 1]}` }

export function ugeStatusLinje(weeks, today) {
  const T = dag(today)
  const ugerMedPas = (Array.isArray(weeks) ? weeks : []).filter(w => /^\d{4}-\d{2}-\d{2}/.test(w?.start_date ?? '') && (w.sessions ?? []).some(s => (s.exercises ?? []).length > 0))
  const planned = ugerMedPas.map(w => dag(w.start_date.slice(0, 10)))
  if (!Number.isFinite(T) || !Array.isArray(weeks) || !weeks.length) return null
  const slutter = planned.length ? Math.max(...planned) + 6 : -Infinity
  if (slutter < T) return { tone: 'warn', text: 'Programmet er udløbet' }
  // 3790 (3775 fund 1): en kun delvist kopieret uge, der ikke er forbi, er ikke sendt. Samme regel som Oversigten (ugenErHel).
  const halv = ugerMedPas.filter(w => dag(w.start_date.slice(0, 10)) + 6 >= T && !ugenErHel(w, weeks)).map(w => dag(w.start_date.slice(0, 10))).sort((a, b) => a - b)[0]
  if (halv !== undefined) return { tone: 'warn', text: `Ugen fra ${tekst(halv)} er kun delvist sendt: kontrollér pas og øvelser` }
  const ugedag = new Date(T * 86400000).getUTCDay(), mandag = T + (8 - ugedag) % 7
  const dækker = planned.some(start => start <= mandag && mandag <= start + 6)
  if ((ugedag === 5 || ugedag === 6 || ugedag === 0) && !dækker) return { tone: 'warn', text: `Mangler ny uge: ingen uge sendt til ${tekst(mandag)}` }
  if ((ugedag === 5 || ugedag === 6 || ugedag === 0) && dækker) return { tone: 'ok', text: `Ny uge sendt: programmet dækker til og med ${tekst(slutter)}` }
  return { tone: 'ok', text: `Programmet dækker til og med ${tekst(slutter)}` }
}

export default function CoachAtletUgeStatus2626({ weeks, day }) {
  const linje = ugeStatusLinje(weeks, day)
  if (!linje) return null
  return h('div', { 'data-atletside-ugestatus': linje.tone, role: 'status', style: { margin: '0 0 12px', fontSize: '0.85rem', color: linje.tone === 'warn' ? '#d8b16b' : '#b9b4a8' } }, linje.text)
}
