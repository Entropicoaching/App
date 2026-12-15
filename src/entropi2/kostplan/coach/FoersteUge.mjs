// Ordre 4191: "Første uge ud fra kostønskerne" i coachens Kost & mål, når atleten ingen uge har. Coachen ser svarene,
// kan rette dem (samme skema som atleten), vælger startdag og laver ugen som udkast med ét tryk. Derefter står ugen
// som Udkast fra Claude med "Send uge til atleten" (det ene tryk, der godkender). Vises ikke før migrationen.
import * as React from 'react'
import { button, primaryButton } from './formStyles.mjs'
import KostPraeferencer from '../praeferencer/KostPraeferencer.mjs'
import { laesPraef, praefTekst, laesCoachHusstande } from '../praeferencer/praefKlient.mjs'
import { lavFoersteUge, naesteMandag } from './foersteUgeModel.mjs'
import { plusDage, dagNavn } from './claudeWeekModel.mjs'

const h = React.createElement

export function startValg(today) {
  return [{ key: 'mandag', dato: naesteMandag(today), tekst: `Næste mandag (${dagNavn(naesteMandag(today))})` },
    { key: 'imorgen', dato: plusDage(today, 1), tekst: `I morgen (${dagNavn(plusDage(today, 1))})` }]
}

export default function FoersteUge({ client, athlete, today, onUge }) {
  const [praef, setPraef] = React.useState(null) // { findes, praef }
  const [personer, setPersoner] = React.useState(1)
  const [start, setStart] = React.useState('mandag')
  const [arbejder, setArbejder] = React.useState(false)
  const [fejl, setFejl] = React.useState('')
  const [noter, setNoter] = React.useState([])
  React.useEffect(() => {
    if (!client || !athlete?.id) return undefined
    let aktiv = true
    setPraef(null); setFejl(''); setNoter([])
    laesPraef(client, athlete.id).then(r => { if (aktiv) setPraef(r) })
    laesCoachHusstande(client).then(rows => {
      if (!aktiv) return
      const egen = rows.find(r => r.athlete_id === athlete.id)
      setPersoner(egen ? Math.max(1, (egen.antal_medlemmer ?? 1) + 0.5 * (egen.antal_boern ?? 0)) : 1)
    })
    return () => { aktiv = false }
  }, [client, athlete?.id])
  if (!praef || praef.findes !== 'ja') return null
  const raekke = praef.praef
  const valg = startValg(today)
  const lav = async () => {
    if (arbejder || !raekke) return
    setArbejder(true); setFejl(''); setNoter([])
    try {
      const { week, noter: nye } = await lavFoersteUge({ client, athlete, today, praefRow: raekke, personer, start: valg.find(v => v.key === start)?.dato ?? null })
      setNoter(nye)
      onUge?.(week, nye)
    } catch (e) { setFejl(e?.message || 'Ugen kunne ikke laves. Prøv igen.') } finally { setArbejder(false) }
  }
  return h('section', { 'data-foerste-uge': raekke ? 'klar' : 'uden-svar', style: { textAlign: 'left', overflowWrap: 'anywhere', marginTop: 12 } },
    h('h3', { style: { marginBottom: 8 } }, 'Første uge ud fra kostønskerne'),
    h('p', { style: { margin: '0 0 8px' }, 'data-praef-tekst': true }, raekke ? praefTekst(raekke) : 'Atleten har ikke svaret på kostønskerne endnu. Udfyld dem her fra samtalen, eller bed atleten svare under Kost.'),
    personer > 1 && h('p', { style: { margin: '0 0 8px', fontSize: 14 } }, `Budgettet deles på husstandens ${personer} portioner.`),
    h('details', { 'data-praef-skema': true, open: !raekke, style: { margin: '0 0 12px' } },
      h('summary', { style: { minHeight: 44, cursor: 'pointer' } }, raekke ? 'Se eller ret kostønskerne' : 'Udfyld kostønskerne'),
      h(KostPraeferencer, { client, athleteId: athlete.id, hvem: 'atleten', onGemt: ny => setPraef({ findes: 'ja', praef: ny }) })),
    h('div', { role: 'group', 'aria-label': 'Startdag', style: { display: 'flex', flexWrap: 'wrap', gap: 8, margin: '0 0 8px' } },
      ...valg.map(v => h('button', { key: v.key, type: 'button', style: { ...button, minHeight: 44, fontWeight: start === v.key ? 700 : 400 }, 'aria-pressed': start === v.key, disabled: arbejder, onClick: () => setStart(v.key) }, v.tekst))),
    h('button', { type: 'button', style: { ...primaryButton, width: '100%' }, disabled: !raekke || arbejder, 'data-lav-foerste-uge': true, onClick: lav },
      arbejder ? 'Laver ugen…' : 'Lav første uge (udkast)'),
    h('p', { style: { margin: '6px 0 0', fontSize: 14 } }, 'Regnemodellen vælger rigtige opskrifter efter ønskerne, holder målet inden for 5 % og undgår allergener. Intet sendes, før du trykker Send uge til atleten.'),
    noter.length > 0 && h('ul', { 'data-foerste-uge-noter': true, style: { paddingLeft: 18, margin: '8px 0 0' } }, ...noter.map((n, i) => h('li', { key: i }, n))),
    fejl && h('p', { role: 'alert' }, fejl, /Regnemodellen stoppede/.test(fejl) ? ' Ret kostønskerne (mere tid, færre fravalg eller større budget) og tryk igen.' : ''))
}
