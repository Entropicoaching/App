import { visibleRpeNote } from '../rpeEvidence.mjs'
import { calendarTime } from '../athlete/kostNumbers.mjs'

import { parseInputNumber, inputInteger, optionalInput } from '../inputValues.js'
import { calendarDay } from '../calendarDate.js'
import { danskFejl } from '../danskFejl.js'
import { erDublet } from '../genforsoegsId.mjs'

// ORDRE 377: flyttet uændret fra src/Dashboard.jsx (se docs/DASHBOARD-KORT.md).
// Skrivning om en atlet: stævneplan, opvarmning, opret/ret/fjern atlet,
// stævneresultat, samt eksport (træningsdata og sikkerhedskopi).
// Handler-fabrik: Dashboard kalder den i hvert render.
import { supabase } from '../supabase'
import { normalizeAthleteLoginEmail } from '../athleteOnboarding'
import { nextWeekStartDate } from '../weekDates'

// Ordre 3855 (Marc 10. dec., dom om 3622): rettes eller slettes et stævneresultat, genberegnes rekorden, så den
// kan falde. For hvert løft, hvor den gamle værdi er væk eller lavere: stævnets egen rekordrække (samme dato,
// vægt og 1 rep) fjernes, og atletens maks sænkes til det bedste, der er tilbage i andre stævner og rekorder,
// men kun hvis maks var netop den gamle værdi. Intet tilbage lader maks stå. Giver løftene, der fejlede.
const REKORD_NAVN = { squat: 'Squat', bench: 'Bænkpres', deadlift: 'Dødløft' }
async function genberegnRekord({ athlete, gammel, ny = {}, meetDate, resultatId }) {
  const fejlede = []
  const opdateret = {}
  const lifts = ['squat', 'bench', 'deadlift'].filter(k => {
    const g = parseInputNumber(gammel?.[k])
    return g !== null && g > 0 && g > (parseInputNumber(ny[k]) || 0)
  })
  if (!lifts.length) return { fejlede, opdateret }
  const { data: rest, error: restFejl } = await supabase.from('meet_results').select('id, squat, bench, deadlift').eq('athlete_id', athlete.id)
  const { data: prs, error: prFejl } = await supabase.from('personal_records').select('id, exercise_name, weight, reps, logged_at').eq('athlete_id', athlete.id)
  if (restFejl || prFejl || !Array.isArray(rest) || !Array.isArray(prs)) return { fejlede: lifts, opdateret }
  for (const k of lifts) {
    const navn = REKORD_NAVN[k]
    const g = parseInputNumber(gammel[k])
    try {
      const staevnePr = prs.filter(r => r.exercise_name === navn && Number(r.weight) === g && Number(r.reps) === 1 && calendarDay(r.logged_at) === calendarDay(meetDate))
      for (const r of staevnePr) {
        const { error } = await supabase.from('personal_records').delete().eq('id', r.id)
        if (error) throw error
      }
      const vaek = new Set(staevnePr.map(r => r.id))
      const kandidater = [
        ...rest.filter(r => r.id !== resultatId).map(r => Number(r[k])),
        ...prs.filter(r => r.exercise_name === navn && !vaek.has(r.id)).map(r => Number(r.weight)),
      ].filter(v => Number.isFinite(v) && v > 0)
      if (ny[k] != null && Number(ny[k]) > 0) kandidater.push(Number(ny[k]))
      if (!kandidater.length || parseInputNumber(athlete[k]) !== g) continue
      const bedst = Math.max(...kandidater)
      if (bedst < g) opdateret[k] = bedst
    } catch { fejlede.push(k) }
  }
  if (Object.keys(opdateret).length) {
    const { error } = await supabase.from('athletes').update(opdateret).eq('id', athlete.id)
    if (error) { fejlede.push(...Object.keys(opdateret)); return { fejlede, opdateret: {} } }
  }
  return { fejlede, opdateret }
}

// Ordre 1600: coachen retter login-mailen på en atlet, der endnu ikke er koblet
// (samme normalisering som addAthlete og claim-rpc'en). En koblet atlets mail
// ændres aldrig: tjekkes her og igen i selve skrivningen (.is('user_id', null)).
export const GYLDIG_MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export async function retAtletMail({ athlete, email, client = supabase } = {}) {
  if (!athlete?.id || athlete.user_id !== null) {
    return { ok: false, besked: 'Atleten er allerede koblet til sin konto, så mailen kan ikke ændres.' }
  }
  const mail = normalizeAthleteLoginEmail(email)
  if (!GYLDIG_MAIL.test(mail)) return { ok: false, besked: 'Skriv en gyldig mail, fx navn@eksempel.dk.' }
  if (mail === normalizeAthleteLoginEmail(athlete.email)) return { ok: true, athlete, besked: 'Mailen er uændret.' }
  let data, error
  try {
    ({ data, error } = await client.from('athletes').update({ email: mail })
      .eq('id', athlete.id).is('user_id', null).select())
  } catch (thrown) {
    error = thrown || new Error('save failed')
  }
  if (error?.code === '23505') return { ok: false, besked: 'En anden af dine atleter har allerede den mail.' }
  if (error) return { ok: false, besked: 'Mailen blev ikke gemt. Prøv igen.' }
  const opdateret = Array.isArray(data) ? data[0] : data
  if (!opdateret) return { ok: false, besked: 'Mailen blev ikke gemt. Atleten er måske lige blevet koblet, så åbn profilen igen.' }
  return { ok: true, athlete: opdateret, besked: 'Mailen er gemt. Kopiér invitationen igen, så atleten får den nye mail.' }
}

const warmupGemmerNu = new Set()
// Handlerne bygges i hvert render, så låsen mod dobbelt oprettelse ligger her (ordre 3595).
let opretterAtlet = false

export function lavAtletHandlinger({
  askConfirm, editData, emptyNewAthlete, exerciseLibrary, fetchAthletePRs, fetchMeetPlan,
  fetchMeetResults, fetchWarmupTemplates, meetPlanForm, meetResultForm, newAthlete, openProfile,
  selectedAthlete, session, setAddingWeek, setAddStep, setAthletes, setEditing,
  setEditingWarmup, setExportingBackup, setExportingTraening, setLastBackup, setMeetResultForm, setMeetResults,
  setNewAthlete, setSaving, setSavingMeetPlan, setSelectedAthlete, setShowAddModal, setShowDeleteModal,
  setView, setWarmupNewStep, setWeekForm, showFlash, warmupTemplates,
}) {
  async function saveMeetPlan(athleteId) {
    const attemptKeys = ['squat1', 'squat2', 'squat3', 'bench1', 'bench2', 'bench3', 'dead1', 'dead2', 'dead3']
    if (attemptKeys.some(k => !optionalInput(meetPlanForm[k]) && parseInputNumber(meetPlanForm[k]) === null)) {
      showFlash('Brug gyldige tal i stævneplanen.', 'error'); return
    }
    const payload = {
      athlete_id: athleteId,
      meet_type: meetPlanForm.meet_type,
      squat1: parseInputNumber(meetPlanForm.squat1), squat2: parseInputNumber(meetPlanForm.squat2), squat3: parseInputNumber(meetPlanForm.squat3),
      bench1: parseInputNumber(meetPlanForm.bench1), bench2: parseInputNumber(meetPlanForm.bench2), bench3: parseInputNumber(meetPlanForm.bench3),
      dead1: parseInputNumber(meetPlanForm.dead1), dead2: parseInputNumber(meetPlanForm.dead2), dead3: parseInputNumber(meetPlanForm.dead3),
      notes: meetPlanForm.notes || null,
      updated_at: new Date().toISOString(),
    }
    setSavingMeetPlan(true)
    // Ordre 3489 (3459 fund 8): knappen slippes også, når gemning eller genindlæsning kaster.
    try {
      let error
      try {
        ({ error } = await supabase.from('meet_plans').upsert(payload, { onConflict: 'athlete_id' }))
      } catch (thrown) {
        error = thrown || new Error('save failed')
      }
      if (error) { showFlash('Kunne ikke gemme stævneplanen: ' + danskFejl(error, 'prøv igen.'), 'error'); return }
      await fetchMeetPlan(athleteId)
    } finally {
      setSavingMeetPlan(false)
    }
  }


  async function saveWarmupTemplate(category, steps, athleteId) {
    // Ordre 3459: handlerne laves i hvert render, så låsen ligger i modulet. Uden den gav
    // et dobbeltklik to insert-kald (to skabeloner for samme kategori), og saving blev aldrig sat.
    const laas = `${athleteId ?? ''}:${category}`
    if (warmupGemmerNu.has(laas)) return
    warmupGemmerNu.add(laas)
    setSaving?.(true)
    let gemt = false
    try {
      const existing = warmupTemplates.find(t => t.exercise_category === category && t.athlete_id === athleteId)
      let error
      if (existing) {
        ({ error } = await supabase.from('warmup_templates').update({ steps }).eq('id', existing.id))
      } else {
        ({ error } = await supabase.from('warmup_templates').insert({
          coach_id: session.user.id,
          athlete_id: athleteId,
          exercise_category: category,
          steps,
        }))
      }
      if (error) { showFlash('Kunne ikke gemme opvarmningen: ' + danskFejl(error, 'prøv igen.'), 'error'); return }
      gemt = true
      setEditingWarmup(null)
      setWarmupNewStep('')
      await fetchWarmupTemplates(selectedAthlete.id)
    } catch (fejl) {
      if (gemt) showFlash('Opvarmningen er gemt, men listen kunne ikke hentes igen. Genindlæs profilen.', 'error')
      else showFlash('Kunne ikke gemme opvarmningen: ' + danskFejl(fejl, 'prøv igen.'), 'error')
    } finally {
      warmupGemmerNu.delete(laas)
      setSaving?.(false)
    }
  }

  async function deleteWarmupTemplate(templateId) {
    const { error } = await supabase.from('warmup_templates').delete().eq('id', templateId)
    if (error) { showFlash('Kunne ikke slette opvarmningen: ' + danskFejl(error, 'prøv igen.'), 'error'); return }
    fetchWarmupTemplates(selectedAthlete.id)
  }

  async function addAthlete() {
    if (!newAthlete?.name?.trim()) return
    // Andet tryk under gem gør intet, også fra en nyere render-udgave af handlerne (ordre 3595).
    if (opretterAtlet) return
    opretterAtlet = true
    setSaving(true)
    try {
      await opretAtlet()
    } catch (thrown) {
      showFlash('Kunne ikke oprette atlet: ' + danskFejl(thrown, 'prøv igen.'), 'error')
    } finally {
      opretterAtlet = false
      setSaving(false)
    }
  }

  async function opretAtlet() {
    const na = newAthlete
    const num = v => parseInputNumber(v)
    const int = v => inputInteger(v)
    const invalid = ['bodyweight', 'height', 'weightClass', 'squat', 'bench', 'deadlift', 'ohp'].some(k => !optionalInput(na[k]) && num(na[k]) === null) ||
      ['age', 'kcal_target', 'protein_target'].some(k => !optionalInput(na[k]) && int(na[k]) === null)
    if (invalid || (!optionalInput(na.competition_date) && calendarTime(na.competition_date) === null)) { showFlash('Brug gyldige tal i atletens felter.', 'error'); return }
    const { data, error } = await supabase.from('athletes').insert({
      coach_id: session.user.id,
      name: na.name.trim(),
      email: normalizeAthleteLoginEmail(na.email) || null,
      age: int(na.age),
      sex: na.sex || null,
      bodyweight: num(na.bodyweight),
      height: num(na.height),
      weight_class: num(na.weightClass),
      status: na.status,
      goal: String(na.goal || '').trim() || null,
      competition_date: na.competition_date || null,
      notes: String(na.notes || '').trim() || null,
      // SBD-maks bruges direkte i "Dine rekorder"-totalen; OHP har ingen kolonne.
      squat: num(na.squat),
      bench: num(na.bench),
      deadlift: num(na.deadlift),
      kcal_target: int(na.kcal_target),
      protein_target: int(na.protein_target),
    }).select().single()
    if (!error) {
      // Opret startmaks som personal_records (inkl. OHP) → dukker op i atletens
      // "Dine rekorder" og e1RM-graf fra dag ét.
      const prs = [
        ['Squat', num(na.squat)], ['Bænkpres', num(na.bench)],
        ['Dødløft', num(na.deadlift)], ['OHP', num(na.ohp)],
      ].filter(([, w]) => w && w > 0)
        .map(([exercise_name, weight]) => ({ athlete_id: data.id, exercise_name, weight, reps: 1 }))
      // Ordre 3489 (3459 fund 8): en afvist startmaks må ikke se gemt ud; atleten er stadig oprettet.
      let prFejl = null
      if (prs.length) {
        try {
          ({ error: prFejl } = await supabase.from('personal_records').insert(prs))
        } catch (thrown) {
          prFejl = thrown || new Error('save failed')
        }
      }
      setAthletes(prev => [...prev, data])
      setShowAddModal(false)
      setAddStep(0)
      setNewAthlete(emptyNewAthlete)
      openProfile(data, 'program')
      setAddingWeek(true)
      setWeekForm({ week_number: '', block_name: '', coach_note: '', block_description: '',
        start_date: nextWeekStartDate([]) })
      if (prFejl) showFlash(`${data.name} er oprettet, men startmaks blev ikke gemt som rekorder: ` + danskFejl(prFejl, 'tilføj dem igen på profilen.'), 'error')
      else showFlash(`${data.name} er oprettet. Opret den første programuge.`, 'success')
    } else {
      showFlash('Kunne ikke oprette atlet: ' + danskFejl(error, 'prøv igen.'), 'error')
    }
  }

  async function saveEdit() {
    setSaving(true)
    const payload = { ...editData }
    const integers = new Set(['age', 'kcal_target', 'protein_target'])
    // Træningsmaks skal også normaliseres: '' og '182,5' afvises ellers af numeric-kolonnen (ordre 3583).
    for (const key of ['age', 'bodyweight', 'height', 'weight_class', 'squat', 'bench', 'deadlift',
      'training_squat', 'training_bench', 'training_deadlift', 'kcal_target', 'protein_target']) {
      if (!(key in payload)) continue
      const value = (integers.has(key) ? inputInteger : parseInputNumber)(payload[key])
      if (value === null && !optionalInput(payload[key])) {
        showFlash('Brug gyldige tal i atletens felter.', 'error'); setSaving(false); return false
      }
      payload[key] = value
    }
    if (['competition_date', 'vacation_until'].some(k => !optionalInput(payload[k]) && calendarTime(payload[k]) === null)) {
      showFlash('Brug gyldige datoer.', 'error'); setSaving(false); return false
    }
    // Tomme dato-felter må ikke sendes som '' til date-kolonner (Postgres-fejl).
    for (const k of ['competition_date', 'vacation_until']) {
      if (payload[k] === '') payload[k] = null
    }
    // Rydder man feriedatoen mens status ikke er ferie, så nulstil den helt.
    if (payload.status && payload.status !== 'ferie') payload.vacation_until = null
    let data = null, error = null
    try {
      ({ data, error } = await supabase.from('athletes').update(payload).eq('id', selectedAthlete.id).select().single())
    } catch (thrown) {
      // En kastet fejl (fx netfejl) maa aldrig efterlade gemningen laast (K-R4-ENTROPI-SAMLET fund 1).
      error = thrown || new Error('save failed')
    }
    // En afvist gemning bevarer formularen og udkastet og siger det (K-R3-ENTROPI-SAMLET fund 1).
    if (error || !data) {
      showFlash('Ændringen blev ikke gemt. Prøv igen.', 'error'); setSaving(false); return false
    }
    setSelectedAthlete(data)
    setAthletes(prev => prev.map(a => a.id === data.id ? data : a))
    setEditing(null)
    setSaving(false)
    return true
  }

  // Åbn "Registrér stævneresultat"-modal; forudfyld fra atletens stævneplan hvis den findes.
  async function openMeetResult() {
    if (!selectedAthlete) return
    const { data: mp } = await supabase.from('meet_plans').select('*').eq('athlete_id', selectedAthlete.id).maybeSingle()
    const type = mp?.meet_type || 'sbd'
    const sbd = type === 'sbd'
    setMeetResultForm({
      meet_date: selectedAthlete.competition_date || calendarDay(),
      meet_name: '',
      contest: { squat: sbd, bench: true, deadlift: sbd },
      squat: mp?.squat3 ?? selectedAthlete.squat ?? '',
      bench: mp?.bench3 ?? selectedAthlete.bench ?? '',
      deadlift: mp?.dead3 ?? selectedAthlete.deadlift ?? '',
      bodyweight: '',
      notes: '',
      setOffseason: true,
      clearDate: true,
      newDate: '',
      savePR: true,
    })
  }

  async function saveMeetResult() {
    const f = meetResultForm
    if (!f || !selectedAthlete) return
    const picked = ['squat', 'bench', 'deadlift'].filter(k => f.contest?.[k])
    if (!picked.length) { showFlash('Vælg mindst ét løft', 'error'); return }
    if (calendarTime(f.meet_date) === null || (!optionalInput(f.newDate) && calendarTime(f.newDate) === null)) {
      showFlash('Brug gyldige datoer i resultatet.', 'error'); return
    }
    setSaving(true)
    const vals = {}
    picked.forEach(k => { vals[k] = parseInputNumber(f[k]) })
    const total = picked.reduce((sum, k) => sum + (vals[k] || 0), 0)
    if (picked.some(k => !optionalInput(f[k]) && vals[k] === null) || !Number.isFinite(total) ||
        (!optionalInput(f.bodyweight) && parseInputNumber(f.bodyweight) === null)) {
      showFlash('Brug gyldige tal i resultatet.', 'error'); setSaving(false); return
    }
    // Ordre 3489 (3459 fund 7): et valgt løft uden tal giver ingen total, ellers ligner fx bænk plus
    // dødløft en sbd-total. Resultatet gemmes stadig, og coachen får én besked om det.
    const tomme = picked.filter(k => vals[k] == null)
    const meet_type = picked.length === 3 ? 'sbd' : picked.length === 1 ? picked[0] : 'custom'
    const resultat = {
      athlete_id: selectedAthlete.id,
      meet_date: f.meet_date,
      meet_name: String(f.meet_name || '').trim() || null,
      meet_type,
      squat: vals.squat ?? null, bench: vals.bench ?? null, deadlift: vals.deadlift ?? null,
      total: tomme.length ? null : total || null,
      bodyweight: parseInputNumber(f.bodyweight),
      notes: String(f.notes || '').trim() || null,
      entered_by: 'coach',
    }
    // Ordre 3459: efter et gemt resultat må en fejlet status-, dato- eller rekordskrivning ikke
    // vises som succes, og en kastet fejl må ikke låse Gemmer. Formularen lukkes, når resultatet
    // er gemt, så et nyt forsøg ikke laver en dublet.
    let gemt = false
    const mangler = []
    try {
      // Ordre 3462: har atleten sendt dagen (entered_by athlete), overtager coachen den række (2948 regel 4)
      // i stedet for at lægge en ekstra række for samme dag ved siden af. Fejler opslaget, indsættes som før.
      const { data: athleteRows, error: readErr } = await supabase.from('meet_results').select('id, squat, bench, deadlift')
        .eq('athlete_id', resultat.athlete_id).eq('meet_date', resultat.meet_date).eq('entered_by', 'athlete')
      const ownRow = !readErr && Array.isArray(athleteRows) ? athleteRows.find(r => r?.id != null) : null
      let gammelRaekke = ownRow || null
      let { error: insErr } = ownRow
        ? await supabase.from('meet_results').update(resultat).eq('id', ownRow.id)
        : await supabase.from('meet_results').insert(resultat)
      // Ordre 3380a (F8, meet_results_en_pr_dag i prod 8. dec.): coachens resultat for dagen findes allerede
      // (dobbelttryk, anden fane); rækken slås op og rettes i stedet for en fejl.
      if (erDublet(insErr)) {
        const { data: fundet, error: laesFejl } = await supabase.from('meet_results').select('id, squat, bench, deadlift')
          .eq('athlete_id', resultat.athlete_id).eq('meet_date', resultat.meet_date).eq('entered_by', 'coach').limit(1)
        gammelRaekke = fundet?.[0] || gammelRaekke
        insErr = laesFejl || (fundet?.[0]?.id
          ? (await supabase.from('meet_results').update(resultat).eq('id', fundet[0].id)).error
          : insErr)
      }
      if (insErr) { showFlash('Kunne ikke gemme resultat', 'error'); return }
      gemt = true
      // Ordre 3855: et rettet resultat kan være lavere end før, så rekorden genberegnes (kan falde).
      let atletNu = selectedAthlete
      if (gammelRaekke) {
        const g = await genberegnRekord({ athlete: selectedAthlete, gammel: gammelRaekke, ny: vals, meetDate: f.meet_date, resultatId: gammelRaekke.id })
        if (g.fejlede.length) mangler.push('rekorden')
        if (Object.keys(g.opdateret).length) {
          atletNu = { ...selectedAthlete, ...g.opdateret }
          setSelectedAthlete(atletNu); setAthletes(prev => prev.map(x => x.id === atletNu.id ? atletNu : x))
        }
      }
      // Opdater kun de konkurrerede løfts maks (+ status/dato) — og kun hvis det nye
      // resultat faktisk er tungere end atletens nuværende maks. Et lavere stævneløft
      // må ikke trumfe en eksisterende rekord.
      const upd = {}
      picked.forEach(k => { if (vals[k] != null && vals[k] > (parseInputNumber(atletNu[k]) || 0)) upd[k] = vals[k] })
      if (f.setOffseason) upd.status = 'offseason'
      if (f.clearDate) upd.competition_date = null
      else if (f.newDate) upd.competition_date = f.newDate
      let atletFejl = false
      if (Object.keys(upd).length) {
        const { data: updated, error: updErr } = await supabase.from('athletes').update(upd).eq('id', selectedAthlete.id).select().single()
        if (updated && !updErr) { setSelectedAthlete(updated); setAthletes(prev => prev.map(x => x.id === updated.id ? updated : x)) }
        else { atletFejl = true; mangler.push('atletens status, stævnedato og maks') }
      }
      if (f.savePR) {
        // Ordre 3534 (3462 fund 3): fejler opdateringen af atleten, skrives heller ingen rekord, så maks
        // og rekord ikke kommer ud af trit; coachen retter begge på profilen.
        if (atletFejl) mangler.push('rekorden')
        else {
          const labelMap = { squat: 'Squat', bench: 'Bænkpres', deadlift: 'Dødløft' }
          const candidates = picked.filter(k => vals[k] != null)
          // Hent nuværende bedste pr. løft, så vi kun gemmer en PR hvis stævnet slår den.
          const { data: existingPRs, error: prLaesFejl } = await supabase
            .from('personal_records')
            .select('exercise_name, weight')
            .eq('athlete_id', selectedAthlete.id)
            .in('exercise_name', candidates.map(k => labelMap[k]))
          // En fejlet læsning af rekorderne må ikke give en ny rekord, der ikke slår den gamle.
          if (prLaesFejl) mangler.push('rekorden')
          else {
            const bestByName = {}
            for (const pr of (existingPRs || [])) {
              bestByName[pr.exercise_name] = Math.max(bestByName[pr.exercise_name] || 0, pr.weight || 0)
            }
            const prRows = candidates
              .filter(k => vals[k] > (bestByName[labelMap[k]] || 0))
              .map(k => ({ athlete_id: selectedAthlete.id, exercise_name: labelMap[k], weight: vals[k], reps: 1, logged_at: f.meet_date }))
            if (prRows.length) {
              const { error: prErr } = await supabase.from('personal_records').insert(prRows)
              if (prErr) mangler.push('rekorden')
            }
          }
        }
      }
      // Ordre 3574 (3534 TJEK): en kastet fejl i hentningen efter et gemt resultat er ikke en afbrudt gemning.
      // Formularen lukkes, beskeden siger at resultatet er gemt, og listerne hentes igen om lidt.
      const hentLister = async () => { await fetchMeetResults(selectedAthlete.id); await fetchAthletePRs(selectedAthlete.id) }
      let listeFejl = false
      try { await hentLister() } catch {
        listeFejl = true
        setTimeout(() => { hentLister().catch(() => {}) }, 3000)
      }
      setMeetResultForm(null)
      const navne = { squat: 'squat', bench: 'bænkpres', deadlift: 'dødløft' }
      const udenTotal = tomme.length ? `uden total, fordi ${tomme.map(k => navne[k]).join(' og ')} mangler` : ''
      if (mangler.length) {
        showFlash(`Resultatet er gemt${udenTotal ? ' ' + udenTotal : ''}, men ${mangler.join(' og ')} blev ikke opdateret. Ret det på profilen.${listeFejl ? ' Listen kunne ikke hentes lige nu og hentes igen om lidt.' : ''}`, 'error')
      } else if (listeFejl) {
        showFlash(`Resultatet er gemt${udenTotal ? ' ' + udenTotal : ''}, men listen kunne ikke hentes lige nu. Den hentes igen om lidt.`, 'error')
      } else if (udenTotal) showFlash(`Stævneresultat registreret ${udenTotal}.`, 'success')
      else showFlash('Stævneresultat registreret', 'success')
    } catch {
      if (gemt) {
        setMeetResultForm(null)
        showFlash('Resultatet er gemt, men forbindelsen blev afbrudt bagefter. Tjek status, stævnedato og rekord på profilen.', 'error')
      } else showFlash('Kunne ikke gemme resultat', 'error')
    } finally {
      setSaving(false)
    }
  }

  function deleteMeetResult(id) {
    askConfirm('Slet dette stævneresultat?', async () => {
      // Ordre 3855: rækken læses først, så rekorden kan genberegnes uden det slettede resultat.
      let gammel = null, laesFejl = null
      try { ({ data: gammel, error: laesFejl } = await supabase.from('meet_results').select('id, meet_date, squat, bench, deadlift').eq('id', id).single()) } catch { /* ingen forhåndslæsning: sletningen gælder som før */ }
      const { error } = await supabase.from('meet_results').delete().eq('id', id)
      if (error) { showFlash('Kunne ikke slette resultatet: ' + danskFejl(error, 'prøv igen.'), 'error'); return }
      setMeetResults(prev => prev.coachRead ? Object.assign(prev.filter(m => m.id !== id), { coachRead: prev.coachRead }) : prev.filter(m => m.id !== id))
      let rekordFejl = !!laesFejl
      if (gammel && selectedAthlete) {
        try {
          const g = await genberegnRekord({ athlete: selectedAthlete, gammel, ny: {}, meetDate: gammel.meet_date, resultatId: id })
          rekordFejl = g.fejlede.length > 0
          if (Object.keys(g.opdateret).length) {
            const atlet = { ...selectedAthlete, ...g.opdateret }
            setSelectedAthlete(atlet); setAthletes(prev => prev.map(x => x.id === atlet.id ? atlet : x))
          }
          await fetchAthletePRs(selectedAthlete.id)
        } catch { rekordFejl = true }
      }
      if (rekordFejl) showFlash('Resultatet er slettet, men rekorden blev ikke genberegnet. Ret den på profilen.', 'error')
      else showFlash('Resultat slettet', 'success')
    })
  }

  async function deleteAthlete() {
    const { data, error } = await supabase.from('athletes').delete().eq('id', selectedAthlete.id).select('id')
    if (error) { showFlash('Kunne ikke slette atleten: ' + danskFejl(error, 'prøv igen.'), 'error'); return }
    if (!data?.length) { showFlash('Atleten blev ikke slettet. Du har ikke ret til det, eller atleten findes ikke mere.', 'error'); return }
    setAthletes(prev => prev.filter(a => a.id !== selectedAthlete.id))
    setShowDeleteModal(false)
    setView('list')
  }

  function downloadJSON(data, filename) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${filename}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  async function exportTraeningsdata() {
    setExportingTraening(true)
    const dateStr = calendarDay()
    const { data: allAthletes } = await supabase.from('athletes').select('*').order('name')
    const result = { exported_at: new Date().toISOString(), athletes: [] }

    for (const ath of (allAthletes || [])) {
      const [prsRes, readRes, wgtRes, logsRes] = await Promise.all([
        supabase.from('personal_records').select('*').eq('athlete_id', ath.id).order('logged_at'),
        supabase.from('readiness_logs').select('*').eq('athlete_id', ath.id).order('logged_date'),
        supabase.from('weight_logs').select('*').eq('athlete_id', ath.id).order('logged_at'),
        supabase.from('exercise_logs')
          .select('*, exercises(id, name, sets, reps, intensity, session_id, sessions(id, title, athlete_rating, athlete_comment, weeks(week_number, block_name)))')
          .eq('athlete_id', ath.id)
          .order('logged_at'),
      ])

      const sessionDays = {}
      for (const log of (logsRes.data || [])) {
        const ex = log.exercises
        const sess = ex?.sessions
        const date = calendarDay(log.logged_at) || String(log.logged_at).slice(0, 10)
        const key = `${ex?.session_id}_${date}`
        if (!sessionDays[key]) {
          sessionDays[key] = {
            date,
            title: sess?.title || '',
            week_number: sess?.weeks?.week_number ?? null,
            block_name: sess?.weeks?.block_name ?? null,
            athlete_rating: sess?.athlete_rating ?? null,
            athlete_comment: sess?.athlete_comment ?? null,
            exerciseMap: {},
          }
        }
        const exId = log.exercise_id
        if (!sessionDays[key].exerciseMap[exId]) {
          sessionDays[key].exerciseMap[exId] = {
            name: ex?.name ?? null,
            category: exerciseLibrary.find(e => e.name.toLowerCase() === (ex?.name || '').toLowerCase())?.category ?? null,
            planned_sets: ex?.sets ?? null,
            planned_reps: ex?.reps ?? null,
            planned_intensity: ex?.intensity ?? null,
            logs: [],
          }
        }
        sessionDays[key].exerciseMap[exId].logs.push({
          set_number: log.set_number,
          weight: log.weight,
          reps_completed: log.reps_completed,
          rpe_planned: log.rpe_planned,
          rpe_actual: log.rpe_actual,
          skipped: log.skipped,
          note: visibleRpeNote(log.note) || null,
        })
      }

      const sessions = Object.values(sessionDays)
        .sort((a, b) => a.date.localeCompare(b.date))
        .map(({ exerciseMap, ...rest }) => ({
          ...rest,
          exercises: Object.values(exerciseMap).map(ex => ({
            ...ex,
            logs: ex.logs.sort((a, b) => a.set_number - b.set_number),
          })),
        }))

      result.athletes.push({
        name: ath.name,
        email: ath.email,
        weight_class: ath.weight_class,
        age: ath.age,
        personal_records: (prsRes.data || []).map(pr => ({ exercise_name: pr.exercise_name, weight: pr.weight, reps: pr.reps, logged_at: pr.logged_at })),
        readiness_logs: (readRes.data || []).map(r => ({ logged_date: r.logged_date, sleep_hours: r.sleep_hours, energy: r.energy, motivation: r.motivation, stress: r.stress, soreness_level: r.soreness_level, sore_zones: r.sore_zones, readiness_score: r.readiness_score })),
        weight_logs: (wgtRes.data || []).map(w => ({ weight: w.weight, logged_at: w.logged_at })),
        sessions,
      })
    }

    downloadJSON(result, `entropi-traening-${dateStr}`)
    setExportingTraening(false)
  }

  async function exportBackup() {
    setExportingBackup(true)
    try {
      const dateStr = calendarDay()
      const tables = ['athletes', 'weeks', 'sessions', 'exercises', 'exercise_logs', 'meal_logs', 'weight_logs', 'readiness_logs', 'personal_records', 'messages', 'meet_plans', 'warmup_templates', 'exercise_library', 'custom_foods', 'meal_templates']
      const backup = { exported_at: new Date().toISOString(), tables: {} }
      const mangler = []
      for (const table of tables) {
        const { data, error } = await supabase.from(table).select('*')
        if (error || !Array.isArray(data)) { mangler.push(table); continue }
        backup.tables[table] = data
      }
      // En ufuldstændig sikkerhedskopi må hverken hentes eller stemples som lykkedes.
      if (mangler.length) {
        showFlash(`Sikkerhedskopien blev ikke lavet. ${mangler.length === 1 ? 'Én tabel' : mangler.length + ' tabeller'} kunne ikke hentes. Prøv igen.`, 'error')
        return
      }
      downloadJSON(backup, `entropi-backup-${dateStr}`)
      const now = new Date().toISOString()
      const { error } = await supabase.from('profiles').update({ last_backup_at: now }).eq('id', session.user.id)
      if (error) { showFlash('Sikkerhedskopien er hentet, men tidspunktet blev ikke gemt: ' + danskFejl(error, 'prøv igen.'), 'error'); return }
      setLastBackup(now)
    } catch {
      showFlash('Sikkerhedskopien blev ikke lavet. Forbindelsen blev afbrudt. Prøv igen.', 'error')
    } finally {
      setExportingBackup(false)
    }
  }

  return {
    saveMeetPlan, saveWarmupTemplate, deleteWarmupTemplate, addAthlete, saveEdit, openMeetResult,
    saveMeetResult, deleteMeetResult, deleteAthlete, downloadJSON, exportTraeningsdata, exportBackup,
  }
}
