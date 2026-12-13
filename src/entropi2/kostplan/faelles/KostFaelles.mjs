// Ordre 4099 (Marc 13. dec.): Kost, Fælles. Medlemmer koblet på ens kost med dagens kcal og protein,
// invitation via e-mail eller kode, og en fælles indkøbsliste i hele pakninger efter afdeling med Print.
// Findes husstandens tabel ikke (som i produktion før migrationen), vises intet.
import { createElement as h, useEffect, useRef, useState } from 'react'
import { faellesFindes, laesFaelles, laesFaellesIndkoeb, inviter, accepter, afvis, forlad } from './faellesKlient.mjs'
import { afdelingsgrupper, periode } from './faellesIndkoeb.mjs'

const control = { minHeight: 44, minWidth: 44, maxWidth: '100%', font: 'inherit', whiteSpace: 'normal', background: '#1c1c18', color: '#edeae2', border: '1px solid #414139', borderRadius: 8, padding: '8px 14px' }
const felt = { ...control, display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 6 }
const heading = { color: '#edeae2' }
const raekke = { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }
const printCss = `@media print { body * { visibility: hidden !important } [data-faelles-indkoeb], [data-faelles-indkoeb] * { visibility: visible !important; color: #000 !important; background: #fff !important }
  [data-faelles-indkoeb] { position: absolute; left: 0; top: 0; width: 100% } [data-faelles-indkoeb] button { display: none !important } }`
const tal = (v, enhed) => (v === null || v === undefined ? 'ikke logget' : `${new Intl.NumberFormat('da-DK').format(v)} ${enhed}`)

function FaellesIndkoeb({ indkoeb, onPrint }) {
  const grupper = afdelingsgrupper(indkoeb)
  return h('section', { 'aria-label': 'Fælles indkøbsliste', 'data-faelles-indkoeb': '', style: { marginTop: 16 } },
    h('style', null, printCss),
    h('h3', { style: heading }, 'Fælles indkøbsliste'),
    h('p', null, 'Hele pakninger for alle, lagt sammen. Tjek skabet først.'),
    h('ul', { 'aria-label': 'Hvem og hvilke dage' }, ...indkoeb.personer.map(p => h('li', { key: p.athleteId }, `${p.navn}: ${periode(p.dates)}`)),
      ...indkoeb.udenPlan.map(p => h('li', { key: 'uden:' + p.navn }, `${p.navn}: ${p.grund}, ikke med i listen`))),
    !grupper.length && h('p', { role: 'status' }, 'Ingen varer endnu. Listen kommer, når der er en sendt kostuge.'),
    ...grupper.map(g => h('div', { key: g.afdeling },
      h('h4', { style: { ...heading, margin: '12px 0 4px' } }, g.afdeling),
      h('ul', { 'aria-label': g.afdeling, style: { margin: 0, paddingLeft: 20 } },
        ...g.linjer.map(l => h('li', { key: l.key }, l.tekst, l.note ? ` (${l.note})` : '', h('span', { style: { opacity: 0.75 } }, ` · ${l.hvem.join(', ')}`)))))),
    grupper.length > 0 && h('button', { type: 'button', style: { ...control, marginTop: 12 }, onClick: onPrint }, 'Print'))
}

export default function KostFaelles({ enabled = false, athleteId, today, client, print }) {
  const [findes, setFindes] = useState(null)
  const [aaben, setAaben] = useState(false)
  const [data, setData] = useState(null)
  const [status, setStatus] = useState('')
  const [email, setEmail] = useState('')
  const [kode, setKode] = useState('')
  const [nyKode, setNyKode] = useState(null)
  const [indkoeb, setIndkoeb] = useState(null)
  const [arbejder, setArbejder] = useState(false)
  const gen = useRef(0)
  useEffect(() => {
    if (enabled !== true || !athleteId || !client) return undefined
    let aktiv = true
    setFindes(null)
    faellesFindes(client).then(svar => { if (aktiv) setFindes(svar) })
    return () => { aktiv = false }
  }, [enabled, athleteId, client])
  const hent = async () => {
    const mit = ++gen.current
    try {
      const ny = await laesFaelles({ client, athleteId, today })
      if (mit === gen.current) setData(ny)
    } catch (e) { if (mit === gen.current) setStatus(e.message) }
  }
  useEffect(() => { if (aaben && findes === 'ja') { setIndkoeb(null); void hent() } }, [aaben, findes, athleteId, today])
  if (enabled !== true || findes !== 'ja') return null
  const handling = (fn, ok) => async () => {
    if (arbejder) return
    setArbejder(true); setStatus('')
    try { const svar = await fn(); setStatus(ok(svar)); setIndkoeb(null); await hent() } catch (e) { setStatus(e.message || 'Det lykkedes ikke.') } finally { setArbejder(false) }
  }
  if (!aaben) {
    return h('section', { 'aria-label': 'Fælles', 'data-kost-faelles': 'lukket', style: { padding: 16 } },
      h('h2', { style: heading }, 'Fælles'),
      h('p', null, 'Kobl din kæreste eller familie på din kost: se hinandens dag og lav én fælles indkøbsliste.'),
      h('button', { type: 'button', style: control, onClick: () => setAaben(true) }, 'Åbn Fælles'))
  }
  const medlemmer = data?.medlemmer ?? []
  const andre = medlemmer.filter(m => !m.mig)
  return h('section', { 'aria-label': 'Fælles', 'data-kost-faelles': 'aaben', 'aria-busy': !data || arbejder, style: { padding: 16, overflowWrap: 'anywhere' } },
    h('h2', { style: heading }, 'Fælles'),
    h('p', { role: 'status', 'aria-live': 'polite' }, status || (!data ? 'Henter fællesskabet…' : '')),
    data && h('div', null,
      h('h3', { style: heading }, 'Koblet på din kost'),
      andre.length === 0 && h('p', null, 'Ingen er koblet på endnu. De ser intet, før de har accepteret.'),
      medlemmer.length > 0 && h('ul', { 'aria-label': 'Medlemmer', style: { paddingLeft: 20 } },
        ...medlemmer.map(m => h('li', { key: m.athleteId, style: { marginBottom: 6 } },
          h('strong', null, m.mig ? `${m.navn} (dig)` : m.navn), ` · i dag ${tal(m.kcal, 'kcal')}, ${tal(m.protein, 'g protein')}`))),
      data.tilMig.length > 0 && h('div', null,
        h('h3', { style: heading }, 'Invitationer til dig'),
        ...data.tilMig.map(i => h('div', { key: i.id, style: { marginBottom: 8 } },
          h('p', { style: { margin: 0 } }, `${i.fra_navn} vil koble dig på sin kost.`),
          h('div', { style: raekke },
            h('button', { type: 'button', style: control, disabled: arbejder, onClick: handling(() => accepter(client, i.kode), () => 'Du er koblet på.') }, 'Acceptér'),
            h('button', { type: 'button', style: control, disabled: arbejder, onClick: handling(() => afvis(client, i.id), () => 'Invitationen er afvist.') }, 'Afvis'))))),
      h('h3', { style: heading }, 'Invitér'),
      h('label', null, 'E-mail (valgfri)', h('input', { type: 'email', value: email, style: felt, autoComplete: 'off', onChange: e => setEmail(e.target.value) })),
      h('div', { style: raekke }, h('button', { type: 'button', style: control, disabled: arbejder,
        onClick: handling(async () => { const svar = await inviter(client, email); setNyKode(svar?.kode ?? null); setEmail(''); return svar }, () => 'Invitationen er lavet.') }, 'Invitér')),
      nyKode && h('p', { 'aria-label': 'Ny kode' }, 'Kode: ', h('strong', { style: { letterSpacing: 2 } }, nyKode), '. Giv koden til den, du vil koble på. Den gælder i 14 dage.'),
      data.egne.length > 0 && h('ul', { 'aria-label': 'Åbne invitationer', style: { paddingLeft: 20 } },
        ...data.egne.map(i => h('li', { key: i.id }, `${i.kode}${i.email ? ` til ${i.email}` : ''}: venter på accept`))),
      h('h3', { style: heading }, 'Har du en kode?'),
      h('label', null, 'Kode', h('input', { value: kode, style: felt, autoComplete: 'off', maxLength: 12, onChange: e => setKode(e.target.value) })),
      h('div', { style: raekke }, h('button', { type: 'button', style: control, disabled: arbejder || !kode.trim(),
        onClick: handling(() => accepter(client, kode), () => { setKode(''); return 'Du er koblet på.' }) }, 'Brug kode')),
      medlemmer.length > 0 && h('div', { style: raekke },
        h('button', { type: 'button', style: control, disabled: arbejder, onClick: async () => {
          if (arbejder) return
          setArbejder(true); setStatus('Lægger ugerne sammen…')
          try { setIndkoeb(await laesFaellesIndkoeb({ client, today, medlemmer })); setStatus('') } catch (e) { setStatus(e.message || 'Listen kunne ikke laves.') } finally { setArbejder(false) }
        } }, 'Lav fælles indkøbsliste')),
      indkoeb && h(FaellesIndkoeb, { indkoeb, onPrint: () => (print ?? globalThis.print)?.() }),
      medlemmer.length > 0 && h('div', { style: { ...raekke, marginTop: 24 } },
        h('button', { type: 'button', style: control, disabled: arbejder, onClick: handling(() => forlad(client), () => 'Du har forladt fællesskabet. I ser ikke længere hinanden.') }, 'Forlad fællesskabet'))),
    h('div', { style: raekke }, h('button', { type: 'button', style: control, onClick: () => setAaben(false) }, 'Luk Fælles')))
}
