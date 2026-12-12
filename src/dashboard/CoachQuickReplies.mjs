import { createElement as h, useState, useEffect } from 'react'
import { readCoachTemplates, fillCoachTemplate, withStarterTemplates } from './coachTemplateMessages.mjs'
import FavoritsvarRet, { FAVORIT_CHANGED_EVENT } from './FavoritsvarRet.mjs'

const button = { minHeight: 44, margin: '4px 8px 4px 0' }

// Ordre 3920: samme lokale skabelonliste som videoens hurtigvalg. Ét tryk lægger teksten i feltet; intet sendes eller gemmes.
export function mergeIntoDraft(current, text, separator = '\n\n') {
  const base = typeof current === 'string' ? current.replace(/\s+$/, '') : ''
  return base ? base + separator + text : text
}

// Ordre 3951: egne favoritsvar erstatter startsvarene; først uden egne vises de fem startsvar.
const readRows = (storage, id) => { try { if (!id) return []; const own = readCoachTemplates(storage(), id); return own.length ? own : withStarterTemplates([]) } catch { return withStarterTemplates([]) } }

const sessionCoachId = async () => {
  const { supabase } = await import('../supabase.js')
  const { data } = await supabase.auth.getSession()
  return data?.session?.user?.id || ''
}

// coachId kan mangle (Dashboard er låst); så læses den fra sessionen, først når komponenten vises.
export default function CoachQuickReplies({ coachId, athleteName, current = '', onPick, disabled = false, separator, maxLength = 10000,
  readCoachId = sessionCoachId, storage = () => globalThis.localStorage }) {
  const [id, setId] = useState(typeof coachId === 'string' ? coachId : '')
  useEffect(() => {
    if (typeof coachId === 'string' && coachId) { setId(coachId); return undefined }
    let alive = true
    Promise.resolve().then(readCoachId).then(value => { if (alive && typeof value === 'string') setId(value) }, () => {})
    return () => { alive = false }
  }, [coachId, readCoachId])
  const [rows, setRows] = useState(() => readRows(storage, id))
  useEffect(() => { setRows(readRows(storage, id)) }, [id])
  // Ordre 3951: rettes svarene i den ene række, opdateres den anden (check-in og beskedfelt) med det samme.
  useEffect(() => {
    const reload = () => setRows(readRows(storage, id))
    globalThis.addEventListener?.(FAVORIT_CHANGED_EVENT, reload)
    return () => globalThis.removeEventListener?.(FAVORIT_CHANGED_EVENT, reload)
  }, [id])
  const [editing, setEditing] = useState(false)
  const items = rows
    .map(row => ({ name: row.name, text: fillCoachTemplate(row.text, athleteName || '') }))
    .filter(item => mergeIntoDraft(current, item.text, separator).length <= maxLength)
  if (!id) return null
  return h('div', { role: 'group', 'aria-label': 'Favoritsvar', 'data-favoritsvar': '', style: { maxWidth: '100%', boxSizing: 'border-box' } },
    items.map((item, index) => h('button', { type: 'button', key: index, style: button, disabled,
      onClick: () => { if (!disabled) onPick(mergeIntoDraft(current, item.text, separator)) } }, item.name)),
    h('button', { type: 'button', style: button, 'aria-expanded': editing, onClick: () => setEditing(value => !value) }, 'Ret'),
    editing ? h(FavoritsvarRet, { coachId: id, storage, onClose: () => setEditing(false) }) : null)
}
