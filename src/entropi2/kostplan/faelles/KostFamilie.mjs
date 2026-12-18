// Ordre 4150 (Marc 13. dec.): familiedelene i Kost, Fælles. Mit mål og mine allergier, børneprofiler uden login,
// og fælles aftensmad med egen portion. Vises kun, når 4150's tabeller findes (KostFaelles afgør det).
import { createElement as h, useEffect, useState } from 'react'
import { ALLERGI_NOEGLER, ALLERGI_NAVN } from './praeferencer.mjs'
import { kandidater, faellesPortioner, opskrift, grundTekst, allergiTekst, ordListe, plusDage, dagTekst, SLOT_NAVN } from './faellesMaaltid.mjs'
import { saetMedlem, profilGem, profilSlet, vaelgMaaltid } from './faellesKlient.mjs'
import { kanLavesAf, ugensIndkoeb } from '../kunIndkoeb4419.mjs'

export const control = { minHeight: 44, minWidth: 44, maxWidth: '100%', font: 'inherit', whiteSpace: 'normal', background: '#1c1c18', color: '#edeae2', border: '1px solid #414139', borderRadius: 8, padding: '8px 14px' }
export const felt = { ...control, display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 6 }
const lille = { ...control, display: 'inline-block', width: 110, boxSizing: 'border-box', marginTop: 6 }
export const heading = { color: '#edeae2' }
export const raekke = { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }
const boks = { border: '1px solid #414139', borderRadius: 8, padding: 12, marginTop: 12 }
const tal = { textAlign: 'right', padding: '4px 6px', whiteSpace: 'nowrap' }
const navnCelle = { style: { padding: '2px 6px 2px 18px', overflowWrap: 'anywhere' } }
const dk = new Intl.NumberFormat('da-DK')
const ANDELE = [['0.25', 'et kvart af en voksenportion'], ['0.5', 'en halv voksenportion'], ['0.75', 'tre kvarte voksenportion'], ['1', 'en hel voksenportion']]

function Allergivalg({ id, valgt, onChange }) {
  return h('fieldset', { style: { border: 0, padding: 0, margin: '8px 0 0' } },
    h('legend', null, 'Allergier (fælles retter undgår dem)'),
    h('div', { style: raekke }, ...ALLERGI_NOEGLER.map(n => h('label', { key: n, style: { ...control, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 10px', minHeight: 40 } },
      h('input', { type: 'checkbox', id: `${id}-${n}`, 'aria-label': `${id === 'mig' ? 'Min allergi' : 'Barnets allergi'}: ${ALLERGI_NAVN[n]}`, checked: valgt.includes(n), onChange: e => onChange(e.target.checked ? [...valgt, n] : valgt.filter(v => v !== n)) }), ALLERGI_NAVN[n]))))
}

// Mit mål til fælles mad og mine allergier. Mål fra coachen er forudfyldt (saet_medlem kopierer dem serverside).
export function MineOplysninger({ mig, client, kør }) {
  const [kcal, setKcal] = useState(mig?.kcal_maal ?? '')
  const [protein, setProtein] = useState(mig?.protein_maal ?? '')
  const [allergier, setAllergier] = useState(mig?.allergier ?? [])
  const [ikke, setIkke] = useState((mig?.ikke_lide ?? []).join(', '))
  useEffect(() => { setKcal(mig?.kcal_maal ?? ''); setProtein(mig?.protein_maal ?? ''); setAllergier(mig?.allergier ?? []); setIkke((mig?.ikke_lide ?? []).join(', ')) },
    [mig?.kcal_maal, mig?.protein_maal, (mig?.allergier ?? []).join(','), (mig?.ikke_lide ?? []).join(',')])
  return h('div', { style: boks, 'aria-label': 'Mine oplysninger' },
    h('h4', { style: { ...heading, margin: 0 } }, 'Mig i den fælles mad'),
    h('p', { style: { margin: '4px 0 0' } }, 'Din portion af fælles retter regnes efter dit mål. Tomt felt bruger coachens mål.'),
    h('div', { style: raekke },
      h('label', null, 'Kcal pr. dag', h('input', { type: 'number', 'aria-label': 'Mit kcal pr. dag', inputMode: 'numeric', min: 800, max: 8000, value: kcal, style: lille, onChange: e => setKcal(e.target.value) })),
      h('label', null, 'Protein g pr. dag', h('input', { type: 'number', 'aria-label': 'Mit protein g pr. dag', inputMode: 'numeric', min: 20, max: 500, value: protein, style: lille, onChange: e => setProtein(e.target.value) }))),
    h(Allergivalg, { id: 'mig', valgt: allergier, onChange: setAllergier }),
    h('label', null, 'Kan ikke lide (ord med komma, fx svampe, fisk)', h('input', { 'aria-label': 'Mine kan ikke lide', value: ikke, style: felt, autoComplete: 'off', onChange: e => setIkke(e.target.value) })),
    h('div', { style: raekke }, h('button', { type: 'button', style: control,
      onClick: () => kør(() => saetMedlem(client, { kcal, protein, allergier, ikkeLide: ordListe(ikke) }), () => 'Dine oplysninger er gemt.') }, 'Gem mine oplysninger')))
}

// Børneprofiler: navn eller kælenavn, alder, portion som andel eller eget mål, allergier og "kan ikke lide".
export function Boern({ profiler, client, kør }) {
  const [redigerer, setRedigerer] = useState(null) // null = lukket, {} = nyt barn, { id, ... } = ret
  const start = p => setRedigerer(p ? { id: p.id, navn: p.navn, alder: String(p.alder), maade: p.andel != null ? 'andel' : 'maal', andel: p.andel != null ? String(Number(p.andel)) : '0.5', kcal: p.kcal_maal ?? '', protein: p.protein_maal ?? '', allergier: p.allergier ?? [], ikke: (p.ikke_lide ?? []).join(', ') }
    : { id: null, navn: '', alder: '', maade: 'andel', andel: '0.5', kcal: '', protein: '', allergier: [], ikke: '' })
  const r = redigerer
  const sæt = (k, v) => setRedigerer({ ...r, [k]: v })
  const portionTekst = p => (p.andel != null ? `${dk.format(Number(p.andel))} voksenportion` : `${dk.format(p.kcal_maal)} kcal, ${dk.format(p.protein_maal)} g protein pr. dag`)
  return h('div', { style: boks, 'aria-label': 'Børn' },
    h('h4', { style: { ...heading, margin: 0 } }, 'Børn i husstanden'),
    h('p', { style: { margin: '4px 0 0' } }, 'Børn har ingen konto. Kun husstanden ser dem; coachen gør ikke.'),
    profiler.length === 0 && h('p', null, 'Ingen børn endnu.'),
    profiler.length > 0 && h('ul', { 'aria-label': 'Børn', style: { paddingLeft: 20 } }, ...profiler.map(p => h('li', { key: p.id, style: { marginBottom: 6 } },
      h('strong', null, p.navn), ` · ${p.alder} år · ${portionTekst(p)}`,
      p.allergier?.length ? ` · allergi: ${allergiTekst(p.allergier)}` : '', p.ikke_lide?.length ? ` · kan ikke lide: ${p.ikke_lide.join(', ')}` : '',
      h('div', { style: raekke },
        h('button', { type: 'button', style: control, onClick: () => start(p) }, `Ret ${p.navn}`),
        h('button', { type: 'button', style: control, onClick: () => kør(() => profilSlet(client, p.id), () => `${p.navn} er fjernet.`) }, `Fjern ${p.navn}`))))),
    !r && h('div', { style: raekke }, h('button', { type: 'button', style: control, onClick: () => start(null) }, 'Tilføj barn')),
    r && h('div', { 'aria-label': r.id ? 'Ret barn' : 'Nyt barn', style: { marginTop: 8 } },
      h('label', null, 'Navn eller kælenavn', h('input', { 'aria-label': 'Barnets navn eller kælenavn', value: r.navn, style: felt, autoComplete: 'off', maxLength: 80, onChange: e => sæt('navn', e.target.value) })),
      h('label', null, 'Alder', h('input', { type: 'number', 'aria-label': 'Barnets alder', inputMode: 'numeric', min: 0, max: 17, value: r.alder, style: lille, onChange: e => sæt('alder', e.target.value) })),
      h('fieldset', { style: { border: 0, padding: 0, margin: '8px 0 0' } }, h('legend', null, 'Portion'),
        h('label', { style: { display: 'block' } }, h('input', { type: 'radio', name: 'barn-maade', checked: r.maade === 'andel', onChange: () => sæt('maade', 'andel') }), ' Andel af en voksenportion'),
        r.maade === 'andel' && h('select', { 'aria-label': 'Andel', value: r.andel, style: felt, onChange: e => sæt('andel', e.target.value) }, ...ANDELE.map(([v, t]) => h('option', { key: v, value: v }, t))),
        h('label', { style: { display: 'block', marginTop: 6 } }, h('input', { type: 'radio', name: 'barn-maade', checked: r.maade === 'maal', onChange: () => sæt('maade', 'maal') }), ' Eget mål pr. dag'),
        r.maade === 'maal' && h('div', { style: raekke },
          h('label', null, 'Kcal', h('input', { type: 'number', 'aria-label': 'Barnets kcal pr. dag', inputMode: 'numeric', min: 300, max: 5000, value: r.kcal, style: lille, onChange: e => sæt('kcal', e.target.value) })),
          h('label', null, 'Protein g', h('input', { type: 'number', 'aria-label': 'Barnets protein g pr. dag', inputMode: 'numeric', min: 5, max: 300, value: r.protein, style: lille, onChange: e => sæt('protein', e.target.value) })))),
      h(Allergivalg, { id: 'barn', valgt: r.allergier, onChange: v => sæt('allergier', v) }),
      h('label', null, 'Kan ikke lide (ord med komma)', h('input', { 'aria-label': 'Barnets kan ikke lide', value: r.ikke, style: felt, autoComplete: 'off', onChange: e => sæt('ikke', e.target.value) })),
      h('div', { style: raekke },
        h('button', { type: 'button', style: control, disabled: !r.navn.trim() || r.alder === '' || (r.maade === 'maal' && (r.kcal === '' || r.protein === '')),
          onClick: () => kør(() => profilGem(client, { id: r.id, navn: r.navn.trim(), alder: r.alder, andel: r.maade === 'andel' ? r.andel : null,
            kcal: r.maade === 'maal' ? r.kcal : null, protein: r.maade === 'maal' ? r.protein : null, allergier: r.allergier, ikkeLide: ordListe(r.ikke) }),
          () => { setRedigerer(null); return r.id ? 'Barnet er rettet.' : 'Barnet er tilføjet.' }) }, 'Gem barn'),
        h('button', { type: 'button', style: control, onClick: () => setRedigerer(null) }, 'Fortryd'))))
}

// Fælles aftensmad: én ret pr. dag de næste 7 dage, gram pr. person, fremgangsmåde. Retter, der rammer
// husstandens allergier eller "kan ikke lide", står som fravalgt med grund.
export function FaellesAftensmad({ today, maaltider, personerListe, client, kør, slot = 'aftensmad' }) {
  const [dato, setDato] = useState(today)
  const [vaelger, setVaelger] = useState(false)
  const [visFravalgt, setVisFravalgt] = useState(false)
  useEffect(() => { setDato(today); setVaelger(false) }, [today])
  const dage = Array.from({ length: 7 }, (_, i) => plusDage(today, i))
  const valgt = maaltider.find(m => m.dato === dato && m.slot === slot)
  const recipe = valgt ? opskrift(valgt.opskrift_id) : null
  // 4419: at bytte en valgt ret (Vælg en anden ret) foreslår kun retter, der kan laves af ugens indkøb (varerne i ugens
  // valgte retter). Findes ingen, står det, og intet nyt foreslås. En dag uden ret planlægges som før.
  const indkoeb = ugensIndkoeb(maaltider, dage, opskrift)
  const fraIndkoeb = Boolean(recipe) && indkoeb.size > 0
  const alle = kandidater(personerListe, slot)
  const passer = r => !fraIndkoeb || (r.id !== recipe?.id && kanLavesAf(r, indkoeb))
  const ok = alle.ok.filter(passer), fravalgt = alle.fravalgt.filter(f => passer(f.recipe))
  const portioner = recipe ? faellesPortioner(recipe, personerListe, slot) : null
  const udenMaal = personerListe.filter(p => !p.barn && !(p.kcal_maal && p.protein_maal)).map(p => p.navn)
  return h('div', { style: boks, 'aria-label': 'Fælles aftensmad' },
    h('h4', { style: { ...heading, margin: 0 } }, 'Fælles aftensmad'),
    h('p', { style: { margin: '4px 0 0' } }, 'Samme ret til alle, hver sin portion i gram efter eget mål.'),
    h('div', { role: 'group', 'aria-label': 'Dag', style: raekke }, ...dage.map(d => {
      const har = maaltider.some(m => m.dato === d && m.slot === slot)
      return h('button', { key: d, type: 'button', 'aria-pressed': d === dato, style: { ...control, borderColor: d === dato ? '#edeae2' : '#414139', fontWeight: d === dato ? 700 : 400 },
        onClick: () => { setDato(d); setVaelger(false) } }, `${dagTekst(d, today)}${har ? ' ✓' : ''}`)
    })),
    recipe && !vaelger && h('div', { 'aria-label': 'Valgt ret' },
      h('h5', { style: { ...heading, margin: '12px 0 4px', fontSize: '1.05em' } }, `${SLOT_NAVN[slot]} ${dagTekst(dato, today)}: ${recipe.name}`),
      h('p', { style: { margin: 0 } }, `${recipe.koekken ?? ''}${recipe.koekken ? ' · ' : ''}${recipe.minutter} minutter`),
      // 4268: én række pr. person under hver vare og en I alt-række, så tabellen har to kolonner og står helt i 390 px
      // med to eller tre voksne (før rullede den til siden i sin egen kasse, 4150).
      h('table', { 'aria-label': 'Gram pr. person', style: { borderCollapse: 'collapse', width: '100%', marginTop: 8, fontSize: '0.95em' } },
        h('thead', null, h('tr', null, h('th', { style: { textAlign: 'left', padding: '4px 6px' } }, 'Hvem'), h('th', { style: { textAlign: 'right', padding: '4px 6px' } }, 'Gram'))),
        ...portioner.samlet.map((s, i) => h('tbody', { key: s.foodId, 'aria-label': s.name },
          h('tr', { style: { borderTop: '1px solid #414139' } }, h('th', { colSpan: 2, scope: 'colgroup', style: { textAlign: 'left', padding: '6px 6px 2px' } }, s.name)),
          ...portioner.portioner.map(p => h('tr', { key: p.key }, h('td', navnCelle, p.navn), h('td', { style: tal }, `${p.items[i]?.grams ?? 0} g`))),
          h('tr', null, h('td', { style: { ...navnCelle.style, fontWeight: 700 } }, 'I alt'), h('td', { style: { ...tal, fontWeight: 700 } }, `${s.grams} g`)))),
        h('tbody', { 'aria-label': 'Kcal og protein' },
          h('tr', { style: { borderTop: '1px solid #414139' } }, h('th', { colSpan: 2, scope: 'colgroup', style: { textAlign: 'left', padding: '6px 6px 2px' } }, 'Kcal og protein')),
          ...portioner.portioner.map(p => h('tr', { key: p.key }, h('td', navnCelle, p.navn), h('td', { style: tal }, `${dk.format(Math.round(p.totals.kcal))} kcal, ${Math.round(p.totals.protein)} g`))))),
      udenMaal.length > 0 && h('p', { role: 'note', style: { margin: '6px 0 0' } }, `${udenMaal.join(', ')} har ikke sat et mål endnu og får grundportionen.`),
      recipe.krydderier?.length > 0 && h('p', { style: { margin: '6px 0 0' } }, `Krydderier: ${recipe.krydderier.join(', ')}.`),
      h('ol', { 'aria-label': 'Sådan gør I', style: { paddingLeft: 20 } }, ...recipe.steps.map((s, i) => h('li', { key: i }, s))),
      h('div', { style: raekke },
        h('button', { type: 'button', style: control, onClick: () => setVaelger(true) }, 'Vælg en anden ret'),
        h('button', { type: 'button', style: control, onClick: () => kør(() => vaelgMaaltid(client, { dato, opskrift: null, slot }), () => 'Den fælles aftensmad er fjernet.') }, 'Fjern fælles aftensmad'))),
    (!recipe || vaelger) && h('div', { 'aria-label': 'Vælg ret' },
      fraIndkoeb && ok.length === 0 && fravalgt.length === 0
        ? h('p', { role: 'status', 'data-ingen-fra-indkoeb': '', style: { margin: '12px 0 4px' } }, 'Ingen anden ret kan laves af ugens indkøb, så der foreslås ikke noget nyt.')
        : h('p', { style: { margin: '12px 0 4px' } }, `${ok.length} retter passer alle i husstanden ${dagTekst(dato, today)}${fraIndkoeb ? ' og kan laves af ugens indkøb' : ''}`),
      h('ul', { 'aria-label': 'Retter', style: { paddingLeft: 0, listStyle: 'none' } }, ...ok.map(r => h('li', { key: r.id, style: { ...raekke, alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid #414139', padding: '6px 0' } },
        h('span', null, h('strong', null, r.name), ` · ${r.koekken ?? ''} ${r.minutter} min`),
        h('button', { type: 'button', style: control, onClick: () => kør(() => vaelgMaaltid(client, { dato, opskrift: r.id, slot }), () => { setVaelger(false); return `${r.name} er valgt ${dagTekst(dato, today)}` }) }, `Vælg ${r.name}`)))),
      fravalgt.length > 0 && h('div', null,
        h('button', { type: 'button', style: control, 'aria-expanded': visFravalgt, onClick: () => setVisFravalgt(!visFravalgt) }, `${visFravalgt ? 'Skjul' : 'Vis'} ${fravalgt.length} fravalgte retter`),
        visFravalgt && h('ul', { 'aria-label': 'Fravalgte retter', style: { paddingLeft: 20 } }, ...fravalgt.map(f => h('li', { key: f.recipe.id, style: { marginBottom: 6 } },
          h('strong', null, f.recipe.name), ': ', f.grunde.map(grundTekst).join('; '),
          // Allergi er et hårdt filter. Er det kun "kan ikke lide", må husstanden vælge retten alligevel.
          f.grunde.every(g => g.slags === 'ikke_lide') && h('div', { style: raekke }, h('button', { type: 'button', style: control,
            onClick: () => kør(() => vaelgMaaltid(client, { dato, opskrift: f.recipe.id, slot }), () => { setVaelger(false); return `${f.recipe.name} er valgt ${dagTekst(dato, today)}` }) }, `Vælg ${f.recipe.name} alligevel`)))))),
      recipe && h('div', { style: raekke }, h('button', { type: 'button', style: control, onClick: () => setVaelger(false) }, 'Behold valget'))))
}
