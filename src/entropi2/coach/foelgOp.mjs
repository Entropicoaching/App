// Ordre 3929: coachens opfølgning (3926 rullede den tilbage, fordi den var usynlig i Entropi 2) på Entropi 2-forsiden.
// Tændt som standard; ?coachFollowUp=0 slukker. Marks gemmes i coachens egen browser.
// Ordre 4107: findes coach_foelg_op_v1, gemmes marks også dér, så mobil og pc viser det samme; browseren er så cache.
// Uden tabellen (eller ved læsefejl) er alt som før: kun browseren.
import { useEffect, useRef, useState } from 'react'
import { followUpKey, loadFollowUps, saveFollowUp, validCoachScope } from '../../dashboard/coachFollowUp.mjs'

export const COACH_FOLLOW_UP_E2_ENABLED = true
export function coachFollowUpE2Flag(search = '') {
  return new URLSearchParams(search).get('coachFollowUp') !== '0'
}

const browserStorage = () => { try { return globalThis.localStorage } catch { return undefined } }
const urlSearch = () => typeof window === 'undefined' ? '' : window.location?.search ?? ''

export const FOELG_OP_TABEL = 'coach_foelg_op_v1'
export const FOELG_OP_KONFLIKT = 'coach_id,art,noegle'
export const harTabelKlient = client => !!client && typeof client.from === 'function'
const flyttetNoegle = coachId => `entropi2:coach-foelg-op-flyttet:${coachId}`
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key)
const raekke = (coachId, athleteId, note) => ({ coach_id: coachId, art: 'foelg_op', noegle: athleteId, vaerdi: { note }, opdateret: new Date().toISOString() })
export const GEM_DB_FEJL = 'Opfølgningen er kun gemt i denne browser og ses ikke på dine andre enheder. Prøv igen.'

// Marks fra tabellen, eller null når tabellen ikke findes eller ikke kan læses.
export async function hentFoelgOpDb(client, coachId) {
  if (!harTabelKlient(client) || !validCoachScope(coachId)) return null
  try {
    const { data, error } = await client.from(FOELG_OP_TABEL).select('noegle,vaerdi').eq('coach_id', coachId).eq('art', 'foelg_op')
    if (error || !Array.isArray(data)) return null
    const marks = Object.create(null)
    for (const row of data) if (typeof row?.noegle === 'string' && row.noegle && typeof row.vaerdi?.note === 'string') marks[row.noegle] = row.vaerdi.note
    return marks
  } catch { return null }
}

export async function gemFoelgOpDb(client, coachId, athleteId, note, remove = false) {
  if (!harTabelKlient(client) || !validCoachScope(coachId) || typeof athleteId !== 'string' || !athleteId) return false
  try {
    const { error } = remove
      ? await client.from(FOELG_OP_TABEL).delete().eq('coach_id', coachId).eq('art', 'foelg_op').eq('noegle', athleteId)
      : await client.from(FOELG_OP_TABEL).upsert(raekke(coachId, athleteId, note), { onConflict: FOELG_OP_KONFLIKT })
    return !error
  } catch { return false }
}

function gemCache(storage, coachId, marks) {
  try { storage?.setItem(followUpKey(coachId), JSON.stringify({ version: 1, marks: Object.entries(marks).map(([id, note]) => ({ id, note })) })) } catch { /* kun cache */ }
}

// Læser tabellen. Første gang den svarer i denne browser, flyttes lokale marks, som tabellen ikke har, op én gang.
// Svarer med marks (tabellen er sandheden, browseren opdateres som cache) eller null (ingen tabel: brug browseren).
export async function synkFoelgOp({ client, coachId, storage }) {
  const fraDb = await hentFoelgOpDb(client, coachId)
  if (!fraDb) return null
  const marks = Object.assign(Object.create(null), fraDb)
  let flyttet = true
  try { flyttet = storage?.getItem(flyttetNoegle(coachId)) === '1' } catch { /* ingen browser */ }
  if (!flyttet) {
    const lokal = loadFollowUps(storage, coachId)
    for (const [id, note] of lokal.error ? [] : Object.entries(lokal.marks)) {
      if (own(marks, id)) continue
      // Én række ad gangen: en atlet, der ikke længere er coachens, afvises af tabellen uden at stoppe resten.
      if (await gemFoelgOpDb(client, coachId, id, note)) marks[id] = note
    }
    try { storage?.setItem(flyttetNoegle(coachId), '1') } catch { /* ingen browser */ }
  }
  gemCache(storage, coachId, marks)
  return marks
}

export function useFoelgOp({ coachId, client, enabled = coachFollowUpE2Flag(urlSearch()) }) {
  const on = enabled === true && validCoachScope(coachId)
  const [state, setState] = useState(() => on ? loadFollowUps(browserStorage(), coachId) : null)
  const [tabel, setTabel] = useState(false)
  const afventer = useRef(null)
  const [runde, setRunde] = useState(0)
  useEffect(() => {
    setState(on ? loadFollowUps(browserStorage(), coachId) : null)
    setTabel(false)
    if (!on || !harTabelKlient(client)) return undefined
    let active = true
    synkFoelgOp({ client, coachId, storage: browserStorage() }).then(marks => {
      if (!active || !marks) return
      setTabel(true)
      setState({ marks, error: '' })
    }, () => {})
    return () => { active = false }
  }, [on, coachId, client, runde])
  if (!on || !state) return null
  const sendDb = (athleteId, note, remove) => gemFoelgOpDb(client, coachId, athleteId, note, remove).then(ok => {
    afventer.current = ok ? null : { athleteId, note, remove }
    if (!ok) setState(previous => ({ ...previous, error: GEM_DB_FEJL }))
  })
  return {
    ...state,
    save(athletes, athleteId, note, remove = false) {
      const result = saveFollowUp({ storage: browserStorage(), coachId, athletes, athleteId, note, remove })
      setState(previous => result.error ? { ...previous, error: result.error } : result)
      if (!result.error && tabel) sendDb(athleteId, remove ? '' : note.trim(), remove)
      return !result.error
    },
    retry() {
      const venter = afventer.current
      if (tabel && venter) { sendDb(venter.athleteId, venter.note, venter.remove).then(() => { if (!afventer.current) setRunde(n => n + 1) }); return }
      setState(loadFollowUps(browserStorage(), coachId))
      if (tabel) setRunde(n => n + 1)
    },
  }
}

// Rækkens note: "Følg op" eller "Følg op: <note>"; vigtigere end alle andre noter, fordi coachen selv har sat den.
export const foelgOpNote = (foelgOp, id) => {
  if (!foelgOp || !Object.prototype.hasOwnProperty.call(foelgOp.marks, id)) return null
  return foelgOp.marks[id] ? `Følg op: ${foelgOp.marks[id]}` : 'Følg op'
}
