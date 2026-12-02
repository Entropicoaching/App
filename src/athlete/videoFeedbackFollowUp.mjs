// Kun en kladde. Ingen afsendelse eller skrivning til maalinger.
export function openVideoFeedbackFollowUp(analysis, actions, liftLabel, variationLabel) {
  const parts = []
  if (typeof analysis?.analyzed_at === 'string' && analysis.analyzed_at.trim()) {
    const value = analysis.analyzed_at
    const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(value)
    if (match) {
      const [, year, month, day] = match
      const calendar = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
      const date = new Date(value)
      if (calendar.getUTCFullYear() === Number(year) && calendar.getUTCMonth() === Number(month) - 1 &&
          calendar.getUTCDate() === Number(day) && Number.isFinite(date.getTime())) {
        parts.push(date.toLocaleDateString('da-DK'))
      }
    }
  }
  if (typeof analysis?.lift === 'string' && analysis.lift.trim()) {
    parts.push(typeof liftLabel === 'string' && liftLabel.trim() ? liftLabel.trim() : analysis.lift.trim())
    if (typeof analysis.variation === 'string' && analysis.variation.trim() &&
        typeof variationLabel === 'string' && variationLabel.trim()) parts.push(variationLabel.trim())
  }
  const question = `Jeg har et spørgsmål til din videofeedback${parts.length ? ` (${parts.join(', ')})` : ''}: `
  actions.setMessageInput(previous => previous.includes(question) ? previous : previous ? `${previous}\n${question}` : question)
  actions.setMsgTrack('teknik')
  actions.setTab('beskeder')
}

// Ordre 2769: atleten kvitterer for coachens videosvar med ét tryk. En almindelig
// besked (ingen ny tabel); sidste linje bærer analysis.id som timestampContent, så
// samme svar aldrig kvitteres to gange, heller ikke efter genindlæsning.
export const VIDEO_KVITTERING = 'Forstået, jeg prøver det'
const kvitteringId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(value)
const foersteTekst = list => (Array.isArray(list) ? list : []).map(item => typeof item?.text === 'string' ? item.text.trim() : '').find(Boolean) || ''
export function videoKvitteringFokus(analysis) {
  const feedback = analysis?.athlete_feedback || {}
  const tale = feedback.talesvar && typeof feedback.talesvar === 'object' && typeof feedback.talesvar.focus === 'string' ? feedback.talesvar.focus.trim() : ''
  const video = feedback.coachvideo && typeof feedback.coachvideo === 'object' && typeof feedback.coachvideo.focus === 'string' ? feedback.coachvideo.focus.trim() : ''
  return (tale || video || foersteTekst(feedback.focus) || foersteTekst(feedback.next_set)).replace(/\s+/g, ' ')
}
export function videoKvitteringTekst(analysis, liftLabel) {
  if (!kvitteringId(analysis?.id)) throw Error('Videoen mangler et gyldigt id.')
  const loeft = typeof liftLabel === 'string' && liftLabel.trim() ? liftLabel.trim()
    : typeof analysis.lift === 'string' && analysis.lift.trim() ? analysis.lift.trim() : ''
  const fokus = Array.from(videoKvitteringFokus(analysis))
  const kort = fokus.length > 140 ? `${fokus.slice(0, 140).join('')}…` : fokus.join('')
  const linje = [loeft && `${loeft[0].toLocaleUpperCase('da-DK')}${loeft.slice(1)}`, kort].filter(Boolean).join(': ')
  return `${VIDEO_KVITTERING}${linje ? `. ${linje}` : ''}\nVideo-id: ${analysis.id}`
}
export function videoKvitteret(messages, analysisId) {
  if (!Array.isArray(messages) || !kvitteringId(analysisId)) return false
  return messages.some(row => row?.sender_role === 'athlete' && typeof row.content === 'string'
    && row.content.startsWith(VIDEO_KVITTERING) && row.content.trimEnd().endsWith(`\nVideo-id: ${analysisId}`))
}
