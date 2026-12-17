// Ordre 4382: "Generér næste uge" i coachens Kost & mål, når den viste uge er sendt, og intet ligger fra næste mandag
// (naesteUgeValg). Samme regnemodel som "Første uge ud fra kostønskerne" (lavFoersteUge) og samme mål
// (athletes.kcal_target og protein_target). Ugen skrives som udkast; intet sendes, før coachen trykker Send uge.
import * as React from 'react'
import { primaryButton } from './formStyles.mjs'
import { laesPraef, laesCoachHusstande } from '../praeferencer/praefKlient.mjs'
import { lavFoersteUge } from './foersteUgeModel.mjs'
import { dagNavn } from './claudeWeekModel.mjs'
import { NAESTE_UGE } from './naesteUgeModel.mjs'

const h = React.createElement
const tal = value => new Intl.NumberFormat('da-DK', { maximumFractionDigits: 0 }).format(value)

export default function NaesteUge({ client, athlete, today, valg, onUge }) {
  const [praef, setPraef] = React.useState(null) // { findes, praef }
  const [personer, setPersoner] = React.useState(1)
  const [arbejder, setArbejder] = React.useState(false)
  const [fejl, setFejl] = React.useState('')
  React.useEffect(() => {
    if (!client || !athlete?.id) return undefined
    let aktiv = true
    setPraef(null); setFejl('')
    laesPraef(client, athlete.id).then(r => { if (aktiv) setPraef(r) })
    laesCoachHusstande(client).then(rows => {
      if (!aktiv) return
      const egen = rows.find(r => r.athlete_id === athlete.id)
      setPersoner(egen ? Math.max(1, (egen.antal_medlemmer ?? 1) + 0.5 * (egen.antal_boern ?? 0)) : 1)
    })
    return () => { aktiv = false }
  }, [client, athlete?.id])
  // Før migrationen (eller ved læsefejl) står kun "Start fra sidste uge".
  if (!valg || !praef || praef.findes !== 'ja') return null
  const raekke = praef.praef
  const lav = async () => {
    if (arbejder || !raekke) return
    setArbejder(true); setFejl('')
    try {
      const { week, noter } = await lavFoersteUge({ client, athlete, today, praefRow: raekke, personer, start: valg.start, begrundelse: NAESTE_UGE })
      onUge?.(week, noter)
    } catch (e) { setFejl(e?.message || 'Ugen kunne ikke laves. Prøv igen.') } finally { setArbejder(false) }
  }
  const maal = Number(athlete.kcal_target) > 0 && Number(athlete.protein_target) > 0
    ? ` med samme mål (${tal(athlete.kcal_target)} kcal · ${tal(athlete.protein_target)} g protein)` : ''
  return h('section', { 'data-naeste-uge': valg.start, style: { textAlign: 'left', overflowWrap: 'anywhere', margin: '0 0 16px' } },
    h('h3', { style: { marginBottom: 8 } }, 'Næste kostuge'),
    h('p', { style: { margin: '0 0 8px' } }, `Ugen ${dagNavn(valg.start)} til ${dagNavn(valg.end)} mangler.`),
    h('button', { type: 'button', style: { ...primaryButton, width: '100%', minHeight: 44 }, disabled: !raekke || arbejder, 'data-generer-naeste-uge': valg.start, onClick: lav },
      arbejder ? 'Laver ugen…' : 'Generér næste uge'),
    h('p', { style: { margin: '6px 0 0', fontSize: 14 } }, raekke
      ? `Regnemodellen laver ugen ud fra kostønskerne${maal}. Den sendte uge røres ikke, og intet sendes, før du trykker Send uge til atleten.`
      : 'Atleten har ikke svaret på kostønskerne endnu. Brug Start fra sidste uge nedenfor, eller bed atleten svare under Kost.'),
    fejl && h('p', { role: 'alert' }, fejl, /Regnemodellen stoppede/.test(fejl) ? ' Brug Start fra sidste uge nedenfor, eller ret kostønskerne og tryk igen.' : ''))
}
