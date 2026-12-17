// Ordre 4099 (Marc 13. dec.): Kost, Fælles. Medlemmer koblet på ens kost med dagens kcal og protein,
// invitation via e-mail eller kode, og en fælles indkøbsliste i hele pakninger efter afdeling med Print.
// Ordre 4150: familie. Mit mål og mine allergier, børneprofiler uden login, fælles aftensmad med egen portion,
// ugebudget og afkrydsning af listen, som alle i husstanden ser (gemmes i databasen).
// Findes husstandens tabel ikke (som i produktion før migrationen), vises intet. Findes 4150's tabeller ikke, vises kun 4099's dele.
import { createElement as h, useEffect, useRef, useState } from 'react'
import { faellesFindes, familieFindes, laesFaelles, laesFamilie, laesFaellesIndkoeb, inviter, accepter, afvis, forlad, saetMedlem, saetBudget, kryds as gemKryds } from './faellesKlient.mjs'
import { afdelingsgrupper, periode, budgetStatus, krTekst } from './faellesIndkoeb.mjs'
import { personer, ugeMandag, plusDage, faellesIndkoebsPost, opskrift, dagTekst } from './faellesMaaltid.mjs'
import { MineOplysninger, Boern, FaellesAftensmad, control, felt, heading, raekke } from './KostFamilie.mjs'
import { laesPraef } from '../praeferencer/praefKlient.mjs'

// 4191: "Sådan kommer I i gang" for en ny familie: hvert trin med ✓, når det er gjort. Vises, til alle trin er gjort.
export function startTrin({ andre = [], egne = [], profiler = [], mig = null, maaltider = [], harUge = false }) {
  const trin = [
    { tekst: 'Invitér din partner: tryk Invitér og giv koden videre (eller skriv en e-mail).', gjort: andre.length > 0 || egne.length > 0 },
    { tekst: 'Partneren logger ind, åbner Kost, Fælles og skriver koden under Har du en kode?', gjort: andre.length > 0 },
    { tekst: 'Tilføj børnene under Husstanden (navn, alder, portion, allergier). De får ingen konto.', gjort: profiler.length > 0 },
    { tekst: 'Svar på Dine kostønsker (over Fælles) og sæt allergier under Mig i den fælles mad.', gjort: Boolean(mig && ((mig.allergier?.length ?? 0) > 0 || (mig.ikke_lide?.length ?? 0) > 0 || mig.praefSvaret)) },
    { tekst: 'Vælg fælles aftensmad for de næste dage.', gjort: maaltider.length > 0 },
    { tekst: 'Coachen sender jeres første kostuger; så kan I lave den fælles indkøbsliste.', gjort: harUge },
  ]
  return { trin, faerdig: trin.every(t => t.gjort), naeste: trin.findIndex(t => !t.gjort) }
}

const printCss = `@media print { body * { visibility: hidden !important } [data-faelles-indkoeb], [data-faelles-indkoeb] * { visibility: visible !important; color: #000 !important; background: #fff !important }
  [data-faelles-indkoeb] { position: absolute; left: 0; top: 0; width: 100% } [data-faelles-indkoeb] button, [data-faelles-indkoeb] input[type=number] { display: none !important } }`
const tal = (v, enhed) => (v === null || v === undefined ? 'ikke logget' : `${new Intl.NumberFormat('da-DK').format(v)} ${enhed}`)
const dk = new Intl.NumberFormat('da-DK')
export const KRYDS_INTERVAL_MS = 20000

// Én linje på listen. Med familie: afkrydsning og pris, som alle ser.
function Linje({ l, familie, k, onKryds }) {
  const [pris, setPris] = useState(k?.pris ?? '')
  useEffect(() => { setPris(k?.pris ?? '') }, [k?.pris])
  const gem = (valgt, p) => onKryds(l.key, valgt, p === '' || p === null || p === undefined ? null : Number(p))
  const tekst = [l.tekst, l.note ? ` (${l.note})` : '', h('span', { key: 'hvem', style: { opacity: 0.75 } }, ` · ${l.hvem.join(', ')}`)]
  if (!familie) return h('li', { key: l.key }, ...tekst)
  return h('li', { key: l.key, style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '4px 0', textDecoration: k?.kryds ? 'line-through' : 'none', opacity: k?.kryds ? 0.7 : 1 } },
    h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44, flex: '1 1 200px' } },
      h('input', { type: 'checkbox', 'aria-label': `Købt: ${l.tekst}`, checked: k?.kryds === true, style: { width: 22, height: 22 }, onChange: e => gem(e.target.checked, pris) }),
      h('span', null, ...tekst)),
    h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: 4 } }, h('span', { style: { opacity: 0.75 } }, 'kr'),
      h('input', { type: 'number', inputMode: 'decimal', min: 0, step: '0.5', 'aria-label': `Pris for ${l.tekst}`, value: pris, placeholder: l.skoen === null ? '' : `ca. ${Math.round(l.skoen)}`,
        style: { ...control, width: 90, padding: '6px 8px', boxSizing: 'border-box' }, onChange: e => setPris(e.target.value), onBlur: () => { if (String(pris) !== String(k?.pris ?? '')) gem(k?.kryds === true, pris) } })))
}

function FaellesIndkoeb({ indkoeb, onPrint, familie, kryds, budget, onKryds, onBudget, onOpdater, maaltider, today }) {
  const grupper = afdelingsgrupper(indkoeb)
  const status = familie ? budgetStatus(grupper, kryds, budget) : null
  const [nytBudget, setNytBudget] = useState(budget ?? '')
  useEffect(() => { setNytBudget(budget ?? '') }, [budget])
  const faellesDage = (maaltider ?? []).filter(m => indkoeb.personer.some(p => p.athleteId === 'faelles' && p.dates.includes(m.dato)))
  return h('section', { 'aria-label': 'Fælles indkøbsliste', 'data-faelles-indkoeb': '', style: { marginTop: 16 } },
    h('style', null, printCss),
    h('h3', { style: heading }, 'Fælles indkøbsliste'),
    h('p', null, 'Hele pakninger for alle, lagt sammen. Tjek skabet først.'),
    h('ul', { 'aria-label': 'Hvem og hvilke dage' }, ...indkoeb.personer.map(p => h('li', { key: p.athleteId }, `${p.navn}: ${periode(p.dates)}`)),
      ...indkoeb.udenPlan.map(p => h('li', { key: 'uden:' + p.navn }, `${p.navn}: ${p.grund}, ikke med i listen`))),
    faellesDage.length > 0 && h('p', { role: 'note' }, `Fælles aftensmad ${faellesDage.map(m => `${dagTekst(m.dato, today)} (${opskrift(m.opskrift_id)?.name ?? m.opskrift_id})`).join(', ')} er lagt til. Egne aftensmåltider fra kostugen de dage er taget af listen.`),
    familie && h('div', { 'aria-label': 'Budget', style: { border: '1px solid #414139', borderRadius: 8, padding: 12, marginTop: 8 } },
      h('p', { role: 'status', style: { margin: 0, fontWeight: 700 } }, status.budget === null ? `Brugt ${krTekst(status.brugt)}. Intet budget sat.` : `Brugt ${krTekst(status.brugt)} af ${krTekst(status.budget)}.`),
      h('p', { style: { margin: '4px 0 0' } }, `Hele listen vejledende ca. ${krTekst(status.skoen)}${status.udenPris ? ` (${status.udenPris} linjer uden pris)` : ''}. ${status.krydset} af ${status.antal} linjer købt.${status.over ? ' Skønnet er over budgettet.' : ''}`),
      h('div', { style: raekke },
        h('label', null, 'Ugebudget i kr', h('input', { type: 'number', 'aria-label': 'Ugebudget i kr', inputMode: 'numeric', min: 0, max: 100000, value: nytBudget, style: { ...control, width: 120, boxSizing: 'border-box', marginTop: 6, display: 'block' }, onChange: e => setNytBudget(e.target.value) })),
        h('button', { type: 'button', style: { ...control, alignSelf: 'end' }, onClick: () => onBudget(nytBudget) }, 'Gem budget'),
        h('button', { type: 'button', style: { ...control, alignSelf: 'end' }, onClick: onOpdater }, 'Opdatér'))),
    !grupper.length && h('p', { role: 'status' }, 'Ingen varer endnu. Listen kommer, når der er en sendt kostuge.'),
    ...grupper.map(g => h('div', { key: g.afdeling },
      h('h4', { style: { ...heading, margin: '12px 0 4px' } }, g.afdeling),
      h('ul', { 'aria-label': g.afdeling, style: { margin: 0, paddingLeft: familie ? 0 : 20, listStyle: familie ? 'none' : undefined } },
        ...g.linjer.map(l => h(Linje, { key: l.key, l, familie, k: kryds?.[l.key], onKryds }))))),
    grupper.length > 0 && h('button', { type: 'button', style: { ...control, marginTop: 12 }, onClick: onPrint }, 'Print'))
}

export default function KostFaelles({ enabled = false, athleteId, today, client, print, krydsInterval = KRYDS_INTERVAL_MS }) {
  const [findes, setFindes] = useState(null)
  const [familie, setFamilie] = useState(null)
  const [aaben, setAaben] = useState(false)
  const [data, setData] = useState(null)
  const [fam, setFam] = useState(null)
  const [status, setStatus] = useState('')
  const [email, setEmail] = useState('')
  const [kode, setKode] = useState('')
  const [nyKode, setNyKode] = useState(null)
  const [indkoeb, setIndkoeb] = useState(null)
  const [arbejder, setArbejder] = useState(false)
  const gen = useRef(0)
  const kopieret = useRef(false)
  const synket = useRef(false)
  const [praefSvaret, setPraefSvaret] = useState(false)
  const ventende = useRef(0)
  const uge = today ? ugeMandag(today) : null
  const dates = today ? Array.from({ length: 7 }, (_, i) => plusDage(today, i)) : []
  useEffect(() => {
    if (enabled !== true || !athleteId || !client) return undefined
    let aktiv = true
    setFindes(null); setFamilie(null)
    faellesFindes(client).then(svar => { if (aktiv) setFindes(svar) })
    familieFindes(client).then(svar => { if (aktiv) setFamilie(svar) })
    return () => { aktiv = false }
  }, [enabled, athleteId, client])
  const harFamilie = familie === 'ja'
  const hent = async () => {
    const mit = ++gen.current
    try {
      const ny = await laesFaelles({ client, athleteId, today, familie: harFamilie })
      let famNy = null
      if (harFamilie && ny.husstand) {
        // Første gang: kopiér coachens mål til min række, så min portion kan regnes.
        const mig = ny.medlemmer.find(m => m.mig)
        // 4191: allergier og "kan ikke lide" fra kostønskerne (de seks spørgsmål) kopieres til min række første gang, så de
        // fælles retter undgår dem uden at svare to gange. Kun når min række er tom; derefter retter man under Husstanden.
        let praef = null
        if (mig && !synket.current) {
          synket.current = true
          try { praef = (await laesPraef(client, athleteId)).praef } catch { praef = null }
          setPraefSvaret(Boolean(praef))
          const tom = !(mig.allergier?.length) && !(mig.ikke_lide?.length)
          if (praef && tom && ((praef.allergier?.length ?? 0) + (praef.ikke_lide?.length ?? 0) > 0)) {
            kopieret.current = true
            try { await saetMedlem(client, { allergier: praef.allergier ?? [], ikkeLide: praef.ikke_lide ?? [] }) } catch { /* kan sættes manuelt */ }
            Object.assign(ny, await laesFaelles({ client, athleteId, today, familie: true }))
          }
        }
        if (mig && (!mig.kcal_maal || !mig.protein_maal) && !kopieret.current) {
          kopieret.current = true
          try { await saetMedlem(client, {}) } catch { /* mål kan sættes manuelt */ }
          const igen = await laesFaelles({ client, athleteId, today, familie: true })
          Object.assign(ny, igen)
        }
        famNy = await laesFamilie({ client, uge, fra: dates[0], til: dates[dates.length - 1] })
      }
      if (mit === gen.current) { setData(ny); setFam(famNy) }
    } catch (e) { if (mit === gen.current) setStatus(e.message) }
  }
  useEffect(() => { if (aaben && findes === 'ja' && familie !== null) { setIndkoeb(null); void hent() } }, [aaben, findes, familie, athleteId, today])
  // Kryds, budget og fælles aftensmad læses igen med mellemrum, mens Fælles er åben, så den anden i husstanden ses.
  // 4268: før kun, mens listen var lavet; den andens valg af aftensmad sås først efter Luk og Åbn.
  const hentKryds = async () => {
    if (ventende.current > 0) return
    try { const famNy = await laesFamilie({ client, uge, fra: dates[0], til: dates[dates.length - 1] }); setFam(famNy) } catch { /* næste gang */ }
  }
  const harHusstand = harFamilie && Boolean(data?.husstand)
  // 4329: medlemmerne læses med (hent), så en ny voksen får sin portion i den fælles aftensmad uden Opdatér.
  // Venter et kryds på at blive gemt, springes runden over som før.
  useEffect(() => {
    if (!aaben || !harHusstand || !(krydsInterval > 0)) return undefined
    const id = setInterval(() => { if (ventende.current === 0) void hent() }, krydsInterval)
    return () => clearInterval(id)
  }, [aaben, harHusstand, krydsInterval, today])
  if (enabled !== true || findes !== 'ja') return null
  const handling = (fn, ok) => async () => {
    if (arbejder) return
    setArbejder(true); setStatus('')
    try { const svar = await fn(); setStatus(ok(svar)); setIndkoeb(null); await hent() } catch (e) { setStatus(e.message || 'Det lykkedes ikke.') } finally { setArbejder(false) }
  }
  // Familiedelene: samme mønster, men listen beholdes.
  const kør = (fn, ok) => handling(fn, ok)()
  const kørBehold = async (fn, ok) => {
    if (arbejder) return
    setArbejder(true); setStatus('')
    try { const svar = await fn(); setStatus(ok(svar)); await hentKryds() } catch (e) { setStatus(e.message || 'Det lykkedes ikke.') } finally { setArbejder(false) }
  }
  if (!aaben) {
    return h('section', { 'aria-label': 'Fælles', 'data-kost-faelles': 'lukket', style: { padding: 16 } },
      h('h2', { style: heading }, 'Fælles'),
      h('p', null, harFamilie ? 'Kobl din kæreste eller familie på din kost: se hinandens dag, vælg fælles aftensmad med hver sin portion, og kryds af på én fælles indkøbsliste.'
        : 'Kobl din kæreste eller familie på din kost: se hinandens dag og lav én fælles indkøbsliste.'),
      h('button', { type: 'button', style: control, onClick: () => setAaben(true) }, 'Åbn Fælles'))
  }
  const medlemmer = data?.medlemmer ?? []
  const andre = medlemmer.filter(m => !m.mig)
  const mig = medlemmer.find(m => m.mig) ?? null
  const profiler = fam?.profiler ?? []
  const personerListe = personer(medlemmer, profiler)
  const maaltider = fam?.maaltider ?? []
  const lavListe = async () => {
    if (arbejder) return
    setArbejder(true); setStatus('Lægger ugerne sammen…')
    try {
      const ekstra = harFamilie ? [faellesIndkoebsPost(maaltider, personerListe, dates)].filter(Boolean) : []
      // 4165: de dage tælles medlemmernes egne aftensmåltider fra kostugen ikke med; den fælles aftensmad står der i stedet.
      const faellesDage = harFamilie ? maaltider.filter(m => (m.slot ?? 'aftensmad') === 'aftensmad' && opskrift(m.opskrift_id) && dates.includes(m.dato)).map(m => m.dato) : []
      const ny = await laesFaellesIndkoeb({ client, today, medlemmer, ekstra, faellesDage })
      // 4266: den andens kryds siden Fælles blev åbnet læses med det samme, ikke først efter intervallet.
      if (harFamilie) await hentKryds()
      setIndkoeb(ny); setStatus('')
    } catch (e) { setStatus(e.message || 'Listen kunne ikke laves.') } finally { setArbejder(false) }
  }
  const onKryds = (noegle, valgt, pris) => {
    // Vis krydset straks; databasen bekræfter, og de andre ser det ved næste læsning. Kryds og pris kan komme
    // lige efter hinanden (pris, så kryds), så de gemmes uafhængigt af andre handlinger og læses først igen, når alle er gemt.
    setFam(f => (f ? { ...f, kryds: { ...f.kryds, [noegle]: { kryds: valgt, pris } } } : f))
    ventende.current++
    gemKryds(client, { uge, noegle, kryds: valgt, pris }).catch(e => setStatus(e.message || 'Krydset blev ikke gemt.'))
      .finally(() => { if (--ventende.current === 0) void hentKryds() })
  }
  const maalTekst = m => (m.kcal_maal && m.protein_maal ? ` · mål ${dk.format(m.kcal_maal)} kcal, ${m.protein_maal} g protein` : '')
  // 4191: trinlisten for en ny familie, til alle trin er gjort. harUge: ingen medlem står som "ingen sendt kostuge" på listen.
  const start = harFamilie && data ? startTrin({ andre, egne: data.egne, profiler, mig: mig ? { ...mig, praefSvaret } : null, maaltider,
    harUge: Boolean(indkoeb && indkoeb.personer.some(p => p.athleteId !== 'faelles')) }) : null
  return h('section', { 'aria-label': 'Fælles', 'data-kost-faelles': 'aaben', 'aria-busy': !data || arbejder, style: { padding: 16, overflowWrap: 'anywhere' } },
    h('h2', { style: heading }, 'Fælles'),
    h('p', { role: 'status', 'aria-live': 'polite' }, status || (!data ? 'Henter fællesskabet…' : '')),
    start && !start.faerdig && h('div', { 'aria-label': 'Sådan kommer I i gang', 'data-start-trin': start.naeste + 1, style: { border: '1px solid #414139', borderRadius: 8, padding: 12, marginBottom: 12 } },
      h('h3', { style: { ...heading, margin: 0 } }, 'Sådan kommer I i gang'),
      h('ol', { style: { paddingLeft: 20, margin: '6px 0 0' } }, ...start.trin.map((t, i) => h('li', { key: i, 'aria-current': i === start.naeste ? 'step' : undefined,
        style: { marginBottom: 4, opacity: t.gjort ? 0.65 : 1, fontWeight: i === start.naeste ? 700 : 400 } }, t.gjort ? '✓ ' : '', t.tekst)))),
    data && h('div', null,
      h('h3', { style: heading }, 'Koblet på din kost'),
      andre.length === 0 && h('p', null, data.egne.length > 0 ? 'Koden venter på accept. Tryk Opdatér, når din partner har brugt den.' : 'Ingen er koblet på endnu. De ser intet, før de har accepteret.'),
      medlemmer.length > 0 && h('ul', { 'aria-label': 'Medlemmer', style: { paddingLeft: 20 } },
        ...medlemmer.map(m => h('li', { key: m.athleteId, style: { marginBottom: 6 } },
          h('strong', null, m.mig ? `${m.navn} (dig)` : m.navn), ` · i dag ${tal(m.kcal, 'kcal')}, ${tal(m.protein, 'g protein')}`, harFamilie ? maalTekst(m) : '',
          harFamilie && m.allergier?.length ? ` · allergi: ${m.allergier.join(', ')}` : ''))),
      // 4191: den anden kan have brugt koden, mens Fælles står åben; én knap læser igen (før måtte man lukke og åbne).
      h('div', { style: raekke }, h('button', { type: 'button', style: control, disabled: arbejder, 'data-opdater-medlemmer': true, onClick: () => { setStatus(''); void hent() } }, 'Opdatér')),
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
      // 4150: familie. Kun når husstanden findes og 4150's tabeller er kørt.
      harFamilie && data.husstand && fam && h('div', { 'aria-label': 'Husstanden' },
        h('h3', { style: heading }, 'Husstanden'),
        mig && h(MineOplysninger, { mig, client, kør }),
        h(Boern, { profiler, client, kør }),
        h(FaellesAftensmad, { today, maaltider, personerListe, client, kør })),
      medlemmer.length > 0 && h('div', { style: raekke },
        h('button', { type: 'button', style: control, disabled: arbejder, onClick: lavListe }, 'Lav fælles indkøbsliste')),
      indkoeb && h(FaellesIndkoeb, { indkoeb, onPrint: () => (print ?? globalThis.print)?.(), familie: harFamilie && Boolean(fam), kryds: fam?.kryds ?? {}, budget: fam?.budget ?? null,
        onKryds, onBudget: kr => kørBehold(() => saetBudget(client, kr), () => (kr === '' || kr === null ? 'Budgettet er fjernet.' : 'Budgettet er gemt.')), onOpdater: () => { void hentKryds() }, maaltider, today }),
      medlemmer.length > 0 && h('div', { style: { ...raekke, marginTop: 24 } },
        h('button', { type: 'button', style: control, disabled: arbejder, onClick: handling(() => forlad(client), () => 'Du har forladt fællesskabet. I ser ikke længere hinanden.') }, 'Forlad fællesskabet'))),
    h('div', { style: raekke }, h('button', { type: 'button', style: control, onClick: () => setAaben(false) }, 'Luk Fælles')))
}
