// Ordre 4365: hvilke af atletens videoer hører til et pas i Log (samme dag i dansk tid, ældste først).
const dagFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' })
export const videoDag = v => { const t = new Date(v?.created_at || ''); return Number.isNaN(t.getTime()) ? null : dagFmt.format(t) }
export const videoerTilPas = (rows, dato) => (rows || []).filter(v => v?.video_path && videoDag(v) === dato)
  .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
// Ordre 4371: coachen svarer på videoen ved passet. Svaret er coachens egne ord i athlete_feedback.reply (samme felt som
// Indbakkens svarfelt og Analyse-fanen); en video kan besvares, så længe den står som kladde eller godkendt uden svar.
const SVARBAR = new Set(['draft', 'coach_approved'])
export const coachSvarPaaVideo = v => (Array.isArray(v?.athlete_feedback?.reply) ? v.athlete_feedback.reply : [])
  .filter(i => typeof i?.text === 'string' && i.text.trim() && Array.isArray(i.evidence_refs) && i.evidence_refs.includes('coach_review'))
  .map(i => i.text.trim()).join('\n')
export const kanSvarePaaVideo = v => SVARBAR.has(v?.status) && !coachSvarPaaVideo(v)
