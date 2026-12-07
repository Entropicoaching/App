import { bindVideoSet } from './videoSetSelection.mjs'
// VideoCoach-broen paa atletsiden: config til aabne VideoCoach-vinduer, selve
// postMessage-lytteren (upload-and-go, abort-upload, save-draft, close/ready)
// og flush af den lokale kladdekoe — de tre effekter flyttet uaendret ud af
// AthleteView.jsx (ordre 373) som en hook. AthleteView kalder den paa samme
// sted som effekterne stod, saa effekternes raekkefoelge er den samme.
import { useEffect } from 'react'
import { videoUploadRetryEnabled, uploadVideoAttempt } from '../videoUploadRetry.mjs'
import { supabase, createAbortableUploadClient } from '../supabase'
import { sanitizeVideoCoachFeedbackEvidence } from '../videoCoachFeedbackEvidence'
import { recordSilentFail, attachPendingSilentFails, clearPendingSilentFails, markUploadInflight,
  clearUploadInflight, takeStaleUploadInflight } from '../athleteSilentFailLog'
import { flushVideoCoachDraftQueue, isRetryableVideoCoachError,
  queueVideoCoachDraft, saveVideoCoachDraft } from '../videoCoachSubmission'
import { applyTrackedAnalysis, buildAwaitingAnalysisRow, buildVideoUploadPath, validateVideoUploadRequest,
  videoSendCoachLoginReason, videoSendRaekkeFejl, videoUploadAlreadyExistsError, videoUploadMaxBytes, videoUploadReserveFejl, videoUploadReserveMulig, VIDEOCOACH_UPLOAD_BUCKET, danskFejl } from '../videoCoachUpload'
import { ATHLETE_VIDEOCOACH_PREFIX, ATHLETE_VIDEOCOACH_QUEUE_CHANGED,
  validateAthleteVideoCoachRow } from './videoCoachBro'

// Entropi 2: den aktuelle flagværdi pr. samtale-ref. Den opdateres ved hver gengivelse, så også
// callbacks fra effekter, der blev installeret i en tidligere gengivelse, læser den aktuelle værdi.
const conversationHandoverFlags = new WeakMap()

export function useVideoCoachBro({
  conversationRef, conversationHandover = false, videoSetRef, videoOptag2 = false,
  athlete, athleteVideoCoachClientsRef, athleteVideoCoachFrameRef, athleteVideoCoachRef, athleteVideoUploadAbortsRef, flashTimerRef, session, setAthleteVideoCoachInstant,
  setAthleteVideoCoachOpen, setFlash, onOpenMessages,
}) {
  // Entropi 2: samtalen får kun bekræftet gemte indsendelser; en fejl i samtalen rører aldrig broen.
  // Er beskedfanen ikke monteret, overleveres client-id i samtalens egen ejer- og atletscopede
  // nøgle (samme som conversationAdapters.mjs). Næste load genvaliderer den via identity-RPC'en.
  // Kun med flaget tændt og kun for atletens egen konto; aldrig ved fejl eller lokal kø.
  // eslint-disable-next-line react-hooks/refs -- ref-objektet er kun nøgle i WeakMap'en; .current læses ikke under gengivelsen
  if (conversationRef && typeof conversationRef === 'object') conversationHandoverFlags.set(conversationRef, conversationHandover === true)
  const handOverSubmission = (clientId, owner, target) => {
    if (!conversationRef || conversationHandoverFlags.get(conversationRef) !== true) return
    const valid = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(value)
    const ownerId = owner?.user?.id, athleteId = target?.id
    if (typeof ownerId !== 'string' || !ownerId || target?.user_id !== ownerId || !valid(athleteId) || !valid(clientId)) return
    try {
      const store = globalThis.localStorage
      const key = `entropi2:conversation:submissions:v1:${encodeURIComponent(ownerId)}:${athleteId}`
      const value = store.getItem(key)
      const ids = value === null ? [] : JSON.parse(value)
      // En ugyldig eller fuld liste overskrives aldrig.
      if (!Array.isArray(ids) || ids.some(id => !valid(id)) || ids.includes(clientId) || ids.length >= 10000) return
      store.setItem(key, JSON.stringify([...ids, clientId]))
    } catch { /* ignoreret */ }
  }
  const notifyConversation = (clientId, target = athlete) => {
    const receiver = conversationRef?.current
    if (typeof receiver?.submission !== 'function') { handOverSubmission(clientId, session, target); return }
    // Lukkes fanen, før den monterede samtale har gemt referencen, overleveres den alligevel.
    const fallback = () => { if (conversationRef.current !== receiver) handOverSubmission(clientId, session, target) }
    try { Promise.resolve(receiver.submission(clientId)).then(ok => { if (ok !== true) fallback() }, fallback) } catch { fallback() }
  }
  useEffect(() => {
    athleteVideoCoachRef.current = athlete
    if (!athlete?.id) return
    const config = { type: `${ATHLETE_VIDEOCOACH_PREFIX}:config`,
      athletes: [{ id: athlete.id, name: athlete.name }], selectedAthleteId: athlete.id,
      submissionMode: 'athlete' }
    for (const client of athleteVideoCoachClientsRef.current) {
      if (!client || client.closed) { athleteVideoCoachClientsRef.current.delete(client); continue }
      try { client.postMessage(config, window.location.origin) }
      catch { athleteVideoCoachClientsRef.current.delete(client) }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- ref-objekterne og setFlash er stabile (useRef/useState i AthleteView); deps uændret fra før ordre 373
  }, [athlete])

  useEffect(() => {
    const optagPending = new Set()
    const onAthleteVideoCoachMessage = async event => {
      if (event.origin !== window.location.origin || !event.source) return
      const message = event.data || {}
      const currentAthlete = athleteVideoCoachRef.current
      if (message.type === `${ATHLETE_VIDEOCOACH_PREFIX}:close`) {
        const frameWindow = athleteVideoCoachFrameRef.current?.contentWindow
        if (event.source !== frameWindow && !athleteVideoCoachClientsRef.current.has(event.source)) return
        athleteVideoCoachClientsRef.current.delete(event.source)
        setAthleteVideoCoachOpen(false)
        setAthleteVideoCoachInstant(false)
        return
      }
      if (message.type === `${ATHLETE_VIDEOCOACH_PREFIX}:open-messages`) {
        const frameWindow = athleteVideoCoachFrameRef.current?.contentWindow
        if (event.source !== frameWindow && !athleteVideoCoachClientsRef.current.has(event.source)) return
        athleteVideoCoachClientsRef.current.delete(event.source)
        setAthleteVideoCoachOpen(false)
        setAthleteVideoCoachInstant(false)
        onOpenMessages?.()
        return
      }
      if (message.type === `${ATHLETE_VIDEOCOACH_PREFIX}:ready`) {
        if (!currentAthlete?.id) return
        athleteVideoCoachClientsRef.current.add(event.source)
        event.source.postMessage({ type: `${ATHLETE_VIDEOCOACH_PREFIX}:config`,
          athletes: [{ id: currentAthlete.id, name: currentAthlete.name }],
          selectedAthleteId: currentAthlete.id, submissionMode: 'athlete' }, event.origin)
        window.dispatchEvent(new Event(ATHLETE_VIDEOCOACH_QUEUE_CHANGED))
        return
      }
      // ORDRE 61 · commit 2: atleten kan fortryde, mens filen stadig overføres.
      // Selve fetch-kaldet afbrydes (se upload-and-go nedenfor) - ikke bare
      // ventetiden - så en abort her giver ALDRIG en afventende række.
      if (message.type === `${ATHLETE_VIDEOCOACH_PREFIX}:abort-upload`) {
        const controller = athleteVideoUploadAbortsRef.current.get(message.requestId)
        if (controller) controller.abort()
        return
      }
      // ORDRE 57 · commit 1: "upload og gå" - atleten sender selve videoen,
      // ikke sporede tal. Kun appen har en autentificeret Supabase-klient
      // (VideoCoach har ingen), så både storage-uploaden og rækkens indsættelse
      // sker her. Filen rejser i selve beskeden (File/Blob er struktur-klonbar).
      if (message.type === `${ATHLETE_VIDEOCOACH_PREFIX}:upload-and-go`) {
        // G16 (ordre 131): reply() er det ENESTE sted der er sikret at køre for
        // ethvert bekræftet udfald (succes, fejl, annullering) - marker-oprydning
        // sker derfor her, ét sted, i stedet for ved hvert enkelt return nedenfor.
        const reply = result => {
          if (currentAthlete?.id) clearUploadInflight(currentAthlete.id, undefined, message.requestId)
          try { event.source.postMessage({ type: `${ATHLETE_VIDEOCOACH_PREFIX}:upload-result`,
            requestId: message.requestId, ...result }, event.origin); return true }
          catch { return false }
        }
        if (!athleteVideoCoachClientsRef.current.has(event.source) || !currentAthlete?.id) {
          reply({ ok: false, error: 'VideoCoach-forbindelsen er ikke registreret' })
          return
        }
        // ORDRE 1890v (Marc 19. nov.: "den siger bar fejl"): videolageret og databasen tager kun imod video
        // fra atletens eget login (worker.js:85, vc_upload_athlete_insert_own, entropi_vc3_athlete_insert_own_draft).
        // En coach, der træner på sin egen profil (ordre 1610v), afvises derfor; så står grunden på dansk.
        // ORDRE 2399v (2367v fund 2): kun ved en egentlig login-afvisning (401, 403, RLS); ellers står årsagen alene.
        const coachLoginReason = (text, error) => videoSendCoachLoginReason(text, currentAthlete, session?.user?.id, error)
        const selectionState = videoSetRef?.current
        const selectedSet = selectionState?.enabled === true ? selectionState.selected : null
        if (selectionState?.enabled === true && (!selectedSet || selectionState.athleteId !== currentAthlete.id)) {
          reply({ ok: false, error: 'Vælg løft og sæt i dagens pas før du sender.' }); return
        }
        if (selectedSet && selectedSet.lift !== message.lift) {
          reply({ ok: false, error: 'Vælg samme løft i VideoCoach som i dagens pas.' }); return
        }
        const selectedSetContent = videoOptag2 === true && selectedSet ? { ...selectedSet } : selectedSet
        let file = message.file, mimeType = message.mimeType
        if (videoOptag2 === true) {
          const preparation = new AbortController()
          optagPending.add(preparation)
          athleteVideoUploadAbortsRef.current.set(message.requestId, preparation)
          try {
            if (!(file instanceof Blob)) throw Error('Ugyldig video')
            const { prepareVideoOptag2Upload } = await import('../videoOptag2Upload.mjs')
            if (preparation.signal.aborted) throw Error('Videoklargoring afbrudt. Intet er sendt.')
            file = await prepareVideoOptag2Upload(file, { videoOptag2, document, signal: preparation.signal })
            if (preparation.signal.aborted || athleteVideoCoachRef.current?.id !== currentAthlete.id ||
                !athleteVideoCoachClientsRef.current.has(event.source) ||
                (selectedSetContent && (videoSetRef.current?.enabled !== true ||
                  videoSetRef.current?.athleteId !== currentAthlete.id ||
                  !videoSetRef.current?.selected ||
                  ['key', 'lift', 'load_kg', 'reps', 'training_session_id', 'program_item_id']
                    .some(key => videoSetRef.current.selected[key] !== selectedSetContent[key]))))
              throw Error('Videoens atlet eller saet er aendret. Proev igen.')
            mimeType = file.type.split(';')[0].trim().toLowerCase()
          } catch (error) { reply({ ok: false, error: danskFejl(error, 'Videoen kunne ikke gøres klar. Prøv igen.') }); return }
          finally { optagPending.delete(preparation); if (athleteVideoUploadAbortsRef.current.get(message.requestId) === preparation) athleteVideoUploadAbortsRef.current.delete(message.requestId) }
        }
        const requestError = validateVideoUploadRequest({
          athleteId: currentAthlete.id, clientAnalysisId: message.clientAnalysisId,
          lift: message.lift, variation: message.variation, mimeType,
          fileSize: file?.size, loadKg: selectedSet ? selectedSet.load_kg : message.loadKg, rpe: message.rpe,
          athleteNote: message.athleteNote, plateCalibration: message.plateCalibration,
          barPath: message.barPath,
          // ORDRE 1616v: med videolageret er grænsen 200 MB, så klip på 3 minutter kan sendes.
          maxBytes: videoUploadMaxBytes(Boolean(import.meta.env?.VITE_VIDEOLAGER_URL)),
        })
        if (requestError || !(file instanceof Blob)) {
          reply({ ok: false, error: requestError || 'Ugyldig video' })
          return
        }
        const path = buildVideoUploadPath(currentAthlete.id, message.clientAnalysisId, mimeType)
        if (!path) { reply({ ok: false, error: 'Videoformatet kunne ikke gemmes' }); return }
        // ORDRE 61 · commit 2: supabase-js's storage.upload() tager ikke en
        // AbortSignal (ingen af FileOptions dækker det), så selve fetch-kaldet
        // skal afbrydes via klientens fetch-option i stedet - se
        // createAbortableUploadClient. En engangsklient her, ikke den delte
        // `supabase`, så en afbrudt upload aldrig kan afbryde andre samtidige kald.
        const controller = new AbortController()
        athleteVideoUploadAbortsRef.current.set(message.requestId, controller)
        // G16 (ordre 131): sat FØR selve overførslen, ryddet af reply() ovenfor
        // ved ethvert bekræftet udfald - se athleteSilentFailLog.js.
        markUploadInflight(currentAthlete.id, message.requestId)
        let upload, lagerFejl = null
        // ORDRE 2441v (2437 tilfælde c): målt fremgang fra lagerets PUT går til videosiden som
        // upload-progress, højst én gang i sekundet og altid den sidste, så teksten kan vise MB sendt.
        // Kun det, der er målt (XHR upload.onprogress); reserven i Supabase giver ingen tal.
        let sidstSendt = 0
        const sendFremgang = ({ loaded, total }) => {
          const nu = Date.now()
          if (loaded < total && nu - sidstSendt < 1000) return
          sidstSendt = nu
          try { event.source.postMessage({ type: `${ATHLETE_VIDEOCOACH_PREFIX}:upload-progress`,
            requestId: message.requestId, loaded, total }, event.origin) } catch { /* videosiden kan være lukket */ }
        }
        try {
          // ORDRE 1537v0: med VITE_VIDEOLAGER_URL går klippet til videolageret (R2) i stedet for Supabase.
          // Klienten hentes først, når lageret er slået til; uden variablen er alt som før.
          const lagerKlient = import.meta.env?.VITE_VIDEOLAGER_URL ? await import('../videolager/klient.js') : null
          const lager = lagerKlient ? lagerKlient.videolagerUrl() : ''
          const lagerSvar = lager
            ? await lagerKlient.uploadTilVideolager({ base: lager, token: (await supabase.auth.getSession()).data?.session?.access_token,
              athleteId: currentAthlete.id, clientAnalysisId: message.clientAnalysisId, path, file, mimeType, signal: controller.signal,
              onProgress: sendFremgang })
            : null
          lagerFejl = lagerSvar?.error ?? null
          // ORDRE 1610v: tager videolageret ikke imod klippet (og atleten ikke selv har afbrudt), sendes det
          // til Supabase som før, så en fejl i lageret aldrig alene stopper en indsendelse.
          // ORDRE 1616v: et klip over Supabases 50 MB har ingen reserve; så vises lagerets fejl, og atleten kan sende igen.
          upload = lagerSvar && (!lagerSvar.error || controller.signal.aborted) ? lagerSvar
            : !videoUploadReserveMulig(file.size) ? (lagerSvar || { data: null, error: { message: 'Videolageret svarede ikke. Prøv igen' } })
            : videoUploadRetryEnabled()
            ? await uploadVideoAttempt(createAbortableUploadClient, controller.signal,
              VIDEOCOACH_UPLOAD_BUCKET, path, file, mimeType)
            : await createAbortableUploadClient(controller.signal).storage
            .from(VIDEOCOACH_UPLOAD_BUCKET)
            .upload(path, file, { contentType: mimeType, upsert: false })
        } catch (error) {
          // K-ENTROPI-UDGIVELSE1 fund 3: a thrown upload error becomes { error },
          // so reply() below always runs and clears the inflight marker.
          upload = { data: null, error: error instanceof Error ? error : Error(String(error ?? 'ukendt fejl')) }
        } finally {
          athleteVideoUploadAbortsRef.current.delete(message.requestId)
        }
        if (upload.error) {
          if (controller.signal.aborted) {
            reply({ ok: false, aborted: true, error: 'Annulleret · intet blev sendt' })
            return
          }
          // ORDRE 2399v (2367v fund 3): reservens engelske netfejl bliver til lagerets danske tekst.
          upload = { ...upload, error: videoUploadReserveFejl(upload.error, lagerFejl) }
          if (!videoUploadAlreadyExistsError(upload.error)) {
            reply({ ok: false, error: coachLoginReason(`Video kunne ikke uploades: ${danskFejl(upload.error, 'prøv igen.')}`, upload.error) })
            return
          }
        }
        const row = applyTrackedAnalysis(buildAwaitingAnalysisRow({
          athleteId: currentAthlete.id, athleteName: currentAthlete.name,
          clientAnalysisId: message.clientAnalysisId, lift: message.lift, variation: message.variation,
          loadKg: message.loadKg, rpe: message.rpe, athleteNote: message.athleteNote, videoPath: path,
          plateCalibration: message.plateCalibration, barPath: message.barPath,
        }), message.analysis)
        // ORDRE 131 · commit 3: rid coachen med en videorække der reelt bliver
        // gemt - ventende stille-fejl-koder (G14/G15/G16) lægges kun ind her,
        // rydningen sker nedenfor FØRST når gemningen er bekræftet, så en
        // fejlet gemning ikke selv taber koderne.
        if (selectedSet) bindVideoSet(row, selectedSet)
        row.session_context = attachPendingSilentFails(row.session_context, currentAthlete.id)
        const saved = await saveVideoCoachDraft(supabase, row, { athleteSubmission: true })
        if (saved.error) {
          // Videoen er allerede lagt i bucket'en (idempotent sti pr. client_analysis_id) -
          // kun selve rækken mangler. Et nyt tryk på "Prøv at sende igen" er nok.
          reply({ ok: false, error: coachLoginReason(videoSendRaekkeFejl(saved.error, 'Videoen blev uploadet, men analysen kunne ikke oprettes. Prøv igen.'), saved.error) })
          return
        }
        clearPendingSilentFails(currentAthlete.id)
        reply({ ok: true, data: { ...saved.data, duplicate: saved.duplicate } })
        window.dispatchEvent(new Event(ATHLETE_VIDEOCOACH_QUEUE_CHANGED))
        notifyConversation(row.client_analysis_id, currentAthlete)
        return
      }
      if (message.type !== `${ATHLETE_VIDEOCOACH_PREFIX}:save-draft`) return
      const reply = result => {
        try { event.source.postMessage({ type: `${ATHLETE_VIDEOCOACH_PREFIX}:save-result`,
          requestId: message.requestId, ...result }, event.origin); return true }
        catch { return false }
      }
      if (!athleteVideoCoachClientsRef.current.has(event.source) || !currentAthlete?.id) {
        reply({ ok: false, error: 'VideoCoach-forbindelsen er ikke registreret' })
        return
      }
      const selectionState = videoSetRef?.current
        const selectedSet = selectionState?.enabled === true ? selectionState.selected : null
        if (selectionState?.enabled === true && (!selectedSet || selectionState.athleteId !== currentAthlete.id)) {
          reply({ ok: false, error: 'Vælg løft og sæt i dagens pas før du sender.' }); return
        }
        if (selectedSet && selectedSet.lift !== message.row?.lift) {
          reply({ ok: false, error: 'Vælg samme løft i VideoCoach som i dagens pas.' }); return
        }
        const validationError = validateAthleteVideoCoachRow(message.row, currentAthlete.id)
      if (validationError) { reply({ ok: false, error: validationError }); return }
      const safeRow = {
        ...message.row,
        athlete_id: currentAthlete.id,
        athlete_name: currentAthlete.name,
        source_mode: 'athlete_submission',
        status: 'draft',
        coach_note: null,
        bias_note: null,
        session_context: {
          training_session_id: null,
          program_item_id: null,
          coach_note_snapshot: null,
          baseline_snapshot: [],
          athlete_note: typeof message.row.session_context?.athlete_note === 'string'
            ? (message.row.session_context.athlete_note.trim().slice(0, 1000) || null)
            : null,
          feedback_evidence: sanitizeVideoCoachFeedbackEvidence(
            message.row.session_context?.feedback_evidence),
        },
      }
      // ORDRE 131 · commit 3: samme mønster som upload-and-go ovenfor - ventende
      // koder følger med i selve rækken (også hvis den ender i den lokale
      // retry-kø nedenfor), og ryddes kun ved en BEKRÆFTET gemning.
      if (selectedSet) bindVideoSet(safeRow, selectedSet)
      safeRow.session_context = attachPendingSilentFails(safeRow.session_context, currentAthlete.id)
      const result = await saveVideoCoachDraft(supabase, safeRow, { athleteSubmission: true })
      if (result.error) {
        if (isRetryableVideoCoachError(result.error) &&
            queueVideoCoachDraft(safeRow, globalThis.localStorage, session.user.id)) {
          // Koderne er nu bagt ind i safeRow, som selve kø-funktionen persisterer
          // lokalt til senere automatisk afsendelse (flushVideoCoachDraftQueue) -
          // trygt at rydde den ADSKILTE ventekø her, de er ikke tabt.
          clearPendingSilentFails(currentAthlete.id)
          window.dispatchEvent(new Event(ATHLETE_VIDEOCOACH_QUEUE_CHANGED))
          reply({ ok: true, data: { client_analysis_id: safeRow.client_analysis_id,
            athlete_id: currentAthlete.id, status: 'draft', queued: true } })
          return
        }
        reply({ ok: false, error: danskFejl(result.error, 'Analysen kunne ikke sendes') })
        return
      }
      clearPendingSilentFails(currentAthlete.id)
      reply({ ok: true, data: { ...result.data, duplicate: result.duplicate } })
      notifyConversation(safeRow.client_analysis_id, currentAthlete)
    }
    window.addEventListener('message', onAthleteVideoCoachMessage)
    return () => { optagPending.forEach(controller => controller.abort()); window.removeEventListener('message', onAthleteVideoCoachMessage) }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- ref-objekterne og setFlash er stabile (useRef/useState i AthleteView); deps uændret fra før ordre 373
  }, [session.user.id, videoOptag2])

  useEffect(() => {
    if (!athlete?.id) return undefined
    let cancelled = false
    let retryTimer = null
    let retryAttempt = 0
    let inFlight = false
    const maxRetries = 5

    const notifyVideoCoachQueue = result => {
      const message = { type: `${ATHLETE_VIDEOCOACH_PREFIX}:queue-status`, ...result }
      for (const client of athleteVideoCoachClientsRef.current) {
        if (!client || client.closed) { athleteVideoCoachClientsRef.current.delete(client); continue }
        try { client.postMessage(message, window.location.origin) }
        catch { athleteVideoCoachClientsRef.current.delete(client) }
      }
      if (result.sent > 0) {
        if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
        setFlash({ message: 'Din gemte videoanalyse er nu sendt til coachen.', kind: 'info' })
        flashTimerRef.current = setTimeout(() => setFlash(null), 4500)
      } else if (result.expired > 0 || result.invalid > 0) {
        if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
        setFlash({ message: 'En lokalt gemt videoanalyse kunne ikke sendes. Åbn VideoCoach og send den igen.', kind: 'error' })
        flashTimerRef.current = setTimeout(() => setFlash(null), 6500)
      }
    }

    const flushPendingVideoCoach = async () => {
      if (cancelled || inFlight) return
      inFlight = true
      const result = await flushVideoCoachDraftQueue(
        supabase, athlete.id, globalThis.localStorage, session.user.id,
        clientId => notifyConversation(clientId, athlete))
      inFlight = false
      if (cancelled) return
      notifyVideoCoachQueue(result)
      if (result.remaining > 0 && retryAttempt < maxRetries) {
        const delay = Math.min(80_000, 5000 * (2 ** retryAttempt))
        retryAttempt++
        retryTimer = setTimeout(flushPendingVideoCoach, delay)
      } else if (result.remaining > 0) {
        if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
        setFlash({ message: 'Videoanalysen er stadig gemt lokalt. Vi prøver igen næste gang VideoCoach åbnes.', kind: 'error' })
        flashTimerRef.current = setTimeout(() => setFlash(null), 6500)
      } else {
        retryAttempt = 0
      }
    }
    flushPendingVideoCoach()
    const retryWhenOnline = () => {
      retryAttempt = 0
      if (retryTimer) clearTimeout(retryTimer)
      flushPendingVideoCoach()
    }
    const retryWhenQueueChanges = () => {
      retryAttempt = 0
      if (retryTimer) clearTimeout(retryTimer)
      retryTimer = setTimeout(flushPendingVideoCoach, 5000)
    }
    window.addEventListener('online', retryWhenOnline)
    window.addEventListener(ATHLETE_VIDEOCOACH_QUEUE_CHANGED, retryWhenQueueChanges)
    return () => {
      cancelled = true
      if (retryTimer) clearTimeout(retryTimer)
      window.removeEventListener('online', retryWhenOnline)
      window.removeEventListener(ATHLETE_VIDEOCOACH_QUEUE_CHANGED, retryWhenQueueChanges)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- ref-objekterne og setFlash er stabile (useRef/useState i AthleteView); deps uændret fra før ordre 373
  }, [athlete?.id, session.user.id])
}

// G16-varslet om en afbrudt videoupload (samme fil, fordi det deler
// stille-fejl-loggen med broen) — flyttet uaendret ud af AthleteView.jsx
// (ordre 373) og kaldt paa effektens gamle plads.
export function useAfbrudtUploadVarsel({ athlete, flashTimerRef, setFlash }) {
  // G16 (ordre 131): opdager en videoupload der blev afbrudt af at fanen/appen
  // lukkede eller genindlæste midt i overførslen (ingen kode når at køre
  // færdig i det tilfælde, så intet andet sted kan vise fejlen). Kører kun
  // ved en reel app-åbning (athlete.id sat første gang), ikke ved genrender.
  useEffect(() => {
    if (!athlete?.id) return
    if (!takeStaleUploadInflight(athlete.id)) return
    recordSilentFail(athlete.id, 'silent:video-upload-interrupted')
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
    setFlash({ message: 'Din seneste video blev muligvis afbrudt, mens den blev sendt. Åbn VideoCoach og send den igen for at være sikker.', kind: 'error' })
    flashTimerRef.current = setTimeout(() => setFlash(null), 6500)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- flashTimerRef og setFlash er stabile (useRef/useState i AthleteView); deps uændret fra før ordre 373
  }, [athlete?.id])
}
