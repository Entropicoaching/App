// Ordre 4365: hvilke af atletens videoer hører til et pas i Log (samme dag i dansk tid, ældste først).
const dagFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' })
export const videoDag = v => { const t = new Date(v?.created_at || ''); return Number.isNaN(t.getTime()) ? null : dagFmt.format(t) }
export const videoerTilPas = (rows, dato) => (rows || []).filter(v => v?.video_path && videoDag(v) === dato)
  .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
