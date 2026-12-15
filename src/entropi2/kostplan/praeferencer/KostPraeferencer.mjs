// Ordre 4191: skemaet med de seks kostønsker (samme spørgsmål som skillen entropi-kost stiller før første uge).
// Bruges af atleten under Kost (over Fælles) og af coachen i Kost & mål, så coachen kan udfylde det fra en samtale
// og lave første uge med det samme. Allergier er et hårdt filter: skemaet kan ikke gemmes, før spørgsmål 3 er svaret
// ("ingen" er et svar). Findes tabellen ikke (før migrationen), vises intet.
import { createElement as h, useEffect, useState } from 'react'
import { ALLERGI_NOEGLER, ALLERGI_NAVN } from '../faelles/praeferencer.mjs'
import { laesPraef, gemPraef, praefTekst } from './praefKlient.mjs'

const control = { minHeight: 44, minWidth: 44, maxWidth: '100%', font: 'inherit', whiteSpace: 'normal', background: '#1c1c18', color: '#edeae2', border: '1px solid #414139', borderRadius: 8, padding: '8px 14px' }
const felt = { ...control, display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 6 }
const lille = { ...control, display: 'inline-block', width: 120, boxSizing: 'border-box', marginTop: 6 }
const raekke = { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }
const heading = { color: '#edeae2' }
const dk = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', timeZone: 'Europe/Copenhagen' })

export const SPOERGSMAAL = Object.freeze([
  'Hvad kan du lide? (retter, råvarer eller køkken, fx kylling, asiatisk, dansk)',
  'Hvad kan du ikke lide?',
  'Allergier og intolerancer?',
  'Budget til mad pr. uge i kr?',
  'Tid til madlavning pr. dag i minutter?',
  '4 eller 5 måltider om dagen?',
])

export const svarFraRaekke = r => ({ kanLide: (r?.kan_lide ?? []).join(', '), kanIkkeLide: (r?.ikke_lide ?? []).join(', '), allergier: r?.allergier ?? [],
  allergiOrd: (r?.allergi_ord ?? []).join(', '), ingenAllergi: Boolean(r) && !(r.allergier ?? []).length && !(r.allergi_ord ?? []).length,
  budgetUge: r?.budget_uge ?? '', tidPrDag: r?.tid_pr_dag ?? '', maaltider: r?.maaltider ?? '' })
export const allergiSvaret = s => s.ingenAllergi === true || s.allergier.length > 0 || String(s.allergiOrd ?? '').trim().length > 0

// Ren visning: state { svar, status, arbejder, raekke, hvem }, handlers { saet(felt, v), gem() }.
// 4233: foldet (kun atletens Kost) viser skemaet bag én lukket knap med svaret eller mangler svar; skift åbner og lukker.
export function kostPraeferencerView(state, { saet, gem, skift } = {}) {
  const { svar, status, arbejder, raekke, hvem = 'du', foldet = false, aaben = true } = state
  if (foldet && !aaben) return h('section', { 'aria-label': 'Kostønsker', 'data-kost-praeferencer': raekke ? 'svaret' : 'tom', style: { padding: '0 16px 8px' } },
    h('button', { type: 'button', style: control, 'aria-expanded': false, onClick: skift }, `Dine kostønsker (${raekke ? 'svaret' : 'mangler svar'})`))
  const du = hvem === 'du'
  const sp = SPOERGSMAAL.map(s => (du ? s : s.replace('Hvad kan du', 'Hvad kan atleten').replace('kan du ikke', 'kan atleten ikke')))
  const kanGemmes = allergiSvaret(svar) && !arbejder
  return h('section', { 'aria-label': 'Kostønsker', 'data-kost-praeferencer': raekke ? 'svaret' : 'tom', style: { padding: 16, overflowWrap: 'anywhere' } },
    h('h3', { style: { ...heading, margin: 0 } }, du ? 'Dine kostønsker' : 'Kostønsker'),
    foldet && h('button', { type: 'button', style: { ...control, marginTop: 6 }, 'aria-expanded': true, onClick: skift }, 'Luk kostønsker'),
    h('p', { style: { margin: '4px 0 0' } }, du
      ? 'Seks spørgsmål, som din coach bruger til din kostuge. Allergier bruges som hårdt filter: retter med dem kommer aldrig med.'
      : 'De seks spørgsmål, kostugen bygger på. Udfyld dem fra samtalen, eller lad atleten svare under Kost.'),
    raekke?.opdateret && h('p', { role: 'status', style: { margin: '4px 0 0', opacity: 0.8 } }, `Senest svaret ${dk.format(new Date(raekke.opdateret))}: ${praefTekst(raekke)}`),
    h('label', null, `1. ${sp[0]}`, h('input', { 'aria-label': 'Kan lide', value: svar.kanLide, style: felt, autoComplete: 'off', onChange: e => saet?.('kanLide', e.target.value) })),
    h('label', null, `2. ${sp[1]}`, h('input', { 'aria-label': 'Kan ikke lide', value: svar.kanIkkeLide, style: felt, autoComplete: 'off', onChange: e => saet?.('kanIkkeLide', e.target.value) })),
    h('fieldset', { style: { border: 0, padding: 0, margin: '8px 0 0' } },
      h('legend', null, `3. ${sp[2]}`),
      h('div', { style: raekke }, ...ALLERGI_NOEGLER.map(n => h('label', { key: n, style: { ...control, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 10px', minHeight: 40 } },
        h('input', { type: 'checkbox', 'aria-label': `Allergi: ${ALLERGI_NAVN[n]}`, checked: svar.allergier.includes(n),
          onChange: e => saet?.('allergier', e.target.checked ? [...svar.allergier, n] : svar.allergier.filter(v => v !== n)) }), ALLERGI_NAVN[n]))),
      h('label', null, 'Andet (ord, der aldrig må stå i en ret, med komma)', h('input', { 'aria-label': 'Andre allergiord', value: svar.allergiOrd, style: felt, autoComplete: 'off', onChange: e => saet?.('allergiOrd', e.target.value) })),
      h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 8, minHeight: 44 } },
        h('input', { type: 'checkbox', 'aria-label': 'Ingen allergier eller intolerancer', checked: svar.ingenAllergi === true, style: { width: 22, height: 22 }, onChange: e => saet?.('ingenAllergi', e.target.checked) }),
        'Ingen allergier eller intolerancer')),
    h('div', { style: raekke },
      h('label', null, `4. ${sp[3]}`, h('input', { type: 'number', 'aria-label': 'Budget pr. uge i kr', inputMode: 'numeric', min: 100, max: 10000, value: svar.budgetUge, style: { ...lille, display: 'block' }, onChange: e => saet?.('budgetUge', e.target.value) })),
      h('label', null, `5. ${sp[4]}`, h('input', { type: 'number', 'aria-label': 'Tid pr. dag i minutter', inputMode: 'numeric', min: 5, max: 300, value: svar.tidPrDag, style: { ...lille, display: 'block' }, onChange: e => saet?.('tidPrDag', e.target.value) }))),
    h('fieldset', { style: { border: 0, padding: 0, margin: '8px 0 0' } },
      h('legend', null, `6. ${sp[5]}`),
      h('div', { style: raekke }, ...[4, 5].map(n => h('label', { key: n, style: { ...control, display: 'inline-flex', alignItems: 'center', gap: 6 } },
        h('input', { type: 'radio', name: 'kost-praef-maaltider', 'aria-label': `${n} måltider om dagen`, checked: Number(svar.maaltider) === n, onChange: () => saet?.('maaltider', n) }), `${n} måltider`)))),
    !allergiSvaret(svar) && h('p', { role: 'note', style: { margin: '8px 0 0' } }, 'Svar på allergier (spørgsmål 3) for at kunne gemme. "Ingen" er et svar.'),
    h('div', { style: raekke }, h('button', { type: 'button', style: control, disabled: !kanGemmes, 'data-gem-praef': true, onClick: () => gem?.() }, arbejder ? 'Gemmer…' : 'Gem kostønsker')),
    status && h('p', { role: 'status', 'aria-live': 'polite', style: { margin: '6px 0 0' } }, status))
}

export default function KostPraeferencer({ client, athleteId, hvem = 'du', onGemt, indlejret = false, foldet = false }) {
  const [aaben, setAaben] = useState(false)
  const [findes, setFindes] = useState(null)
  const [raekke, setRaekke] = useState(null)
  const [svar, setSvar] = useState(svarFraRaekke(null))
  const [status, setStatus] = useState('')
  const [arbejder, setArbejder] = useState(false)
  useEffect(() => {
    if (!client || !athleteId) return undefined
    let aktiv = true
    setFindes(null); setStatus('')
    laesPraef(client, athleteId).then(r => { if (!aktiv) return; setFindes(r.findes); setRaekke(r.praef); setSvar(svarFraRaekke(r.praef)) })
    return () => { aktiv = false }
  }, [client, athleteId])
  if (findes !== 'ja' && !(indlejret && findes === null)) return null
  const saet = (felt, v) => setSvar(s => ({ ...s, [felt]: v, ...(felt === 'allergier' && v.length ? { ingenAllergi: false } : {}), ...(felt === 'ingenAllergi' && v ? { allergier: [], allergiOrd: '' } : {}) }))
  const gem = async () => {
    if (arbejder) return
    setArbejder(true); setStatus('')
    try {
      const ny = await gemPraef(client, athleteId, svar)
      setRaekke(ny); setSvar(svarFraRaekke(ny)); setStatus('Kostønskerne er gemt.')
      onGemt?.(ny)
    } catch (e) { setStatus(e.message || 'Kostønskerne blev ikke gemt.') } finally { setArbejder(false) }
  }
  return kostPraeferencerView({ svar, status, arbejder, raekke, hvem, foldet, aaben }, { saet, gem, skift: () => setAaben(a => !a) })
}
