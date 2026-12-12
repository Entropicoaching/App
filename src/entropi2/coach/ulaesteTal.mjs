// Ordre 3949 (Marc 12. dec., rapport E punkt E4): én regel for coachens ubesvarede, så forsiden, tråden og atletens række viser samme tal.
// En atletbesked eller en indsendt video tæller kun, så længe den er ulæst og ikke har fået et senere coachsvar.
const stamp = value => { const t = Date.parse(value); return Number.isFinite(t) ? t : null }
const spor = category => category === 'teknik' ? 'teknik' : 'besked'
const tom = () => ({ beskeder: 0, videoer: 0, ialt: 0, spor: { besked: 0, teknik: 0 } })

// Tråden i samtalevisningen: elementer med kind, unreadCoach og value.sender_role, allerede sorteret efter tid.
export function ulaesteTalTraad(thread) {
  const items = Array.isArray(thread) ? thread : []
  const sidsteCoach = items.findLastIndex(item => item?.kind === 'message' && item.value?.sender_role === 'coach')
  const tal = tom()
  items.forEach((item, index) => {
    if (!item?.unreadCoach || index <= sidsteCoach) return
    if (item.kind === 'video') tal.videoer += 1
    else { tal.beskeder += 1; tal.spor[spor(item.value?.category)] += 1 }
  })
  tal.ialt = tal.beskeder + tal.videoer
  return tal
}

// Forsiden: rå rækker. Ulæste atletbeskeder (read_by_coach falsk) og kladdevideoer fra atleten, pr. atlet.
export function ulaesteTalPrAtlet({ messages, videos } = {}) {
  const perAtlet = new Map()
  const hent = id => { if (!perAtlet.has(id)) perAtlet.set(id, tom()); return perAtlet.get(id) }
  const sidsteCoach = new Map()
  for (const m of Array.isArray(messages) ? messages : []) {
    const at = stamp(m?.created_at)
    if (m?.sender_role === 'coach' && m.athlete_id && at !== null && at > (sidsteCoach.get(m.athlete_id) ?? -Infinity)) sidsteCoach.set(m.athlete_id, at)
  }
  const efterSvar = (id, row) => { const at = stamp(row?.created_at); return at === null || at > (sidsteCoach.get(id) ?? -Infinity) }
  for (const m of Array.isArray(messages) ? messages : []) {
    if (!m?.athlete_id || m.sender_role !== 'athlete' || m.read_by_coach || !efterSvar(m.athlete_id, m)) continue
    const tal = hent(m.athlete_id); tal.beskeder += 1; tal.spor[spor(m.category)] += 1
  }
  for (const v of Array.isArray(videos) ? videos : []) {
    if (!v?.athlete_id || !v.id || v.status !== 'draft' || v.source_mode !== 'athlete_submission' || !efterSvar(v.athlete_id, v)) continue
    hent(v.athlete_id).videoer += 1
  }
  let ialt = 0
  for (const tal of perAtlet.values()) { tal.ialt = tal.beskeder + tal.videoer; ialt += tal.ialt }
  return { perAtlet, ialt }
}
