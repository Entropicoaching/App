import { activityDay } from '../../dashboard/coachInactive.mjs'

// Ordre 4317: ordet står kun her; Kræver dig (coachModel.mjs, coachAttention.mjs) og atletens række henter det herfra.
export const VIDEO_VENTER = 'Video venter på feedback'

const MDR = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']

// Ordre 4303 (Marc 15. dec.: "det skal være iniativt"): atletkortet viser seneste ubesvarede video som én linje,
// fx "Video venter på feedback · 14. dec". Ingen ny læsning: forsidens egne videorækker (context.inbox, video_analyses
// med status draft indsendt af atleten). Rækken bæres med, så ét tryk åbner samme svarvej som Kræver dig.
// Uden ubesvaret video: null (intet vises).
export function videoVenterLinje(inbox, athleteId) {
  const rows = (Array.isArray(inbox) ? inbox : []).filter(row => row?.athlete?.id === athleteId && row.item?.kind === 'video')
  if (!rows.length) return null
  const tid = row => Date.parse(row.item.createdAt) || 0
  const row = rows.reduce((a, b) => tid(b) > tid(a) ? b : a)
  const dag = typeof row.item.createdAt === 'string' ? activityDay(row.item.createdAt) : null
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(dag || '')
  // Ordre 4309 og 4317: samme ord som Kræver dig; teksten står både i Kræver dig og over folden i atletens række.
  const dato = m ? ` · ${Number(m[2])}. ${MDR[Number(m[1]) - 1]}` : ''
  return { text: VIDEO_VENTER + dato, row }
}
