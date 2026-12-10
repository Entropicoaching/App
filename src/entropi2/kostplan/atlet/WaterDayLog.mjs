import * as React from 'react'
const { useEffect, useLayoutEffect, useMemo, useRef, useState } = React
import { createWaterDayLog, waterLimits, waterQuantity } from './waterDayLogModel.mjs'
import WaterGoal, { vandmaalTekst } from './WaterGoal.mjs'
import { readWaterGoal, saveWaterGoal, serverWaterGoal, waterGoalKey, waterGoalLimits, waterGoalValue } from './waterGoalModel.mjs'
import { useDayRow, useWaterTarget } from '../../u7/useDayRow.mjs'
import { u7Enabled } from '../../u7/flag.mjs'

const control = { minHeight: 44, minWidth: 44, font: 'inherit', maxWidth: '100%', boxSizing: 'border-box' }
// Ordre 1685: knapperne får samme farver som Dit væskemål (WaterGoal), så de kan læses i lys og mørk tilstand.
// Deaktiveret knap beholder læsbar tekst og står tydeligt som knap med stiplet kant.
const knap = { ...control, background: '#1c1c18', color: '#edeae2', border: '1px solid #414139', borderRadius: 8, padding: '8px 14px' }
const knapStil = disabled => disabled ? { ...knap, border: '1px dashed #858579', cursor: 'default' } : { ...knap, cursor: 'pointer' }
const time = new Intl.DateTimeFormat('da-DK', { timeZone: 'Europe/Copenhagen', hour: '2-digit', minute: '2-digit' })

const mlTal = value => new Intl.NumberFormat('da-DK').format(Math.round(value))

export default function WaterDayLog({ enabled = false, athleteId, date, client, currentDay, storage, gateRef, u7DayData, compact = false }) {
  const scope = useMemo(() => ({ enabled, athleteId, date, client, currentDay, storage, gateRef }),
    [enabled, athleteId, date, client, currentDay, storage, gateRef])
  const live = useRef(null)
  const [record, setRecord] = useState(null)
  const [quantity, setQuantity] = useState('')
  const [error, setError] = useState('')
  const [edit, setEdit] = useState(null)
  const [syncFailed, setSyncFailed] = useState(false)
  const saveSeq = useRef(0)
  const pendingEdit = useRef(null)
  // 2942: dagens eget vandmål kan sættes direkte i Kost i dag (felt og Gem mål); samme gemning som i laget.
  const [maalUdkast, setMaalUdkast] = useState('')
  const [maalBesked, setMaalBesked] = useState('')
  const [, setMaalGemt] = useState(0)
  const [maalAaben, setMaalAaben] = useState(false)
  // U7: med tabellerne gemmes dagens total og væskemålet også i databasen; uden dem som i U6.
  const u7 = enabled === true && u7Enabled('dayData', u7DayData)
  const day = useDayRow({ enabled: u7, client, athleteId, date, storage })
  const target = useWaterTarget({ enabled: u7, client, athleteId, date })
  const shared = day.status === 'ready'
  const seeded = useRef(null)
  useLayoutEffect(() => {
    let active = true
    live.current = scope
    if (gateRef) gateRef.current = enabled === true ? { athleteId, date, client, preview: false } : null
    const controller = createWaterDayLog({ enabled, athleteId, date, storage, currentDay,
      isCurrent: () => active && live.current === scope && (!gateRef ||
        (gateRef.current?.athleteId === athleteId && gateRef.current.date === date
          && gateRef.current.client === client && gateRef.current.preview === false)) })
    setRecord(controller ? { scope, controller, snapshot: controller.snapshot() } : null)
    setQuantity(''); setError(''); setEdit(null); setSyncFailed(false); saveSeq.current += 1; pendingEdit.current = null
    return () => {
      active = false
      pendingEdit.current = null
      if (live.current === scope) live.current = null
      if (gateRef) gateRef.current = null
      controller?.dispose()
    }
  }, [scope, enabled, athleteId, date, client, storage, currentDay, gateRef])
  const matches = enabled === true && record?.scope === scope
  const controller = matches ? record.controller : null, s = matches ? record.snapshot : null
  // Ordre 1873: "i din profil" står kun, når serveren har gemt. Det lokale tal ændres aldrig; et sent svar for en anden dag eller en nyere skrivning ignoreres.
  // 3211: day.save sender én ad gangen pr. dag (saveDaily), så det nyeste tryks total er den sidste skrivning.
  const send = total => {
    const seq = ++saveSeq.current
    Promise.resolve(day.save({ water_ml: Math.min(total, 50000) })).catch(() => 'error').then(result => {
      if (live.current === scope && saveSeq.current === seq) setSyncFailed(result !== 'saved')
    })
  }
  // 3211: første synk pr. dag. Har databasen mere vand end telefonen (en anden enhed), lægges
  // forskellen ind her; har telefonen mere, sendes telefonens total. Ingen af dem taber vand.
  const serverMl = shared ? (day.row?.water_ml ?? 0) : null
  useEffect(() => {
    if (serverMl == null || !controller?.isCurrent() || seeded.current === scope) return
    const snap = controller.snapshot()
    // 3545: også med en ulæselig post på telefonen lægges databasens vand ind; ellers overskriver
    // første tryk dagens total i databasen med telefonens lille total.
    if (snap.status !== 'ready' && snap.status !== 'saved' && snap.status !== 'unreadable') return
    seeded.current = scope
    // Over 10.000 ml lægges forskellen ind i flere poster, så totalen ikke bliver mindre end databasens.
    let rest = serverMl - snap.totalMl, added = false
    while (rest > 0 && controller.snapshot().entries.length < waterLimits.entries) {
      const ml = Math.min(rest, waterLimits.ml)
      if (!controller.add(String(ml))) break
      added = true; rest -= ml
    }
    if (added) setRecord({ scope, controller, snapshot: controller.snapshot() })
    else if (snap.totalMl > serverMl) send(snap.totalMl)
  }, [serverMl, controller, scope])
  // 3211: kunne totalen ikke sendes (intet net), sendes den igen, når telefonen er online.
  useEffect(() => {
    const w = globalThis.window
    if (!syncFailed || !shared || !controller || typeof w?.addEventListener !== 'function') return undefined
    const retry = () => { if (live.current === scope && controller.isCurrent()) send(controller.snapshot().totalMl) }
    w.addEventListener('online', retry)
    return () => w.removeEventListener('online', retry)
  }, [syncFailed, shared, controller, scope])
  if (enabled !== true) return null
  const update = action => {
    if (live.current !== scope || !controller?.isCurrent()) return false
    const changed = action(), snapshot = controller.snapshot()
    setRecord({ scope, controller, snapshot })
    if (changed && shared) send(snapshot.totalMl)
    setError(changed ? '' : snapshot.status === 'conflict'
      ? 'Registreringen er ændret eller fjernet i den lokale lagring. Rettelsen er ikke gemt. Genåbn visningen for at læse den aktuelle log.'
      : snapshot.status === 'unconfirmed'
        ? 'Rettelsen kunne ikke bekræftes. Dit udkast er bevaret. Prøv Gem rettelse igen eller vælg Annuller.'
        : 'Registreringen kunne ikke ændres. Kontrollér mængden og at du stadig viser i dag.')
    return changed
  }
  const editing = edit?.scope === scope && edit.controller === controller ? edit : null
  // 1899: i "Kost i dag" én linje med to knapper. Samme væskelog og samme gemning; mål og rettelser ligger under Uge og indkøb.
  if (compact) {
    let goal = target.status === 'ready' ? serverWaterGoal(target.goal) : null
    if (!goal) { try { goal = readWaterGoal(storage === undefined ? globalThis.localStorage : storage, athleteId) } catch { goal = null } }
    const canAdd = !!s && s.entries.length < waterLimits.entries
    const device = (() => { try { return storage === undefined ? globalThis.localStorage : storage } catch { return null } })()
    const gemMaal = async event => {
      event.preventDefault()
      if (waterGoalValue(maalUdkast) === null) { setMaalBesked(`Skriv et mål mellem ${mlTal(waterGoalLimits.min)} og ${mlTal(waterGoalLimits.max)} ml.`); return }
      const before = readWaterGoal(device, athleteId)
      const saved = saveWaterGoal(device, athleteId, maalUdkast)
      if (saved === null) { setMaalBesked('Målet kunne ikke gemmes på denne enhed. Prøv igen.'); return }
      if (target.status === 'ready') {
        // Ordre 3373: serverens svar afventes; ved fejl rulles telefonens mål tilbage, og atleten får en tekst.
        const result = await Promise.resolve(target.save(saved)).catch(() => 'error')
        if (result !== 'saved') {
          try { if (before) saveWaterGoal(device, athleteId, String(before)); else device?.removeItem(waterGoalKey(athleteId)) } catch { /* telefonen kunne ikke rulles tilbage */ }
          if (live.current === scope) { setMaalBesked('Målet blev ikke gemt i din profil. Prøv igen.'); setMaalGemt(n => n + 1) }
          return
        }
        if (live.current !== scope) return
      }
      setMaalUdkast(''); setMaalBesked(''); setMaalAaben(false); setMaalGemt(n => n + 1)
    }
    const visMaalFelt = !!s && !goal && target.status !== 'loading'
    return React.createElement('div', { 'data-water-compact': '', style: { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 12 } },
      React.createElement('span', { style: { fontWeight: 600 } }, 'Vand'),
      React.createElement('span', { role: 'status', 'aria-live': 'polite', style: { flex: '1 1 auto' } },
        s ? `${mlTal(s.totalMl)}${goal ? ` af ${mlTal(goal)}` : ''} ml` : 'Ikke klar'),
      React.createElement('span', { style: { display: 'flex', gap: 8 } },
        ...[250, 500].map(amount => React.createElement('button', { key: amount, type: 'button', style: { ...knapStil(!canAdd), padding: '8px 10px', whiteSpace: 'nowrap' }, disabled: !canAdd,
          'aria-label': `Drukket ${amount} ml vand`, onClick: () => update(() => controller.add(String(amount))) }, `+ ${amount} ml`))),
      visMaalFelt && !maalAaben && React.createElement('button', { type: 'button', 'data-water-goal-open': '', onClick: () => setMaalAaben(true),
        style: { background: 'none', border: 'none', padding: '8px 4px', color: 'inherit', textDecoration: 'underline', cursor: 'pointer', font: 'inherit', fontSize: '0.85em' } }, 'Sæt mål'),
      visMaalFelt && maalAaben && React.createElement('form', { 'data-water-compact-goal': '', onSubmit: gemMaal, style: { flexBasis: '100%', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' } },
        React.createElement('input', { type: 'text', inputMode: 'numeric', value: maalUdkast, placeholder: 'Dit eget mål, ml', 'aria-label': 'Dagens væskemål i milliliter',
          style: { ...knap, cursor: 'text', width: '11rem' }, onChange: event => { setMaalUdkast(event.currentTarget.value); setMaalBesked('') } }),
        React.createElement('button', { type: 'submit', style: knapStil(false) }, 'Gem mål'),
        React.createElement('small', { style: { flexBasis: '100%', opacity: 0.75 } }, vandmaalTekst(target.status === 'ready'))),
      maalBesked && React.createElement('p', { role: 'alert', style: { flexBasis: '100%', margin: 0 } }, maalBesked),
      error && React.createElement('p', { role: 'alert', style: { flexBasis: '100%', margin: 0 } }, error))
  }
  // U1: the goal and the filling glass stay visible; the detailed log folds below.
  // U9 (Marc 11. nov.): folden gentog glassets tal og knapper. Nu én lukket linje til andre mængder og rettelser.
  return React.createElement('div', null,
    s && React.createElement(WaterGoal, { athleteId, storage, totalMl: s.totalMl,
      ...(target.status === 'ready' ? { serverGoal: target.goal, onGoalSaved: target.save } : {}),
      canAdd: s.entries.length < waterLimits.entries, add: value => update(() => controller.add(value)) }),
    React.createElement('details', { style: { padding: 16, overflowWrap: 'anywhere' } },
    React.createElement('summary', { style: { ...control, cursor: 'pointer', padding: 12 } }, 'Ret dagens vand'),
    React.createElement('p', null, shared ? 'Gemmes på denne enhed og i din profil, så dagens vand følger med til en ny telefon.' : 'Kun lokal lagring på denne enhed. Deles ikke med din coach.'),
    !s && React.createElement('p', { role: 'status' }, 'Væskeloggen er kun tilgængelig for den aktuelle atlet og i dag.'),
    s && React.createElement('div', null,
      React.createElement('label', null, 'Drukket vand (ml)',
        React.createElement('input', { type: 'number', inputMode: 'numeric', min: 1, max: waterLimits.ml, step: 1,
          'aria-label': 'Drukket vand i milliliter', style: control, value: quantity,
          onChange: event => { if (live.current === scope) { setQuantity(event.currentTarget.value); setError('') } } })),
      React.createElement('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 8, marginBlock: 8 } },
        React.createElement('button', { type: 'button', style: knapStil(waterQuantity(quantity) === null || s.entries.length >= waterLimits.entries), disabled: waterQuantity(quantity) === null || s.entries.length >= waterLimits.entries,
          onClick: () => update(() => {
            const added = controller.add(quantity)
            if (added) setQuantity('')
            return added
          }) }, 'Tilføj drukket vand')),
      s.entries.length > 0 && React.createElement('ul', { 'aria-label': 'Registreringer af drukket vand' },
        ...s.entries.map(entry => React.createElement('li', { key: entry.id },
          React.createElement('span', null, `${entry.ml} ml · ${time.format(new Date(entry.at))}`),
          React.createElement('button', { type: 'button', style: knapStil(false),
            'aria-label': `Ret mængde for vandregistrering ${entry.id}: ${entry.ml} ml klokken ${time.format(new Date(entry.at))}`,
            onClick: () => {
              if (live.current !== scope || !controller?.isCurrent() || !controller.snapshot().entries.includes(entry)) return
              const draft = { scope, controller, entry, value: String(entry.ml) }
              pendingEdit.current = draft; setEdit(draft); setError('')
            } }, 'Ret mængde'),
          React.createElement('button', { type: 'button', style: knapStil(false),
            'aria-label': `Fjern vandregistrering ${entry.id}: ${entry.ml} ml klokken ${time.format(new Date(entry.at))}`,
            onClick: () => {
              if (update(() => controller.remove(entry.id)) && pendingEdit.current?.entry.id === entry.id) {
                pendingEdit.current = null; setEdit(null)
              }
            } }, 'Fjern registrering'),
          editing?.entry === entry && React.createElement('div', { role: 'group', 'aria-label': `Ret mængde for vandregistrering ${entry.id}` },
            React.createElement('label', null, 'Ret mængde (ml)',
              React.createElement('input', { type: 'number', inputMode: 'numeric', min: 1, max: waterLimits.ml, step: 1,
                'aria-label': `Ret vandmængde i milliliter for registrering ${entry.id}`, style: control, value: editing.value,
                onChange: event => {
                  if (live.current !== scope || !controller?.isCurrent() || pendingEdit.current !== editing) return
                  const draft = { ...editing, value: event.currentTarget.value }
                  pendingEdit.current = draft; setEdit(draft); setError('')
                } })),
            waterQuantity(editing.value) === null && React.createElement('p', { role: 'status' }, `Angiv hele ml fra 1 til ${waterLimits.ml}.`),
            React.createElement('button', { type: 'button', style: knapStil(waterQuantity(editing.value) === null), disabled: waterQuantity(editing.value) === null,
              onClick: () => {
                if (pendingEdit.current !== editing) return
                if (update(() => controller.update(editing.entry, editing.value))) { pendingEdit.current = null; setEdit(null) }
              } }, 'Gem rettelse'),
            React.createElement('button', { type: 'button', style: knapStil(false),
              onClick: () => {
                if (live.current !== scope || !controller?.isCurrent() || pendingEdit.current !== editing) return
                pendingEdit.current = null; setEdit(null); setError('')
              } }, 'Annuller'))))),
      React.createElement('p', { role: 'status' }, s.status === 'saved' ? (shared ? (syncFailed ? 'Gemt på denne enhed. Ikke sendt til din profil endnu; prøv igen senere.' : 'Gemt på denne enhed og i din profil.') : 'Gemt på denne enhed. Deles ikke med din coach.')
        : s.status === 'ready' ? null
          : s.status === 'unreadable' ? 'Lokal lagring kunne ikke læses sikkert. Nye ændringer vises kun her, indtil visningen lukkes; tidligere data overskrives ikke.'
            : 'Lagringen kunne ikke bekræftes. Listen vises kun her, indtil visningen lukkes; genåbning kan vise andre registreringer.')),
    error && React.createElement('p', { role: 'alert' }, error)))
}
